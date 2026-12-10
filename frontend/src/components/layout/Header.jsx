import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { getNotifications, markAllAlertsRead, updateAlertStatus } from '../../api/alertsService';
import { useAuthStore } from '../../store/authStore';
import { useThemeStore } from '../../store/themeStore';
import {
  formatRoleLabel,
  getUserDisplayName,
  getUserInitials,
  isAdminUser,
} from '../../utils/roleUtils';
import {
  BellIcon,
  ChevronDownIcon,
  LockIcon,
  LogoutIcon,
  MenuIcon,
  MoonIcon,
  RefreshIcon,
  SettingsIcon,
  StoreIcon,
  SunIcon,
  UserIcon,
} from '../common/Icons';
import { Badge, Spinner } from '../common/UI';

const ROUTE_TITLES = {
  '/dashboard': 'Dashboard Overview',
  '/comparison': 'Sales Comparison',
  '/analytics': 'Advanced Analytics & Drill-Down',
  '/anomalies': 'Sales Anomaly Detection',
  '/reports': 'Executive Reports',
  '/alerts': 'Business Alerts',
  '/upload-data': 'Upload Sales Data',
  '/forecast': 'Demand Forecast',
  '/recommendations': 'Product Recommendations',
  '/users': 'User Management',
  '/profile': 'Profile',
  '/settings': 'Settings',
};

export default function Header({ onOpenMobileNav }) {
  const location = useLocation();
  const navigate = useNavigate();
  const storeRef = useRef(null);
  const profileRef = useRef(null);
  const notifRef = useRef(null);
  const storeTriggerRef = useRef(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [storeMenuOpen, setStoreMenuOpen] = useState(false);
  const [notifications, setNotifications] = useState({ unread_count: 0, recent: [] });
  const [notifLoading, setNotifLoading] = useState(false);

  const theme = useThemeStore((state) => state.theme);
  const toggleTheme = useThemeStore((state) => state.toggleTheme);
  const isDark = theme === 'dark';

  const user = useAuthStore((state) => state.user);
  const stores = useAuthStore((state) => state.stores);
  const selectedStoreId = useAuthStore((state) => state.selectedStoreId);
  const storesLoading = useAuthStore((state) => state.storesLoading);
  const storesError = useAuthStore((state) => state.storesError);
  const setSelectedStoreId = useAuthStore((state) => state.setSelectedStoreId);
  const refreshStores = useAuthStore((state) => state.refreshStores);
  const logout = useAuthStore((state) => state.logout);

  const isAdmin = isAdminUser(user);
  const pageTitle = ROUTE_TITLES[location.pathname] || 'Retail Intelligence';
  const displayName = getUserDisplayName(user);
  const initials = getUserInitials(user);
  const roleLabel = formatRoleLabel(user?.role);

  const assignedStore =
    stores.find((store) => store.id === user?.store_id) || stores[0] || null;
  const assignedStoreLabel =
    assignedStore?.name || user?.store_name || 'No Store Assigned';

  const fetchNotifications = useCallback(async () => {
    try {
      setNotifLoading(true);
      const res = await getNotifications();
      setNotifications({
        unread_count: res?.unread_count || 0,
        recent: res?.recent || [],
      });
    } catch {
      // Silently ignore notification poll failures so header remains non-blocking
    } finally {
      setNotifLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchNotifications();
    const timer = setInterval(fetchNotifications, 60000);
    return () => clearInterval(timer);
  }, [fetchNotifications, location.pathname]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (profileRef.current && !profileRef.current.contains(event.target)) {
        setProfileOpen(false);
      }
      if (storeRef.current && !storeRef.current.contains(event.target)) {
        setStoreMenuOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(event.target)) {
        setNotifOpen(false);
      }
    };
    const handleEscape = (event) => {
      if (event.key === 'Escape') {
        setProfileOpen(false);
        setNotifOpen(false);
        setStoreMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const handleNavigate = (path) => {
    setProfileOpen(false);
    navigate(path);
  };

  const storeOptions = [
    { id: '', name: 'All Stores' },
    ...stores.map((store) => ({ id: String(store.id), name: store.name })),
  ];
  const selectedStore = stores.find(
    (store) =>
      selectedStoreId !== null && String(store.id) === String(selectedStoreId)
  );
  const selectedStoreValue =
    selectedStoreId === null ? '' : String(selectedStoreId);
  const selectedStoreName = selectedStore?.name || 'All Stores';

  const handleStoreMenuKeyDown = (event) => {
    const options = storeRef.current?.querySelectorAll('[role="option"]');
    if (!options?.length) return;

    const activeIndex = Array.from(options).indexOf(document.activeElement);
    let nextIndex = activeIndex;
    if (event.key === 'ArrowDown') {
      nextIndex = activeIndex < options.length - 1 ? activeIndex + 1 : 0;
    } else if (event.key === 'ArrowUp') {
      nextIndex = activeIndex > 0 ? activeIndex - 1 : options.length - 1;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = options.length - 1;
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setStoreMenuOpen(false);
      storeTriggerRef.current?.focus();
      return;
    } else {
      return;
    }

    event.preventDefault();
    options[nextIndex]?.focus();
  };

  const handleLogout = () => {
    setProfileOpen(false);
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-white/95 px-4 backdrop-blur-xs dark:border-[#2e3446]/80 dark:bg-[#1a1d27]/95 sm:gap-4 sm:px-6 lg:px-8">
      {/* Left: Mobile Menu Button + Page Context */}
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 lg:hidden"
        >
          <MenuIcon className="h-5 w-5" />
        </button>

        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-50 sm:text-base">
            {pageTitle}
          </h2>
        </div>
      </div>

      {/* Right: Store Scope + Theme Toggle + User Role + Profile/Logout */}
      <div className="flex items-center gap-1.5 sm:gap-2.5">
        {/* Store Selector (Admin Only) vs Assigned Store Badge (Store Manager) */}
        {isAdmin ? (
          <div className="flex items-center gap-1.5">
            <div className="relative" ref={storeRef}>
              <button
                ref={storeTriggerRef}
                type="button"
                aria-label="Select store scope"
                aria-haspopup="listbox"
                aria-expanded={storeMenuOpen}
                aria-controls="store-scope-options"
                disabled={storesLoading && stores.length === 0}
                onClick={() => {
                  const nextOpen = !storeMenuOpen;
                  setStoreMenuOpen(nextOpen);
                  if (nextOpen) {
                    requestAnimationFrame(() =>
                      storeRef.current
                        ?.querySelector('[role="option"][aria-selected="true"]')
                        ?.focus()
                    );
                  }
                }}
                onKeyDown={(event) => {
                  if (
                    event.key === 'ArrowDown' ||
                    event.key === 'Enter' ||
                    event.key === ' '
                  ) {
                    event.preventDefault();
                    setStoreMenuOpen(true);
                    requestAnimationFrame(() =>
                      storeRef.current
                        ?.querySelector('[role="option"][aria-selected="true"]')
                        ?.focus()
                    );
                  }
                }}
                className="inline-flex h-9 max-w-[150px] cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 shadow-sm transition-colors duration-150 hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30 disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#334155] dark:bg-[#172033] dark:text-[#E2E8F0] dark:hover:border-slate-500 dark:hover:bg-[#263449] sm:max-w-none sm:px-3 sm:text-sm"
              >
                <StoreIcon className="h-4 w-4 shrink-0 text-blue-600 dark:text-[#60A5FA]" />
                <span className="truncate">{selectedStoreName}</span>
                <ChevronDownIcon
                  className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-150 dark:text-slate-400 ${
                    storeMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {storeMenuOpen && (
                <div
                  role="listbox"
                  id="store-scope-options"
                  aria-label="Store scope options"
                  onKeyDown={handleStoreMenuKeyDown}
                  className="absolute right-0 z-50 mt-2 w-52 origin-top-right rounded-xl border border-[#E2E8F0] bg-white p-1.5 text-[#334155] shadow-lg shadow-slate-900/10 ring-1 ring-slate-900/5 dark:border-[#334155] dark:bg-[#172033] dark:text-[#E2E8F0] dark:shadow-black/25 dark:ring-white/5"
                >
                  {storeOptions.map((option, index) => {
                    const selected = option.id === selectedStoreValue;
                    return (
                      <Fragment key={option.id || 'all-stores'}>
                        {index === 1 && (
                          <div
                            className="my-1.5 border-t border-[#F1F5F9] dark:border-slate-700/80"
                            aria-hidden="true"
                          />
                        )}
                        <button
                          type="button"
                          role="option"
                          aria-selected={selected}
                          tabIndex={selected ? 0 : -1}
                          onClick={() => {
                            setSelectedStoreId(option.id || null);
                            setStoreMenuOpen(false);
                            storeTriggerRef.current?.focus();
                          }}
                          className={`flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 ${
                            selected
                              ? 'bg-[#EFF6FF] font-semibold text-[#2563EB] dark:bg-[#233B61] dark:text-[#60A5FA]'
                              : 'text-[#334155] hover:bg-[#F1F5F9] dark:text-[#E2E8F0] dark:hover:bg-[#263449]'
                          }`}
                        >
                          <span>{option.name}</span>
                          {selected && (
                            <svg
                              className="h-4 w-4 shrink-0"
                              viewBox="0 0 20 20"
                              fill="none"
                              aria-hidden="true"
                            >
                              <path
                                d="m5 10 3.2 3.2L15.5 6"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                          )}
                        </button>
                      </Fragment>
                    );
                  })}
                </div>
              )}
            </div>

            {storesLoading && (
              <Spinner size="sm" className="text-blue-600 dark:text-blue-400" />
            )}

            {storesError && !storesLoading && (
              <button
                type="button"
                onClick={refreshStores}
                title="Retry loading stores"
                aria-label="Retry loading stores"
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-700 transition-colors hover:bg-amber-100 dark:border-amber-800/50 dark:bg-amber-900/20 dark:text-amber-400 dark:hover:bg-amber-900/40"
              >
                <RefreshIcon className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        ) : (
          <div
            className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-300 sm:inline-flex"
            title="Store Managers are scoped to their assigned store"
          >
            <StoreIcon className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            <span>{assignedStoreLabel}</span>
            <LockIcon className="h-3 w-3 text-slate-400 dark:text-slate-500" />
          </div>
        )}

        <div className="hidden h-5 w-px bg-slate-200 dark:bg-[#2e3446] sm:block" />

        {/* Theme Toggle */}
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 transition-colors hover:border-slate-300 hover:bg-white hover:text-slate-900 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-300 dark:hover:border-[#3b4257] dark:hover:bg-[#2a2e3e] dark:hover:text-slate-100"
        >
          {isDark ? (
            <SunIcon className="h-4 w-4 text-amber-400" />
          ) : (
            <MoonIcon className="h-4 w-4" />
          )}
        </button>

        {/* Notifications Bell */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => {
              setNotifOpen((prev) => !prev);
              setProfileOpen(false);
            }}
            aria-label="Notifications"
            aria-expanded={notifOpen}
            className="relative inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 transition-colors hover:border-slate-300 hover:bg-white hover:text-slate-900 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-300 dark:hover:border-[#3b4257] dark:hover:bg-[#2a2e3e] dark:hover:text-slate-100"
          >
            <BellIcon className="h-4 w-4" />
            {notifications.unread_count > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                {notifications.unread_count > 99 ? '99+' : notifications.unread_count}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute -right-10 mt-2 w-[calc(100vw-2rem)] max-w-80 origin-top-right rounded-xl border border-slate-200 bg-white p-2 shadow-xl ring-1 ring-slate-900/5 dark:border-[#2e3446] dark:bg-[#1a1d27] dark:ring-slate-900/20 sm:right-0 sm:w-80">
              <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2 dark:border-[#2e3446]">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Notifications ({notifications.unread_count} unread)
                </span>
                {notifications.unread_count > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      await markAllAlertsRead();
                      fetchNotifications();
                    }}
                    className="cursor-pointer text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
                  >
                    Mark all read
                  </button>
                )}
              </div>

              <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto dark:divide-[#252a38]">
                {notifLoading && notifications.recent.length === 0 ? (
                  <div className="flex justify-center py-6">
                    <Spinner size="sm" className="text-blue-600" />
                  </div>
                ) : notifications.recent.length === 0 ? (
                  <p className="px-3 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    No recent alerts.
                  </p>
                ) : (
                  notifications.recent.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={async () => {
                        setNotifOpen(false);
                        if (!item.is_read) {
                          try {
                            await updateAlertStatus(item.id, { is_read: true });
                            fetchNotifications();
                          } catch {
                            // ignore
                          }
                        }
                        navigate('/alerts');
                      }}
                      className={`flex w-full cursor-pointer flex-col gap-0.5 px-3 py-2.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-[#222634] ${
                        !item.is_read ? 'bg-blue-50/40 dark:bg-blue-500/5' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {item.title}
                        </span>
                        <Badge
                          variant={
                            item.severity === 'critical'
                              ? 'danger'
                              : item.severity === 'high'
                                ? 'warning'
                                : 'primary'
                          }
                        >
                          {item.severity}
                        </Badge>
                      </div>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {item.store_name} · {item.detection_date}
                      </span>
                    </button>
                  ))
                )}
              </div>

              <div className="border-t border-slate-100 pt-1.5 dark:border-[#2e3446]">
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen(false);
                    navigate('/alerts');
                  }}
                  className="w-full cursor-pointer rounded-lg px-3 py-2 text-center text-xs font-semibold text-blue-600 transition-colors hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-500/10"
                >
                  View all alerts
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="hidden h-5 w-px bg-slate-200 dark:bg-[#2e3446] sm:block" />

        {/* Profile & Role Menu */}
        <div className="relative" ref={profileRef}>
          <button
            type="button"
            onClick={() => setProfileOpen((prev) => !prev)}
            aria-expanded={profileOpen}
            aria-haspopup="menu"
            className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-transparent px-2 py-1.5 text-left transition-colors hover:border-slate-200 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:border-[#2e3446] dark:hover:bg-[#222634]"
          >
            {user?.profile_picture ? (
              <img
                src={user.profile_picture}
                alt={displayName}
                className="h-8 w-8 shrink-0 rounded-lg object-cover ring-1 ring-slate-200 dark:ring-[#2e3446]"
              />
            ) : (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-xs font-semibold text-white">
                {initials}
              </div>
            )}

            <div className="hidden min-w-0 text-left md:block">
              <div className="flex items-center gap-2">
                <span className="max-w-[140px] truncate text-sm font-medium text-slate-900 dark:text-slate-50">
                  {displayName}
                </span>
                <Badge variant={isAdmin ? 'primary' : 'neutral'}>
                  {roleLabel}
                </Badge>
              </div>
            </div>

            <ChevronDownIcon className="hidden h-4 w-4 text-slate-400 dark:text-slate-500 md:block" />
          </button>

          {profileOpen && (
            <div
              role="menu"
              aria-label="User profile menu"
              className="absolute right-0 mt-2 w-64 origin-top-right rounded-xl border border-slate-200 bg-white p-2 shadow-lg ring-1 ring-slate-900/5 dark:border-[#2e3446] dark:bg-[#1a1d27] dark:ring-slate-900/20"
            >
              <div className="border-b border-slate-100 px-3 py-2.5 dark:border-[#2e3446]">
                <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-50">
                  {displayName}
                </p>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">{user?.email}</p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <Badge variant={isAdmin ? 'primary' : 'neutral'}>
                    {roleLabel}
                  </Badge>
                  {!isAdmin && (
                    <Badge variant="neutral">{assignedStoreLabel}</Badge>
                  )}
                </div>
              </div>

              <div className="space-y-0.5 py-1.5">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleNavigate('/profile')}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#222634] dark:hover:text-slate-100"
                >
                  <UserIcon className="h-4 w-4 text-slate-400 dark:text-slate-500" />
                  <span>Profile</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleNavigate('/settings')}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#222634] dark:hover:text-slate-100"
                >
                  <SettingsIcon className="h-4 w-4 text-slate-400 dark:text-slate-500" />
                  <span>Settings</span>
                </button>
              </div>

              <div className="border-t border-slate-100 pt-1.5 dark:border-[#2e3446]">
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleLogout}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-rose-600 transition-colors hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-900/20"
                >
                  <LogoutIcon className="h-4 w-4" />
                  <span>Logout</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
