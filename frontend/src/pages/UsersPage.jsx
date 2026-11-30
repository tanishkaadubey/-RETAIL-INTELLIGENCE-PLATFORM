import { useCallback, useEffect, useRef, useState } from 'react';
import { extractApiError } from '../api/client';
import {
  createUser,
  listUsers,
  resetUserPassword,
  updateUserAccount,
} from '../api/userService';
import ExportMenu from '../components/common/ExportMenu';
import {
  AlertTriangleIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  EditIcon,
  EyeIcon,
  EyeOffIcon,
  KeyIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  ShieldCheckIcon,
  UsersIcon,
} from '../components/common/Icons';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  Spinner,
} from '../components/common/UI';
import { useAuthStore } from '../store/authStore';
import {
  buildExportFilename,
  exportToCsv,
  exportToExcel,
  exportToPdf,
  getExportDateStamp,
  triggerPrintReport,
} from '../utils/exportUtils';
import {
  formatRoleLabel,
  getUserDisplayName,
  getUserInitials,
  USER_ROLES,
} from '../utils/roleUtils';

const PAGE_SIZE = 10;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function ModalShell({ title, description, onClose, children }) {
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-[#2e3446] dark:bg-[#1a1d27]">
        <div className="mb-4 flex items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-[#2e3446]">
          <div>
            <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-50">{title}</h3>
            {description && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:text-slate-500 dark:hover:bg-[#222634] dark:hover:text-slate-200"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export default function UsersPage() {
  const currentUser = useAuthStore((state) => state.user);
  const stores = useAuthStore((state) => state.stores);
  const updateCurrentUser = useAuthStore((state) => state.updateUser);

  // Filters & pagination
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [storeFilter, setStoreFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  // Users list state
  const [usersState, setUsersState] = useState({
    results: [],
    count: 0,
    page: 1,
    totalPages: 1,
    loading: true,
    error: null,
  });

  // Page-level feedback
  const [bannerSuccess, setBannerSuccess] = useState(null);
  const [bannerError, setBannerError] = useState(null);
  const [exportStatus, setExportStatus] = useState(null);

  // Create / Edit User modal state
  const [userModal, setUserModal] = useState({
    open: false,
    mode: 'create', // 'create' | 'edit'
    targetUser: null,
  });
  const [formName, setFormName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formRole, setFormRole] = useState(USER_ROLES.STORE_MANAGER);
  const [formStoreId, setFormStoreId] = useState('');
  const [formIsActive, setFormIsActive] = useState(true);
  const [formPassword, setFormPassword] = useState('');
  const [showFormPassword, setShowFormPassword] = useState(false);
  const [formSaving, setFormSaving] = useState(false);
  const [formError, setFormError] = useState(null);

  // Reset Password modal state
  const [resetModal, setResetModal] = useState({
    open: false,
    targetUser: null,
  });
  const [resetPassword, setResetPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [showResetPw, setShowResetPw] = useState(false);
  const [resetSaving, setResetSaving] = useState(false);
  const [resetError, setResetError] = useState(null);

  // Confirmation modal for sensitive actions (activate/deactivate or Admin demotion)
  const [confirmModal, setConfirmModal] = useState({
    open: false,
    title: '',
    description: '',
    confirmLabel: 'Confirm',
    variant: 'danger',
    loading: false,
    onConfirm: null,
  });

  const abortRef = useRef(null);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchUsers = useCallback(
    async ({ signal } = {}) => {
      setUsersState((prev) => ({ ...prev, loading: true, error: null }));
      try {
        const data = await listUsers({
          search: debouncedSearch,
          role: roleFilter,
          storeId: storeFilter,
          isActive: statusFilter,
          page,
          pageSize: PAGE_SIZE,
          signal,
        });
        setUsersState({
          results: Array.isArray(data?.results) ? data.results : [],
          count: data?.count ?? 0,
          page: data?.page ?? page,
          totalPages: data?.total_pages ?? 1,
          loading: false,
          error: null,
        });
      } catch (error) {
        if (error.name === 'CanceledError' || error.name === 'AbortError') {
          return;
        }
        setUsersState((prev) => ({
          ...prev,
          loading: false,
          error: extractApiError(error, 'Failed to load users.'),
        }));
      }
    },
    [debouncedSearch, roleFilter, storeFilter, statusFilter, page]
  );

  useEffect(() => {
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    void fetchUsers({ signal: controller.signal });

    return () => controller.abort();
  }, [fetchUsers]);

  const openCreateModal = () => {
    setFormName('');
    setFormEmail('');
    setFormRole(USER_ROLES.STORE_MANAGER);
    setFormStoreId(stores[0]?.id ? String(stores[0].id) : '');
    setFormIsActive(true);
    setFormPassword('');
    setShowFormPassword(false);
    setFormError(null);
    setUserModal({ open: true, mode: 'create', targetUser: null });
  };

  const openEditModal = (target) => {
    setFormName(target.name || '');
    setFormEmail(target.email || '');
    setFormRole(target.role || USER_ROLES.STORE_MANAGER);
    setFormStoreId(
      target.store_id != null
        ? String(target.store_id)
        : stores[0]?.id
          ? String(stores[0].id)
          : ''
    );
    setFormIsActive(Boolean(target.is_active));
    setFormPassword('');
    setFormError(null);
    setUserModal({ open: true, mode: 'edit', targetUser: target });
  };

  const executeEditSave = async (targetUser, payload) => {
    setFormSaving(true);
    setFormError(null);
    try {
      const updated = await updateUserAccount(targetUser.id, payload);
      if (currentUser && updated.id === currentUser.id) {
        updateCurrentUser(updated);
      }
      setUserModal({ open: false, mode: 'edit', targetUser: null });
      setBannerError(null);
      setBannerSuccess(`Updated account for ${getUserDisplayName(updated)}.`);
      await fetchUsers();
    } catch (error) {
      setFormError(extractApiError(error, 'Failed to update user account.'));
    } finally {
      setFormSaving(false);
    }
  };

  const handleSaveUserForm = async (event) => {
    event.preventDefault();
    setFormError(null);

    const trimmedName = formName.trim();
    const trimmedEmail = formEmail.trim().toLowerCase();

    if (!trimmedName) {
      setFormError('Display name is required.');
      return;
    }
    if (!trimmedEmail || !EMAIL_REGEX.test(trimmedEmail)) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (formRole === USER_ROLES.STORE_MANAGER && !formStoreId) {
      setFormError('Store Manager accounts must have a valid assigned store.');
      return;
    }

    if (userModal.mode === 'create') {
      if (!formPassword || formPassword.length < 8) {
        setFormError('Initial password must be at least 8 characters long.');
        return;
      }

      setFormSaving(true);
      try {
        const created = await createUser({
          name: trimmedName,
          email: trimmedEmail,
          role: formRole,
          storeId: formRole === USER_ROLES.STORE_MANAGER ? Number(formStoreId) : null,
          isActive: formIsActive,
          password: formPassword,
        });
        setUserModal({ open: false, mode: 'create', targetUser: null });
        setBannerError(null);
        setBannerSuccess(`Created user ${getUserDisplayName(created)}.`);
        await fetchUsers();
      } catch (error) {
        setFormError(extractApiError(error, 'Failed to create user.'));
      } finally {
        setFormSaving(false);
      }
      return;
    }

    // Edit mode
    const target = userModal.targetUser;
    const payload = {
      name: trimmedName,
      email: trimmedEmail,
      role: formRole,
      storeId: formRole === USER_ROLES.STORE_MANAGER ? Number(formStoreId) : null,
      isActive: formIsActive,
    };

    const isDemotingAdmin =
      target.role === USER_ROLES.ADMIN && formRole !== USER_ROLES.ADMIN;
    const isDeactivating = target.is_active && !formIsActive;

    if (isDemotingAdmin || isDeactivating) {
      setConfirmModal({
        open: true,
        title: isDeactivating
          ? 'Confirm Account Deactivation'
          : 'Confirm Admin Role Change',
        description: isDeactivating
          ? `Are you sure you want to deactivate ${getUserDisplayName(target)}? They will no longer be able to sign in.`
          : `Are you sure you want to change ${getUserDisplayName(target)}'s role from Admin to ${formatRoleLabel(formRole)}?`,
        confirmLabel: 'Confirm Changes',
        variant: 'danger',
        loading: false,
        onConfirm: async () => {
          setConfirmModal((prev) => ({ ...prev, open: false }));
          await executeEditSave(target, payload);
        },
      });
      return;
    }

    await executeEditSave(target, payload);
  };

  const handleToggleActiveRequest = (target) => {
    const nextStatus = !target.is_active;
    const actionVerb = nextStatus ? 'Activate' : 'Deactivate';

    setConfirmModal({
      open: true,
      title: `${actionVerb} User Account`,
      description: nextStatus
        ? `Restore sign-in access for ${getUserDisplayName(target)} (${target.email})?`
        : `Deactivate ${getUserDisplayName(target)} (${target.email})? They will immediately lose access to the platform.`,
      confirmLabel: actionVerb,
      variant: nextStatus ? 'primary' : 'danger',
      loading: false,
      onConfirm: async () => {
        setConfirmModal((prev) => ({ ...prev, loading: true }));
        setBannerError(null);
        setBannerSuccess(null);
        try {
          const updated = await updateUserAccount(target.id, {
            isActive: nextStatus,
          });
          setConfirmModal((prev) => ({ ...prev, open: false, loading: false }));
          setBannerSuccess(
            `${getUserDisplayName(updated)} has been ${
              nextStatus ? 'activated' : 'deactivated'
            }.`
          );
          await fetchUsers();
        } catch (error) {
          setConfirmModal((prev) => ({ ...prev, open: false, loading: false }));
          setBannerError(
            extractApiError(
              error,
              `Unable to ${actionVerb.toLowerCase()} user account.`
            )
          );
        }
      },
    });
  };

  const openResetPasswordModal = (target) => {
    setResetPassword('');
    setResetConfirmPassword('');
    setShowResetPw(false);
    setResetError(null);
    setResetModal({ open: true, targetUser: target });
  };

  const handleResetPasswordSubmit = async (event) => {
    event.preventDefault();
    setResetError(null);

    if (!resetPassword || resetPassword.length < 8) {
      setResetError('New password must be at least 8 characters long.');
      return;
    }
    if (resetPassword !== resetConfirmPassword) {
      setResetError('New password and confirmation do not match.');
      return;
    }

    setResetSaving(true);
    try {
      await resetUserPassword(resetModal.targetUser.id, {
        newPassword: resetPassword,
        confirmPassword: resetConfirmPassword,
      });
      const targetName = getUserDisplayName(resetModal.targetUser);
      setResetModal({ open: false, targetUser: null });
      setBannerError(null);
      setBannerSuccess(`Password reset successfully for ${targetName}.`);
    } catch (error) {
      setResetError(extractApiError(error, 'Failed to reset user password.'));
    } finally {
      setResetSaving(false);
    }
  };

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setRoleFilter('');
    setStoreFilter('');
    setStatusFilter('');
    setPage(1);
  };

  const hasActiveFilters =
    Boolean(debouncedSearch) ||
    Boolean(roleFilter) ||
    Boolean(storeFilter) ||
    Boolean(statusFilter);

  // Never include passwords, tokens, or sensitive auth fields in exports
  const exportColumns = [
    { label: 'Name', value: (u) => getUserDisplayName(u) },
    { key: 'email', label: 'Email' },
    { label: 'Role', value: (u) => formatRoleLabel(u.role) },
    {
      label: 'Assigned Store',
      value: (u) =>
        u.role === USER_ROLES.ADMIN ? 'All Stores' : u.store_name || 'Unassigned',
    },
    { label: 'Status', value: (u) => (u.is_active ? 'Active' : 'Inactive') },
    {
      label: 'Created At',
      value: (u) => (u.created_at ? String(u.created_at).slice(0, 10) : '—'),
    },
  ];

  const handleExportExcel = () =>
    exportToExcel({
      filename: buildExportFilename('user_management', 'directory', 'xlsx'),
      sheets: [
        {
          name: 'Users',
          columns: exportColumns,
          rows: usersState.results,
        },
      ],
    });

  const handleExportCsv = () =>
    exportToCsv({
      filename: buildExportFilename('user_management', 'directory', 'csv'),
      columns: exportColumns,
      rows: usersState.results,
    });

  const handleExportPdf = () =>
    exportToPdf({
      filename: buildExportFilename('user_management', 'directory', 'pdf'),
      title: 'User Management Directory',
      subtitle: 'Authorized Admin and Store Manager accounts',
      metadata: [
        { label: 'Visible Users', value: String(usersState.results.length) },
        { label: 'Total Matching', value: String(usersState.count) },
        { label: 'Page', value: `${usersState.page} of ${usersState.totalPages}` },
        { label: 'Generated', value: getExportDateStamp() },
      ],
      sections: [
        {
          title: 'User Accounts',
          columns: exportColumns,
          rows: usersState.results,
        },
      ],
    });

  return (
    <div className="space-y-6">
      <div className="print-only border-b border-slate-300 pb-3">
        <h1 className="text-lg font-bold text-slate-900">
          Retail Intelligence Platform — User Directory
        </h1>
        <p className="text-xs text-slate-600">
          Showing {usersState.results.length} of {usersState.count} users · Printed: {getExportDateStamp()}
        </p>
      </div>

      <PageHeader
        title="User Management"
        description="Manage Admin and Store Manager accounts, store assignments, and access status."
        badge={<Badge variant="primary">Admin Only</Badge>}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ExportMenu
              onExportExcel={handleExportExcel}
              onExportCsv={handleExportCsv}
              onExportPdf={handleExportPdf}
              onPrint={triggerPrintReport}
              disabled={usersState.loading || usersState.results.length === 0}
              onStatus={setExportStatus}
            />
            <Button variant="primary" onClick={openCreateModal}>
              <PlusIcon className="h-4 w-4" />
              Add User
            </Button>
          </div>
        }
      />

      {exportStatus && (
        <Alert
          variant={exportStatus.type === 'error' ? 'error' : 'success'}
          className="no-print"
        >
          {exportStatus.message}
        </Alert>
      )}
      {bannerSuccess && <Alert variant="success">{bannerSuccess}</Alert>}
      {bannerError && <Alert variant="error">{bannerError}</Alert>}

      {/* Filters & Search Card */}
      <Card padding="p-4" className="no-print">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-12">
          {/* Search */}
          <div className="relative lg:col-span-5">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by name or email…"
              aria-label="Search users by name or email"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 transition-colors focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100 dark:focus:border-blue-400 dark:focus:bg-[#1a1d27]"
            />
          </div>

          {/* Role Filter */}
          <div className="lg:col-span-2">
            <select
              aria-label="Filter by role"
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setPage(1);
              }}
              className="w-full cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-200"
            >
              <option value="">All Roles</option>
              <option value={USER_ROLES.ADMIN}>Admin</option>
              <option value={USER_ROLES.STORE_MANAGER}>Store Manager</option>
            </select>
          </div>

          {/* Store Filter */}
          <div className="lg:col-span-3">
            <select
              aria-label="Filter by store"
              value={storeFilter}
              onChange={(e) => {
                setStoreFilter(e.target.value);
                setPage(1);
              }}
              className="w-full cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-200"
            >
              <option value="">All Stores</option>
              {stores.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                </option>
              ))}
            </select>
          </div>

          {/* Status Filter */}
          <div className="lg:col-span-2">
            <select
              aria-label="Filter by account status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="w-full cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-200"
            >
              <option value="">All Statuses</option>
              <option value="true">Active</option>
              <option value="false">Inactive</option>
            </select>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>
            Showing <strong className="text-slate-700 dark:text-slate-200">{usersState.results.length}</strong> of{' '}
            <strong className="text-slate-700 dark:text-slate-200">{usersState.count}</strong> users
          </span>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="cursor-pointer font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
            >
              Clear filters
            </button>
          )}
        </div>
      </Card>

      {/* Users Table */}
      <Card padding="p-0" className="overflow-hidden">
        {usersState.loading ? (
          <div className="flex flex-col items-center justify-center gap-3 py-16">
            <Spinner size="lg" className="text-blue-600 dark:text-blue-400" />
            <p className="text-sm text-slate-500 dark:text-slate-400">Loading user directory…</p>
          </div>
        ) : usersState.error ? (
          <div className="flex flex-col items-center justify-center gap-4 p-8">
            <Alert variant="error" className="max-w-lg">
              {usersState.error}
            </Alert>
            <Button variant="secondary" onClick={() => fetchUsers()}>
              <RefreshIcon className="h-4 w-4" />
              Retry
            </Button>
          </div>
        ) : usersState.results.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={UsersIcon}
              title="No Users Found"
              description={
                hasActiveFilters
                  ? 'No user accounts match your current search or filter criteria.'
                  : 'No user accounts were found.'
              }
              action={
                hasActiveFilters ? (
                  <Button variant="secondary" onClick={resetFilters}>
                    Clear Filters
                  </Button>
                ) : (
                  <Button variant="primary" onClick={openCreateModal}>
                    <PlusIcon className="h-4 w-4" />
                    Add User
                  </Button>
                )
              }
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs uppercase tracking-wide text-slate-500 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-400">
                    <th className="px-5 py-3.5 font-semibold">User</th>
                    <th className="px-5 py-3.5 font-semibold">Role</th>
                    <th className="px-5 py-3.5 font-semibold">Assigned Store</th>
                    <th className="px-5 py-3.5 font-semibold">Status</th>
                    <th className="no-print px-5 py-3.5 text-right font-semibold">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#2e3446]/60">
                  {usersState.results.map((item) => {
                    const isSelf = currentUser && item.id === currentUser.id;
                    const displayName = getUserDisplayName(item);
                    const initials = getUserInitials(item);
                    const itemIsAdmin = item.role === USER_ROLES.ADMIN;

                    return (
                      <tr
                        key={item.id}
                        className="transition-colors hover:bg-slate-50/80 dark:hover:bg-[#222634]"
                      >
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            {item.profile_picture ? (
                              <img
                                src={item.profile_picture}
                                alt={displayName}
                                className="h-9 w-9 shrink-0 rounded-lg object-cover ring-1 ring-slate-200 dark:ring-[#2e3446]"
                              />
                            ) : (
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-100 text-xs font-semibold text-blue-700 dark:bg-blue-500/20 dark:text-blue-300">
                                {initials}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="truncate font-medium text-slate-900 dark:text-slate-50">
                                  {displayName}
                                </span>
                                {isSelf && (
                                  <Badge variant="neutral">You</Badge>
                                )}
                              </div>
                              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                                {item.email}
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="px-5 py-3.5">
                          <Badge variant={itemIsAdmin ? 'primary' : 'neutral'}>
                            {itemIsAdmin && (
                              <ShieldCheckIcon className="h-3 w-3" />
                            )}
                            {formatRoleLabel(item.role)}
                          </Badge>
                        </td>

                        <td className="px-5 py-3.5 text-slate-600 dark:text-slate-300">
                          {itemIsAdmin
                            ? 'All Stores'
                            : item.store_name || (
                                <span className="text-amber-600 dark:text-amber-400">
                                  Unassigned
                                </span>
                              )}
                        </td>

                        <td className="px-5 py-3.5">
                          <Badge
                            variant={item.is_active ? 'success' : 'danger'}
                          >
                            {item.is_active ? 'Active' : 'Inactive'}
                          </Badge>
                        </td>

                        <td className="no-print px-5 py-3.5 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => openEditModal(item)}
                              title="Edit user"
                            >
                              <EditIcon className="h-3.5 w-3.5" />
                              Edit
                            </Button>

                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => openResetPasswordModal(item)}
                              title="Reset user password"
                            >
                              <KeyIcon className="h-3.5 w-3.5" />
                              Reset Password
                            </Button>

                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleToggleActiveRequest(item)}
                              className={
                                item.is_active
                                  ? 'text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:text-rose-400 dark:hover:bg-rose-900/20'
                                  : 'text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800 dark:text-emerald-400 dark:hover:bg-emerald-900/20'
                              }
                            >
                              {item.is_active ? 'Deactivate' : 'Activate'}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="no-print flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 bg-slate-50/50 px-5 py-3.5 text-sm dark:border-[#2e3446] dark:bg-[#222634]/50">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Page <strong className="text-slate-800 dark:text-slate-200">{usersState.page}</strong> of{' '}
                <strong className="text-slate-800 dark:text-slate-200">{usersState.totalPages}</strong>
              </span>

              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={usersState.page <= 1 || usersState.loading}
                >
                  <ChevronLeftIcon className="h-3.5 w-3.5" />
                  Previous
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    setPage((p) => Math.min(usersState.totalPages, p + 1))
                  }
                  disabled={
                    usersState.page >= usersState.totalPages || usersState.loading
                  }
                >
                  Next
                  <ChevronRightIcon className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>

      {/* Create / Edit User Modal */}
      {userModal.open && (
        <ModalShell
          title={userModal.mode === 'create' ? 'Add New User' : 'Edit User'}
          description={
            userModal.mode === 'create'
              ? 'Create an Admin or Store Manager account with immediate access control.'
              : `Update account details for ${userModal.targetUser?.email}.`
          }
          onClose={() =>
            !formSaving &&
            setUserModal({ open: false, mode: 'create', targetUser: null })
          }
        >
          <form onSubmit={handleSaveUserForm} className="space-y-4">
            {formError && <Alert variant="error">{formError}</Alert>}

            <div>
              <label
                htmlFor="user-form-name"
                className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Display Name
              </label>
              <input
                id="user-form-name"
                type="text"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="e.g. Priya Sharma"
                maxLength={255}
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="user-form-email"
                className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Email Address
              </label>
              <input
                id="user-form-email"
                type="email"
                value={formEmail}
                onChange={(e) => setFormEmail(e.target.value)}
                placeholder="name@company.com"
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="user-form-role"
                  className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  Role
                </label>
                <select
                  id="user-form-role"
                  value={formRole}
                  onChange={(e) => {
                    const nextRole = e.target.value;
                    setFormRole(nextRole);
                    if (
                      nextRole === USER_ROLES.STORE_MANAGER &&
                      !formStoreId &&
                      stores.length > 0
                    ) {
                      setFormStoreId(String(stores[0].id));
                    }
                  }}
                  className="w-full cursor-pointer rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
                >
                  <option value={USER_ROLES.ADMIN}>Admin</option>
                  <option value={USER_ROLES.STORE_MANAGER}>Store Manager</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="user-form-status"
                  className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  Account Status
                </label>
                <select
                  id="user-form-status"
                  value={formIsActive ? 'true' : 'false'}
                  onChange={(e) => setFormIsActive(e.target.value === 'true')}
                  className="w-full cursor-pointer rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
                >
                  <option value="true">Active</option>
                  <option value="false">Inactive</option>
                </select>
              </div>
            </div>

            {formRole === USER_ROLES.STORE_MANAGER && (
              <div>
                <label
                  htmlFor="user-form-store"
                  className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  Assigned Store
                </label>
                <select
                  id="user-form-store"
                  value={formStoreId}
                  onChange={(e) => setFormStoreId(e.target.value)}
                  className="w-full cursor-pointer rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
                >
                  <option value="">Select a store…</option>
                  {stores.map((store) => (
                    <option key={store.id} value={store.id}>
                      {store.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {userModal.mode === 'create' && (
              <div>
                <label
                  htmlFor="user-form-password"
                  className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  Initial Password
                </label>
                <div className="relative">
                  <input
                    id="user-form-password"
                    type={showFormPassword ? 'text' : 'password'}
                    value={formPassword}
                    onChange={(e) => setFormPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    autoComplete="new-password"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 pr-10 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowFormPassword((prev) => !prev)}
                    aria-label={
                      showFormPassword ? 'Hide password' : 'Show password'
                    }
                    className="absolute inset-y-0 right-0 flex cursor-pointer items-center px-3 text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300"
                  >
                    {showFormPassword ? (
                      <EyeOffIcon className="h-4 w-4" />
                    ) : (
                      <EyeIcon className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() =>
                  setUserModal({ open: false, mode: 'create', targetUser: null })
                }
                disabled={formSaving}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                loading={formSaving}
                disabled={formSaving}
              >
                {formSaving
                  ? 'Saving…'
                  : userModal.mode === 'create'
                    ? 'Create User'
                    : 'Save Changes'}
              </Button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* Reset Password Modal */}
      {resetModal.open && (
        <ModalShell
          title="Reset User Password"
          description={`Set a new password for ${getUserDisplayName(resetModal.targetUser)} (${resetModal.targetUser?.email}).`}
          onClose={() =>
            !resetSaving && setResetModal({ open: false, targetUser: null })
          }
        >
          <form onSubmit={handleResetPasswordSubmit} className="space-y-4">
            {resetError && <Alert variant="error">{resetError}</Alert>}

            <div>
              <label
                htmlFor="reset-new-password"
                className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                New Password
              </label>
              <div className="relative">
                <input
                  id="reset-new-password"
                  type={showResetPw ? 'text' : 'password'}
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  autoComplete="new-password"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 pr-10 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => setShowResetPw((prev) => !prev)}
                  aria-label={showResetPw ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 flex cursor-pointer items-center px-3 text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300"
                >
                  {showResetPw ? (
                    <EyeOffIcon className="h-4 w-4" />
                  ) : (
                    <EyeIcon className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="reset-confirm-password"
                className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Confirm New Password
              </label>
              <input
                id="reset-confirm-password"
                type={showResetPw ? 'text' : 'password'}
                value={resetConfirmPassword}
                onChange={(e) => setResetConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                autoComplete="new-password"
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setResetModal({ open: false, targetUser: null })}
                disabled={resetSaving}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                loading={resetSaving}
                disabled={resetSaving}
              >
                {resetSaving ? 'Resetting…' : 'Reset Password'}
              </Button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* Confirmation Modal */}
      {confirmModal.open && (
        <ModalShell
          title={confirmModal.title}
          onClose={() =>
            !confirmModal.loading &&
            setConfirmModal((prev) => ({ ...prev, open: false }))
          }
        >
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200">
              <AlertTriangleIcon className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
              <p>{confirmModal.description}</p>
            </div>

            <div className="flex items-center justify-end gap-2.5">
              <Button
                type="button"
                variant="secondary"
                onClick={() =>
                  setConfirmModal((prev) => ({ ...prev, open: false }))
                }
                disabled={confirmModal.loading}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant={confirmModal.variant}
                loading={confirmModal.loading}
                disabled={confirmModal.loading}
                onClick={() => confirmModal.onConfirm?.()}
              >
                {confirmModal.confirmLabel}
              </Button>
            </div>
          </div>
        </ModalShell>
      )}
    </div>
  );
}
