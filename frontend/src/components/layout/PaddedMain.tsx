import { Outlet } from 'react-router-dom';

/**
 * Layout for regular pages: a padded, scrollable main area. Every module's title and content start at the same left
 * edge, 24px from the sidebar (or the window), at every width: the content is not centred. Only on very wide screens
 * does its 1600px cap leave room at the right. Full-bleed pages (like the editor) render directly under
 * {@code AppLayout} instead, with the same 24px for their header.
 */
export function PaddedMain() {
  return (
    <main className="min-w-0 flex-1 overflow-y-auto px-6 py-8">
      <div className="w-full max-w-[1600px]">
        <Outlet />
      </div>
    </main>
  );
}
