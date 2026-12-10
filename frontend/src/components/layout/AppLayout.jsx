import { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { RefreshIcon } from '../common/Icons';
import { Alert, Button, Spinner } from '../common/UI';
import Header from './Header';
import Sidebar from './Sidebar';

const SIDEBAR_STORAGE_KEY = 'retail-intelligence-sidebar-collapsed';

function readInitialSidebarCollapsed() {
  try {
    return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export default function AppLayout() {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    readInitialSidebarCollapsed
  );

  // Lock body scroll when mobile drawer is open
  useEffect(() => {
    document.body.style.overflow = mobileNavOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileNavOpen]);

  const user = useAuthStore((state) => state.user);
  const isHydrating = useAuthStore((state) => state.isHydrating);
  const hydrateError = useAuthStore((state) => state.hydrateError);
  const hydrateWorkspace = useAuthStore((state) => state.hydrateWorkspace);

  useEffect(() => {
    hydrateWorkspace();
  }, [hydrateWorkspace]);

  const handleToggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage quota / privacy mode errors
      }
      return next;
    });
  };

  return (
    <div className="min-h-screen overflow-x-hidden bg-slate-50 text-slate-900 dark:bg-[#11131a] dark:text-slate-50">
      <div className="no-print">
        <Sidebar
          isOpen={mobileNavOpen}
          onClose={() => setMobileNavOpen(false)}
          isCollapsed={sidebarCollapsed}
          onToggleCollapse={handleToggleSidebar}
        />
      </div>

      <div
        className={`app-shell-main flex min-h-screen flex-col transition-[padding] duration-200 ${
          sidebarCollapsed ? 'lg:pl-20' : 'lg:pl-64'
        }`}
      >
        <div className="no-print">
          <Header onOpenMobileNav={() => setMobileNavOpen(true)} />
        </div>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-7xl space-y-6">
            {hydrateError && (
              <Alert
                variant="warning"
                title="Unable to refresh workspace metadata"
                action={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={hydrateWorkspace}
                  >
                    <RefreshIcon className="h-3.5 w-3.5" />
                    Retry
                  </Button>
                }
              >
                {hydrateError}
              </Alert>
            )}

            {isHydrating && !user ? (
              <div className="flex min-h-[320px] flex-col items-center justify-center gap-3">
                <Spinner size="lg" className="text-blue-600 dark:text-blue-400" />
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Loading workspace profile and store permissions...
                </p>
              </div>
            ) : (
              <Outlet
                context={{
                  sidebarCollapsed,
                  onToggleSidebar: handleToggleSidebar,
                }}
              />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
