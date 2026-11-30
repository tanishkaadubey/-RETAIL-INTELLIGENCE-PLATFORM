import { NavLink, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { isAdminUser } from '../../utils/roleUtils';
import {
  BellIcon,
  BrandLogoIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  CompareIcon,
  DashboardIcon,
  FileTextIcon,
  ForecastIcon,
  LayersIcon,
  LogoutIcon,
  RadarIcon,
  RecommendationsIcon,
  UploadIcon,
  UsersIcon,
} from '../common/Icons';

const NAV_ITEMS = [
  {
    to: '/dashboard',
    label: 'Dashboard',
    icon: DashboardIcon,
    adminOnly: false,
  },
  {
    to: '/comparison',
    label: 'Sales Comparison',
    icon: CompareIcon,
    adminOnly: false,
  },
  {
    to: '/analytics',
    label: 'Advanced Analytics',
    icon: LayersIcon,
    adminOnly: false,
  },
  {
    to: '/anomalies',
    label: 'Anomaly Detection',
    icon: RadarIcon,
    adminOnly: false,
  },
  {
    to: '/reports',
    label: 'Executive Reports',
    icon: FileTextIcon,
    adminOnly: false,
  },
  {
    to: '/alerts',
    label: 'Business Alerts',
    icon: BellIcon,
    adminOnly: false,
  },
  {
    to: '/upload-data',
    label: 'Upload Data',
    icon: UploadIcon,
    adminOnly: true,
  },
  {
    to: '/forecast',
    label: 'Forecast',
    icon: ForecastIcon,
    adminOnly: false,
  },
  {
    to: '/recommendations',
    label: 'Recommendations',
    icon: RecommendationsIcon,
    adminOnly: false,
  },
  {
    to: '/users',
    label: 'User Management',
    icon: UsersIcon,
    adminOnly: true,
  },
];

function SidebarContent({
  collapsed = false,
  onClose,
  onToggleCollapse,
  showCollapseButton = false,
}) {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);

  const isAdmin = isAdminUser(user);
  const visibleItems = NAV_ITEMS.filter(
    (item) => !item.adminOnly || isAdmin
  );

  const handleLogout = () => {
    logout();
    onClose?.();
    navigate('/login', { replace: true });
  };

  return (
    <div className="relative flex h-full flex-col bg-slate-950 text-slate-300 dark:bg-[#0f1117]">
      {/* Brand Header */}
      <div
        className={`flex h-16 items-center border-b border-slate-800/80 dark:border-[#1e2230] ${
          collapsed ? 'justify-center px-3' : 'justify-between px-5'
        }`}
      >
        <NavLink
          to="/dashboard"
          onClick={onClose}
          title={collapsed ? 'Retail Intelligence' : undefined}
          className="flex items-center gap-3 focus:outline-none"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-500/20 text-blue-400 ring-1 ring-blue-400/30">
            <BrandLogoIcon className="h-5 w-5" />
          </div>
          {!collapsed && (
            <div className="leading-tight">
              <span className="block text-sm font-semibold tracking-tight text-white">
                Retail Intelligence
              </span>
              <span className="block text-[11px] font-medium text-slate-400">
                Analytics Suite
              </span>
            </div>
          )}
        </NavLink>

        {/* Mobile Close Button */}
        {!showCollapseButton && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white lg:hidden"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Desktop Collapse/Expand Arrow Button */}
      {showCollapseButton && (
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="absolute -right-3 top-5 z-40 hidden h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-slate-700 bg-slate-900 text-slate-300 shadow-md transition-colors hover:border-blue-400 hover:bg-blue-600 hover:text-white dark:border-[#2e3446] dark:bg-[#1a1d27] lg:flex"
        >
          {collapsed ? (
            <ChevronRightIcon className="h-3.5 w-3.5" />
          ) : (
            <ChevronLeftIcon className="h-3.5 w-3.5" />
          )}
        </button>
      )}

      {/* Navigation Links */}
      <nav
        aria-label="Main Navigation"
        className="flex-1 space-y-1 overflow-y-auto overflow-x-visible px-3 py-5"
      >
        {!collapsed && (
          <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Workspace
          </p>
        )}

        {visibleItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onClose}
              title={collapsed ? item.label : undefined}
              className={({ isActive }) =>
                `group relative flex items-center rounded-xl py-2.5 text-sm font-medium transition-all ${
                  collapsed ? 'justify-center px-2.5' : 'gap-3 px-3'
                } ${
                  isActive
                    ? 'bg-blue-600/20 text-white ring-1 ring-blue-500/35'
                    : 'text-slate-400 hover:bg-slate-900 hover:text-slate-100 dark:hover:bg-[#1a1d27]'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={`h-5 w-5 shrink-0 transition-colors ${
                      isActive
                        ? 'text-blue-400'
                        : 'text-slate-500 group-hover:text-slate-300'
                    }`}
                  />
                  {!collapsed && <span>{item.label}</span>}

                  {collapsed && (
                    <span
                      role="tooltip"
                      className="pointer-events-none absolute left-full z-50 ml-3 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white opacity-0 shadow-lg ring-1 ring-slate-700/80 transition-opacity duration-150 group-hover:opacity-100"
                    >
                      {item.label}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* Bottom Logout Action */}
      <div className="border-t border-slate-800/80 p-3">
        <button
          type="button"
          onClick={handleLogout}
          title={collapsed ? 'Logout' : undefined}
          aria-label="Logout"
          className={`group relative flex w-full cursor-pointer items-center rounded-xl py-2.5 text-sm font-medium text-slate-400 transition-colors hover:bg-rose-500/10 hover:text-rose-300 ${
            collapsed ? 'justify-center px-2.5' : 'gap-3 px-3'
          }`}
        >
          <LogoutIcon className="h-5 w-5 shrink-0" />
          {!collapsed && <span>Logout</span>}

          {collapsed && (
            <span
              role="tooltip"
              className="pointer-events-none absolute left-full z-50 ml-3 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white opacity-0 shadow-lg ring-1 ring-slate-700/80 transition-opacity duration-150 group-hover:opacity-100"
            >
              Logout
            </span>
          )}
        </button>
      </div>
    </div>
  );
}

export default function Sidebar({
  isOpen,
  onClose,
  isCollapsed = false,
  onToggleCollapse,
}) {
  return (
    <>
      {/* Desktop Fixed Sidebar */}
      <aside
        className={`hidden transition-[width] duration-200 lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:flex-col ${
          isCollapsed ? 'lg:w-20' : 'lg:w-64'
        }`}
      >
        <SidebarContent
          collapsed={isCollapsed}
          onToggleCollapse={onToggleCollapse}
          showCollapseButton
        />
      </aside>

      {/* Mobile Drawer Backdrop & Panel */}
      <div
        className={`fixed inset-0 z-40 lg:hidden ${isOpen ? 'pointer-events-auto' : 'pointer-events-none'}`}
        role="dialog"
        aria-modal="true"
        aria-label="Navigation menu"
      >
        {/* Backdrop */}
        <div
          className={`fixed inset-0 bg-slate-950/60 backdrop-blur-xs transition-opacity duration-200 ${isOpen ? 'opacity-100' : 'opacity-0'}`}
          onClick={onClose}
          aria-hidden="true"
        />
        {/* Slide-in panel */}
        <aside
          className={`relative z-50 flex h-full w-64 max-w-[80vw] flex-col shadow-xl transition-transform duration-200 ease-in-out ${isOpen ? 'translate-x-0' : '-translate-x-full'}`}
        >
          <SidebarContent collapsed={false} onClose={onClose} />
        </aside>
      </div>
    </>
  );
}
