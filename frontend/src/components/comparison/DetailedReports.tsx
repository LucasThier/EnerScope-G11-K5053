import { Link } from 'react-router-dom';
import { ScenarioStatusChip } from '../scenarios/ScenarioStatusChip';
import { Card } from '../ui/Card';
import { blockHeading, subHeading } from '../ui/headingClasses';
import { actionLinkClasses } from '../ui/linkClasses';
import { COMING_SOON, DETAILED_REPORTS } from '../../utils/comparison';

/** «Reportes detallados»: four cards that point to the Reportes module, the place for the full detail of each simulation. */
export function DetailedReports() {
  return <section aria-labelledby="detailed-reports" className="space-y-4">
    <div>
      <h2 id="detailed-reports" className={blockHeading}>Reportes detallados</h2>
      <p className="mt-1 text-sm text-ink-500">El detalle completo de cada simulación se consulta en Reportes.</p>
    </div>
    <ul className="grid grid-cols-1 items-stretch gap-3 md:grid-cols-2 xl:grid-cols-4">
      {DETAILED_REPORTS.map(report => <li key={report.title} className="flex min-w-0">
        <Card className="flex min-w-0 flex-1 flex-col gap-2">
          <h3 className={subHeading}>
            {report.to ? <Link to={report.to} className={actionLinkClasses}>{report.title}</Link> : report.title}
          </h3>
          <p className="text-sm text-ink-500">{report.text}</p>
          {!report.to && <ScenarioStatusChip label={COMING_SOON} tone="neutral" className="mt-auto w-fit" />}
        </Card>
      </li>)}
    </ul>
  </section>;
}
