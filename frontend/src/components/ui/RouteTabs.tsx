import { Link } from 'react-router-dom';
import { tabClasses, tabListClasses } from './tabClasses';

export interface RouteTab {
  to: string;
  label: string;
  /** Decided by the page: a sub-route (one saved evaluation) can belong to a tab. */
  active: boolean;
}

/**
 * Tabs that are routes: a `nav` of links with `aria-current`, not `role="tab"` (that is `Tabs`). When the row does not
 * fit (three long labels at 320px) it scrolls sideways inside the `nav` instead of the page; `-my-1 py-1` leaves room for
 * the tabs' 44px touch area without moving anything around it.
 */
export function RouteTabs({ label, tabs }: { label: string; tabs: RouteTab[] }) {
  return (
    <nav aria-label={label} className="-my-1 overflow-x-auto py-1">
      <div className={`${tabListClasses} w-max min-w-full`}>
        {tabs.map((tab) => (
          <Link key={tab.to} to={tab.to} aria-current={tab.active ? 'page' : undefined} className={tabClasses(tab.active)}>
            {tab.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
