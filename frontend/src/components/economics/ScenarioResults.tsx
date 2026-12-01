import { useState } from 'react';
import type { Evaluation } from '../../types/economics';
import { dateTime } from '../../utils/economicFormat';
import { EconomicResults } from './EconomicResults';
import { OperationalResults } from './OperationalResults';
import { blockHeading } from '../ui/headingClasses';
import { tabClasses, tabListClasses } from '../ui/tabClasses';

const tabs = [['operational', 'Operativos'], ['economic', 'Económicos']] as const;
export function ScenarioResults({ evaluation, round }: { evaluation: Evaluation; round?: number }) {
  const [tab, setTab] = useState<'operational' | 'economic'>('economic');
  return <div className="space-y-6">
    <div role="tablist" aria-label="Tipo de resultados" className={tabListClasses}>{tabs.map(([key, label], i) => <button key={key} type="button" role="tab" id={'tab-' + key} aria-controls={'panel-' + key} aria-selected={tab === key} tabIndex={tab === key ? 0 : -1} onClick={() => setTab(key)} onKeyDown={e => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
        e.preventDefault(); const next = e.key === 'Home' ? 0 : e.key === 'End' ? 1 : 1 - i;
        setTab(tabs[next][0]); document.getElementById('tab-' + tabs[next][0])?.focus();
      }} className={tabClasses(tab === key)}>{label}</button>)}</div>
    <div role="tabpanel" id="panel-operational" aria-labelledby="tab-operational" hidden={tab !== 'operational'}><div className="mb-5"><h2 className={blockHeading}>Resultados del escenario</h2><p className="mt-1 text-sm text-ink-500">Evaluación: {dateTime(evaluation.createdAt)}</p></div><OperationalResults evaluation={evaluation} round={round} active={tab === 'operational'} /></div>
    <div role="tabpanel" id="panel-economic" aria-labelledby="tab-economic" hidden={tab !== 'economic'}><EconomicResults evaluation={evaluation} round={round} active={tab === 'economic'} /></div>
  </div>;
}
