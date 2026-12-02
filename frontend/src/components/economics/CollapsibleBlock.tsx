import type { ReactNode } from 'react';
import { focusRing } from '../ui/focusClasses';
import { AlertIcon, ChevronDownIcon } from '../ui/icons';
import { subHeading } from '../ui/headingClasses';
import type { ReadinessIssue } from '../../types/scenarioConfiguration';

/**
 * One repeated element of the economic form (an income, an investment, a cost) that expands and collapses. The body stays
 * in the DOM with `hidden`, so its values and its validation do not change; the state of «open» lives in the caller.
 * Collapsed, the header shows `summary` (existing texts of the element) and the first issue of the element (red if any is an error), if any.
 */
export function CollapsibleBlock({ id, title, open, onToggle, summary, issues, action, children }: {
  id: string; title: string; open: boolean; onToggle: () => void;
  summary: string; issues: ReadinessIssue[]; action: ReactNode; children: ReactNode;
}) {
  const bodyId = 'block-body-' + id;
  return <div className="space-y-4 rounded-lg border border-ink-100 p-4"><div className="flex items-start justify-between gap-2">
    <h3 className={'min-w-0 flex-1 ' + subHeading}><button type="button" aria-expanded={open} aria-controls={bodyId} onClick={onToggle}
      className={`flex min-h-11 w-full items-start gap-2 rounded-control text-left ${focusRing}`}>
      <ChevronDownIcon className={'mt-0.5 h-5 w-5 shrink-0 transition-transform motion-reduce:transition-none ' + (open ? '' : '-rotate-90')} />
      <span className="min-w-0 break-words">{title}
        {!open && summary && <span className="block text-sm font-normal text-ink-600">{summary}</span>}
        {!open && issues.length > 0 && <span className={'mt-1 flex items-start gap-1 text-sm font-normal ' + (issues.some(x => x.severity === 'ERROR') ? 'text-danger-700' : 'text-warn-800')}><AlertIcon className="mt-0.5 h-4 w-4 shrink-0" /><span>{issues[0].severity === 'WARNING' ? 'Aviso: ' : ''}{issues[0].message}</span></span>}
      </span></button></h3>
    {action}</div>
    <div id={bodyId} hidden={!open} className="space-y-4">{children}</div></div>;
}
