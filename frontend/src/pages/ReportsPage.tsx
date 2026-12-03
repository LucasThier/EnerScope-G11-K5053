import { Navigate, useLocation, useParams } from 'react-router-dom';
import { ComparisonReport } from '../components/reports/ComparisonReport';
import { SimulationReports } from '../components/reports/SimulationReports';
import { PageHeader } from '../components/ui/PageHeader';
import { RouteTabs } from '../components/ui/RouteTabs';
import { DEFAULT_REPORT_TAB, isReportTab, REPORT_TABS, reportsPath, type ReportTab } from '../utils/reports';

const REPORTS_HELP =
  'El detalle completo de los resultados, en tablas que podés descargar: el flujo de fondos y los valores operativos de cada ' +
  'simulación, y todo lo que mide una comparación guardada.';

/** Reportes: `/projects/{id}/reports/{tab}`. Without a known tab it opens «Flujo de fondos», keeping the query. */
export function ReportsPage() {
  const { projectId = '', tab } = useParams();
  const location = useLocation();
  if (!isReportTab(tab)) return <Navigate replace to={reportsPath(projectId, DEFAULT_REPORT_TAB) + location.search + location.hash} />;
  // Remount per project so nothing of one project leaks into another.
  return <Reports key={projectId} projectId={projectId} tab={tab} />;
}

function Reports({ projectId, tab }: { projectId: string; tab: ReportTab }) {
  const location = useLocation();
  const current = REPORT_TABS.find(t => t.id === tab)!;
  return <div className="space-y-6">
    <PageHeader spaced={false} title="Reportes" helpText={REPORTS_HELP} description={current.description} />
    {/* The tabs share the query: the simulation chosen in one is the one the other opens. */}
    <RouteTabs label="Reportes" tabs={REPORT_TABS.map(t => ({
      to: reportsPath(projectId, t.id) + location.search, label: t.label, active: t.id === tab,
    }))} />
    {tab === 'comparisons' ? <ComparisonReport projectId={projectId} />
      : <SimulationReports key={tab} projectId={projectId} tab={tab} />}
  </div>;
}
