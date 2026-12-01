import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { projectsApi } from '../api/projects';
import { diagramApi } from '../api/diagram';
import { scenariosApi } from '../api/scenarios';
import {
  getBackendMessage,
  getDuplicateNodesConflict,
  getErrorMessage,
  getErrorStatus,
  isRequestCanceled,
} from '../api/errors';
import {
  MAX_FILE_BYTES,
  analyzeNodesCsv,
  attemptImport,
  checkExistingNodes,
  confirmAllowsDuplicates,
  existingNodesWarning,
  importStepAfter,
  buildTemplateCsv,
  canStartImport,
  classifyImportFailure,
  defaultScenarioName,
  importPermissionBlockers,
  importWarnings,
  importLanded,
  templateFileName,
  uncertainReloadMessage,
  type CsvAnalysis,
  type ExistingNodesCheck,
  type ExistingNodesWarning,
  type ImportFailure,
  type ImportWarning,
  type ServerImportWarning,
  type TemplateKind,
} from '../utils/versionCsvImport';
import { downloadTextFile, withBom } from '../utils/csvImport';
import type { VersionAccess } from '../types/versionAccess';

/**
 * `checking`: the version's current nodes are being read to look for repeats. `confirm`: they repeat (or the economics
 * would be replaced, or they could not be read) and the import waits for «Importar igual». `verifying`: the import got
 * no answer (or a 5xx) and the version is read again for a while. `uncertain`: it still is not known whether it landed;
 * the window offers only «Comprobar de nuevo» and «Cerrar», so the same file cannot be sent twice from it.
 */
export type VersionImportStage =
  | 'pick'
  | 'review'
  | 'checking'
  | 'confirm'
  | 'sending'
  | 'verifying'
  | 'uncertain'
  | 'result';

interface Options {
  projectId: string;
  versionId: string;
  versionName: string;
  /** The caller's access to this version, from `/access`; null denies everything. */
  access: VersionAccess | null;
  onImported: () => Promise<void> | void;
}

export interface VersionCsvImport {
  stage: VersionImportStage;
  /** The version's default scenario, where a SCENARIO row is written; null while unknown. */
  scenarioName: string | null;
  fileName: string | null;
  readError: string | null;
  analysis: CsvAnalysis | null;
  blockers: string[];
  warnings: ImportWarning[];
  confirmed: boolean;
  setConfirmed: (value: boolean) => void;
  failure: ImportFailure | null;
  /** After an uncertain result: what reading the version again showed. */
  reloadNote: string | null;
  /** In the `confirm` stage: what the version already has. */
  existingWarning: ExistingNodesWarning | null;
  importedCount: number | null;
  /** In the `result` stage: the server's answer never came and the import was found by reading the version again. */
  finishedLate: boolean;
  /** In the `result` stage: what the server saved but warns about. */
  serverWarnings: ServerImportWarning[];
  canSubmit: boolean;
  selectFile: (file: File | null) => void;
  /** Reads the version, then either asks («confirm») or sends right away. */
  submit: () => Promise<void>;
  /** «Importar igual» in the confirm step. */
  confirmImport: () => Promise<void>;
  /** «Cancelar» in the confirm step: back to the review, nothing sent. */
  dismissConfirm: () => void;
  cancel: () => void;
  /** «Comprobar de nuevo» in the `uncertain` stage: one more read of the version. */
  recheck: () => Promise<void>;
  downloadTemplate: (kind: TemplateKind) => void;
}

export function useVersionCsvImport({ projectId, versionId, versionName, access, onImported }: Options): VersionCsvImport {
  const [stage, setStage] = useState<VersionImportStage>('pick');
  const [file, setFile] = useState<File | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<CsvAnalysis | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [failure, setFailure] = useState<ImportFailure | null>(null);
  const [reloadNote, setReloadNote] = useState<string | null>(null);
  const [existingWarning, setExistingWarning] = useState<ExistingNodesWarning | null>(null);
  // Whether «Importar igual» resends with allowDuplicates=true: only after a warning about repeated nodes.
  const allowOnConfirmRef = useRef(false);
  const [importedCount, setImportedCount] = useState<number | null>(null);
  const [finishedLate, setFinishedLate] = useState(false);
  const [serverWarnings, setServerWarnings] = useState<ServerImportWarning[]>([]);
  const controllerRef = useRef<AbortController | null>(null);
  const [scenarioName, setScenarioName] = useState<string | null>(null);
  // The read of the version made right before the last send: what a later read is compared with after no answer.
  const baselineRef = useRef<ExistingNodesCheck | null>(null);
  // Aborted when the window closes, so the reads after an uncertain result stop with it.
  const waitControllerRef = useRef<AbortController | null>(null);
  useEffect(() => () => waitControllerRef.current?.abort(), []);

  // Only names the scenario in the texts: if it cannot be read they stay neutral and the import is not blocked.
  useEffect(() => {
    let active = true;
    scenariosApi
      .list(projectId, versionId)
      .then((scenarios) => {
        if (active) {
          setScenarioName(defaultScenarioName(scenarios));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [projectId, versionId]);

  const blockers = useMemo(
    () => (analysis ? importPermissionBlockers(analysis, access) : []),
    [analysis, access],
  );
  const warnings = useMemo(
    () => (analysis ? importWarnings(analysis, versionName, scenarioName) : []),
    [analysis, versionName, scenarioName],
  );

  const selectFile = useCallback((next: File | null) => {
    setFile(next);
    setReadError(null);
    setAnalysis(null);
    setConfirmed(false);
    setFailure(null);
    setReloadNote(null);
    setExistingWarning(null);
    setServerWarnings([]);
    if (!next) {
      setStage('pick');
      return;
    }
    if (next.size > MAX_FILE_BYTES) {
      setReadError(
        `El archivo pesa ${(next.size / 1024 / 1024).toFixed(1)} MB y el máximo es 10 MB. Dividilo en varios archivos.`,
      );
      setStage('pick');
      return;
    }
    next
      .text()
      .then((raw) => {
        setAnalysis(analyzeNodesCsv(raw));
        setStage('review');
      })
      .catch(() => {
        setReadError('No se pudo leer el archivo. Revisá que sea un .csv de texto.');
        setStage('pick');
      });
  }, []);

  const canSubmit = canStartImport({
    analysis,
    blockers,
    confirmed,
    sending:
      stage === 'sending' || stage === 'checking' || stage === 'confirm' || stage === 'verifying' || stage === 'uncertain',
  });

  const loadDiagram = useCallback(async () => (await diagramApi.get(versionId)).data.data ?? null, [versionId]);

  /** The version as it is now, compared with the file; unknown when it cannot be read. */
  const readCheck = useCallback(async (current: CsvAnalysis) => {
    try {
      return checkExistingNodes(current, await loadDiagram());
    } catch {
      return checkExistingNodes(current, null);
    }
  }, [loadDiagram]);

  const finishLate = useCallback(async (count: number) => {
    setFailure(null);
    setReloadNote(null);
    setImportedCount(count);
    setFinishedLate(true);
    setServerWarnings([]);
    setStage('result');
    try {
      await onImported();
    } catch {
      /* the list reloads on its own the next time it is opened */
    }
  }, [onImported]);

  /** `baseline`: the read of the version made just before; without it, the version is read again here. */
  const send = useCallback(async (allowDuplicates: boolean, baseline?: ExistingNodesCheck) => {
    if (!file || !analysis) {
      return;
    }
    setStage('sending');
    setFailure(null);
    setReloadNote(null);
    setExistingWarning(null);
    baselineRef.current = baseline ?? (await readCheck(analysis));
    const controller = new AbortController();
    controllerRef.current = controller;
    waitControllerRef.current?.abort();
    const waitController = new AbortController();
    waitControllerRef.current = waitController;
    const attempt = await attemptImport({
      analysis,
      send: async () => {
        const response = await projectsApi.importVersionNodesCsv(versionId, file, controller.signal, allowDuplicates);
        return { importedCount: response.data.data ?? analysis.nodeCount, warnings: response.data.warnings };
      },
      loadDiagram,
      classify: (error) =>
        classifyImportFailure({
          status: getErrorStatus(error),
          canceled: isRequestCanceled(error),
          message: getBackendMessage(error),
          fallback: getErrorMessage(error, 'No se pudo importar el archivo'),
          duplicates: getDuplicateNodesConflict(error),
        }),
      baseline: baselineRef.current,
      onUncertain: () => {
        controllerRef.current = null;
        setStage('verifying');
      },
      wait: { signal: waitController.signal },
    });
    controllerRef.current = null;
    if (waitController.signal.aborted) {
      return;
    }
    const step = importStepAfter(attempt, versionName);
    if (step.stage === 'confirm') {
      // The server found repeats this window did not (another import meanwhile, or a retry of one that did finish).
      allowOnConfirmRef.current = step.allowDuplicates;
      setExistingWarning(step.warning);
      setStage('confirm');
      return;
    }
    if (step.stage === 'review') {
      setFailure(step.failure);
      setReloadNote(step.reloadNote);
      setConfirmed(false);
      setStage('review');
      return;
    }
    if (step.stage === 'uncertain') {
      // No import button from here on: sending the same file again could add every node twice.
      setFailure(step.failure);
      setReloadNote(step.reloadNote);
      setConfirmed(false);
      setStage('uncertain');
      // The import may have landed: the list behind this window shows the version as it is now.
      try {
        await onImported();
      } catch {
        /* the list reloads on its own the next time it is opened */
      }
      return;
    }
    if (step.finishedLate) {
      await finishLate(step.importedCount);
      return;
    }
    setFinishedLate(false);
    setImportedCount(step.importedCount);
    setServerWarnings(step.warnings ?? []);
    setStage('result');
    // The import is done whatever happens to the refresh of the list behind this window.
    try {
      await onImported();
    } catch {
      /* the list reloads on its own the next time it is opened */
    }
  }, [analysis, file, finishLate, loadDiagram, onImported, readCheck, versionId, versionName]);

  const submit = useCallback(async () => {
    if (!file || !analysis || !canSubmit) {
      return;
    }
    // Read the version right before sending, so a node added a moment ago (or an earlier import) counts.
    setStage('checking');
    setFailure(null);
    setReloadNote(null);
    let diagram = null;
    try {
      diagram = await loadDiagram();
    } catch {
      diagram = null;
    }
    const check = checkExistingNodes(analysis, diagram);
    const warning = existingNodesWarning(check, versionName, scenarioName);
    if (warning) {
      allowOnConfirmRef.current = confirmAllowsDuplicates(check);
      setExistingWarning(warning);
      setStage('confirm');
      return;
    }
    // The normal send never carries allowDuplicates: the server still refuses repeats this check could not see.
    await send(false, check);
  }, [analysis, canSubmit, file, loadDiagram, scenarioName, send, versionName]);

  const confirmImport = useCallback(async () => {
    if (stage !== 'confirm') {
      return;
    }
    await send(allowOnConfirmRef.current);
  }, [send, stage]);

  const dismissConfirm = useCallback(() => {
    setExistingWarning(null);
    setStage('review');
  }, []);

  const cancel = useCallback(() => controllerRef.current?.abort(), []);

  const recheck = useCallback(async () => {
    if (stage !== 'uncertain' || !analysis) {
      return;
    }
    setStage('verifying');
    const check = await readCheck(analysis);
    if (importLanded(analysis, baselineRef.current, check)) {
      await finishLate(analysis.nodeCount);
      return;
    }
    setReloadNote(uncertainReloadMessage(check));
    setStage('uncertain');
  }, [analysis, finishLate, readCheck, stage]);

  const downloadTemplate = useCallback((kind: TemplateKind) => {
    downloadTextFile(templateFileName(kind), withBom(buildTemplateCsv(kind)));
  }, []);

  return {
    stage,
    scenarioName,
    fileName: file?.name ?? null,
    readError,
    analysis,
    blockers,
    warnings,
    confirmed,
    setConfirmed,
    failure,
    reloadNote,
    existingWarning,
    importedCount,
    finishedLate,
    serverWarnings,
    canSubmit,
    selectFile,
    submit,
    confirmImport,
    dismissConfirm,
    cancel,
    recheck,
    downloadTemplate,
  };
}
