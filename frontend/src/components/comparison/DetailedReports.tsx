import { Card } from '../ui/Card';
import { blockHeading, subHeading } from '../ui/headingClasses';
import { DETAILED_REPORTS } from '../../utils/comparison';

/**
 * «Reportes detallados»: four informative cards (no chip, no hover, nothing to click) about what the Reportes module will hold.
 * No link to Reportes yet: it has no route (navItems.tsx, `availability: 'soon'`), and one is not invented.
 */
export function DetailedReports() {
  return <section aria-labelledby="detailed-reports" className="space-y-4">
    <div>
      <h2 id="detailed-reports" className={blockHeading}>Reportes detallados</h2>
      <p className="mt-1 text-sm text-ink-500">El detalle completo de cada simulación se consulta en Reportes.</p>
    </div>
    <ul className="grid grid-cols-1 items-stretch gap-3 md:grid-cols-2 xl:grid-cols-4">
      {DETAILED_REPORTS.map(report => <li key={report.title} className="flex min-w-0">
        <Card className="flex min-w-0 flex-1 flex-col gap-2">
          <h3 className={subHeading}>{report.title}</h3>
          <p className="text-sm text-ink-500">{report.text}</p>
        </Card>
      </li>)}
    </ul>
  </section>;
}
