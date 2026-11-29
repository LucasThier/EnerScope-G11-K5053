import { Link } from 'react-router-dom';
import { tabClasses, tabListClasses } from './tabClasses';

export interface RouteTab {
  to: string;
  label: string;
  /** Decided by the page: a sub-route (one saved evaluation) can belong to a tab. */
  active: boolean;
}

/** Tabs that are routes: a `nav` of links with `aria-current`, not `role="tab"` (that is `Tabs`). */
export function RouteTabs({ label, tabs }: { label: string; tabs: RouteTab[] }) {
  return (
    <nav aria-label={label} className={tabListClasses}>
      {tabs.map((tab) => (
        <Link key={tab.to} to={tab.to} aria-current={tab.active ? 'page' : undefined} className={tabClasses(tab.active)}>
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
