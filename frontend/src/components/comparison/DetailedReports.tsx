import { Link } from 'react-router-dom';
import type { ComparisonResult } from '../../types/comparison';
import { Card } from '../ui/Card';
import { ActionChevron } from '../ui/ActionChevron';
import { blockHeading, subHeading } from '../ui/headingClasses';
import { actionLinkClasses } from '../ui/linkClasses';
import { PREVIEW_ID } from '../../utils/comparison';
import { COMPARISON_REPORT_SECTIONS, REPORT_QUERY, reportsPath } from '../../utils/reports';

interface DetailedReportsProps {
  projectId: string;
  /** The saved comparison; null for a result that was not saved, which travels to Reportes in the navigation state. */
  comparisonId: string | null;
  result: ComparisonResult;
}

/**
 * «Reportes detallados»: four cards, each a link to its section of this comparison in the Reportes module, the place for
 * the full detail. A result that was not saved is carried there in the navigation state (it has no address of its own).
 */
export function DetailedReports({ projectId, comparisonId, result }: DetailedReportsProps) {
  return <section aria-labelledby="detailed-reports" className="space-y-4">
    <div>
      <h2 id="detailed-reports" className={blockHeading}>Reportes detallados</h2>
      <p className="mt-1 text-sm text-ink-500">El detalle completo de esta comparación se consulta en Reportes.</p>
    </div>
    <ul className="grid grid-cols-1 items-stretch gap-3 md:grid-cols-2 xl:grid-cols-4">
      {COMPARISON_REPORT_SECTIONS.map(report => <li key={report.id} className="flex min-w-0">
        <Card className="flex min-w-0 flex-1 flex-col gap-2">
          <h3 className={subHeading}>
            <Link to={reportsPath(projectId, 'comparisons', { [REPORT_QUERY.comparison]: comparisonId ?? PREVIEW_ID }, report.id)}
              state={comparisonId ? undefined : { result }} className={actionLinkClasses}>
              {report.title}<ActionChevron />
            </Link>
          </h3>
          <p className="text-sm text-ink-500">{report.text}</p>
        </Card>
      </li>)}
    </ul>
  </section>;
}
