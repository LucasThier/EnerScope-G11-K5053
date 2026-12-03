import type { ComparisonResult } from '../../types/comparison';
import { Card } from '../ui/Card';
import { ActionLink } from '../ui/ActionLink';
import { blockHeading, subHeading } from '../ui/headingClasses';
import { PREVIEW_ID } from '../../utils/comparison';
import { COMPARISON_REPORT_SECTIONS, REPORT_QUERY, reportsPath } from '../../utils/reports';

interface DetailedReportsProps {
  projectId: string;
  /** The saved comparison; null for a result that was not saved, which travels to Reportes in the navigation state. */
  comparisonId: string | null;
  result: ComparisonResult;
}

/**
 * «Reportes detallados»: four informative cards (no chip, no hover, nothing to click) about what the Reportes module holds
 * for this comparison, and one «Ir a Reportes» link next to the block title (not one link per card). A result that was not
 * saved is carried there in the navigation state (it has no address of its own).
 */
export function DetailedReports({ projectId, comparisonId, result }: DetailedReportsProps) {
  return <section aria-labelledby="detailed-reports" className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
      <div>
        <h2 id="detailed-reports" className={blockHeading}>Reportes detallados</h2>
        <p className="mt-1 text-sm text-ink-500">El detalle completo de esta comparación se consulta en Reportes.</p>
      </div>
      <ActionLink to={reportsPath(projectId, 'comparisons', { [REPORT_QUERY.comparison]: comparisonId ?? PREVIEW_ID })}
        state={comparisonId ? undefined : { result }}>
        Ir a Reportes
      </ActionLink>
    </div>
    <ul className="grid grid-cols-1 items-stretch gap-3 md:grid-cols-2 xl:grid-cols-4">
      {COMPARISON_REPORT_SECTIONS.map(report => <li key={report.id} className="flex min-w-0">
        <Card className="flex min-w-0 flex-1 flex-col gap-2">
          <h3 className={subHeading}>{report.title}</h3>
          <p className="text-sm text-ink-500">{report.text}</p>
        </Card>
      </li>)}
    </ul>
  </section>;
}
