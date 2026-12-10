import { useEffect, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { changePassword, updateProfile } from '../api/authService';
import { extractApiError } from '../api/client';
import {
  CameraIcon,
  EyeIcon,
  EyeOffIcon,
  KeyIcon,
  LockIcon,
  SettingsIcon,
  ShieldCheckIcon,
  TrashIcon,
  UserIcon,
} from '../components/common/Icons';
import {
  Alert,
  Badge,
  Button,
  Card,
  PageHeader,
} from '../components/common/UI';
import { useAuthStore } from '../store/authStore';
import {
  formatRoleLabel,
  getUserDisplayName,
  getUserInitials,
  isAdminUser,
  USER_ROLES,
} from '../utils/roleUtils';

const MAX_PHOTO_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ProfilePage({
  defaultSection = 'profile',
  sidebarCollapsed: propSidebarCollapsed,
  onToggleSidebar: propOnToggleSidebar,
}) {
  const outletContext = useOutletContext() || {};
  const sidebarCollapsed =
    propSidebarCollapsed ?? outletContext.sidebarCollapsed ?? false;
  const onToggleSidebar =
    propOnToggleSidebar ?? outletContext.onToggleSidebar ?? null;

  const user = useAuthStore((state) => state.user);
  const stores = useAuthStore((state) => state.stores);
  const updateUser = useAuthStore((state) => state.updateUser);

  const isAdmin = isAdminUser(user);
  const roleLabel = formatRoleLabel(user?.role);
  const initials = getUserInitials(user);

  // Profile form state
  const [nameInput, setNameInput] = useState(user?.name || '');
  const [emailInput, setEmailInput] = useState(user?.email || '');
  const [roleInput, setRoleInput] = useState(user?.role || USER_ROLES.STORE_MANAGER);
  const [storeIdInput, setStoreIdInput] = useState(
    user?.store_id != null ? String(user.store_id) : ''
  );
  const [selectedPhoto, setSelectedPhoto] = useState(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState(null);
  const [removeExistingPhoto, setRemoveExistingPhoto] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState(null);
  const [profileSuccess, setProfileSuccess] = useState(null);

  const fileInputRef = useRef(null);
  const securitySectionRef = useRef(null);

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState(null);
  const [passwordSuccess, setPasswordSuccess] = useState(null);

  // Sync form fields when user changes externally (e.g. hydrateWorkspace)
  useEffect(() => {
    setNameInput(user?.name || '');
    setEmailInput(user?.email || '');
    setRoleInput(user?.role || USER_ROLES.STORE_MANAGER);
    setStoreIdInput(user?.store_id != null ? String(user.store_id) : '');
  }, [user?.name, user?.email, user?.role, user?.store_id]);

  // Revoke object URL on cleanup
  useEffect(() => {
    return () => {
      if (photoPreviewUrl) {
        URL.revokeObjectURL(photoPreviewUrl);
      }
    };
  }, [photoPreviewUrl]);

  // Scroll to security/settings section when opened via /settings
  useEffect(() => {
    if (defaultSection === 'settings' && securitySectionRef.current) {
      securitySectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [defaultSection]);

  const displayedPhotoUrl = removeExistingPhoto
    ? null
    : photoPreviewUrl || user?.profile_picture || null;

  const hasProfileChanges =
    nameInput.trim() !== (user?.name || '').trim() ||
    (isAdmin && emailInput.trim().toLowerCase() !== (user?.email || '').trim().toLowerCase()) ||
    (isAdmin && roleInput !== user?.role) ||
    (isAdmin &&
      roleInput === USER_ROLES.STORE_MANAGER &&
      storeIdInput !== (user?.store_id != null ? String(user.store_id) : '')) ||
    selectedPhoto !== null ||
    (removeExistingPhoto && Boolean(user?.profile_picture));

  const handlePhotoSelect = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setProfileError(null);
    setProfileSuccess(null);

    if (!ALLOWED_IMAGE_TYPES.includes(file.type.toLowerCase())) {
      setProfileError(
        'Unsupported image format. Please choose a JPEG, PNG, WebP, or GIF file.'
      );
      event.target.value = '';
      return;
    }

    if (file.size > MAX_PHOTO_SIZE_BYTES) {
      setProfileError('Profile photo must be 5 MB or smaller.');
      event.target.value = '';
      return;
    }

    if (photoPreviewUrl) {
      URL.revokeObjectURL(photoPreviewUrl);
    }

    setSelectedPhoto(file);
    setPhotoPreviewUrl(URL.createObjectURL(file));
    setRemoveExistingPhoto(false);
  };

  const handleRemovePhoto = () => {
    setProfileError(null);
    setProfileSuccess(null);
    if (photoPreviewUrl) {
      URL.revokeObjectURL(photoPreviewUrl);
    }
    setSelectedPhoto(null);
    setPhotoPreviewUrl(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    if (user?.profile_picture) {
      setRemoveExistingPhoto(true);
    }
  };

  const handleCancelProfile = () => {
    setNameInput(user?.name || '');
    setEmailInput(user?.email || '');
    setRoleInput(user?.role || USER_ROLES.STORE_MANAGER);
    setStoreIdInput(user?.store_id != null ? String(user.store_id) : '');
    if (photoPreviewUrl) {
      URL.revokeObjectURL(photoPreviewUrl);
    }
    setSelectedPhoto(null);
    setPhotoPreviewUrl(null);
    setRemoveExistingPhoto(false);
    setProfileError(null);
    setProfileSuccess(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSaveProfile = async (event) => {
    event.preventDefault();
    setProfileError(null);
    setProfileSuccess(null);

    const trimmedName = nameInput.trim();
    if (!trimmedName) {
      setProfileError('Display name is required.');
      return;
    }
    if (trimmedName.length > 255) {
      setProfileError('Display name cannot exceed 255 characters.');
      return;
    }

    const payload = {
      name: trimmedName,
      profilePicture: selectedPhoto,
      removeProfilePicture: removeExistingPhoto,
    };

    if (isAdmin) {
      const trimmedEmail = emailInput.trim().toLowerCase();
      if (!trimmedEmail || !EMAIL_REGEX.test(trimmedEmail)) {
        setProfileError('Please enter a valid email address.');
        return;
      }
      if (trimmedEmail !== (user?.email || '').trim().toLowerCase()) {
        payload.email = trimmedEmail;
      }
      if (roleInput !== user?.role) {
        payload.role = roleInput;
      }
      if (roleInput === USER_ROLES.STORE_MANAGER) {
        if (!storeIdInput) {
          setProfileError(
            'Please select an assigned store when switching role to Store Manager.'
          );
          return;
        }
        payload.storeId = Number(storeIdInput);
      }
    }

    setProfileSaving(true);
    try {
      const updatedUser = await updateProfile(payload);
      updateUser(updatedUser);

      if (photoPreviewUrl) {
        URL.revokeObjectURL(photoPreviewUrl);
      }
      setSelectedPhoto(null);
      setPhotoPreviewUrl(null);
      setRemoveExistingPhoto(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }

      setProfileSuccess('Profile updated successfully.');
    } catch (error) {
      setProfileError(
        extractApiError(error, 'Failed to update profile. Please try again.')
      );
    } finally {
      setProfileSaving(false);
    }
  };

  const handleCancelPassword = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPasswordError(null);
    setPasswordSuccess(null);
  };

  const handleChangePassword = async (event) => {
    event.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (!currentPassword || !newPassword || !confirmPassword) {
      setPasswordError('All password fields are required.');
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }
    if (currentPassword === newPassword) {
      setPasswordError(
        'New password must be different from your current password.'
      );
      return;
    }

    setPasswordSaving(true);
    try {
      const result = await changePassword({
        currentPassword,
        newPassword,
        confirmPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordSuccess(
        result?.detail || 'Password updated successfully.'
      );
    } catch (error) {
      setPasswordError(
        extractApiError(error, 'Unable to update password. Please verify your inputs.')
      );
    } finally {
      setPasswordSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Profile & Settings"
        description="Manage your account details, profile photo, security credentials, and workspace preferences."
        badge={
          <Badge variant={isAdmin ? 'primary' : 'neutral'}>{roleLabel}</Badge>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left Column: Profile Summary & Photo */}
        <Card className="lg:col-span-1">
          <div className="flex flex-col items-center text-center">
            <div className="relative">
              {displayedPhotoUrl ? (
                <img
                  src={displayedPhotoUrl}
                  alt={getUserDisplayName(user)}
                  className="h-28 w-28 rounded-2xl object-cover ring-2 ring-blue-500/20"
                />
              ) : (
                <div className="flex h-28 w-28 items-center justify-center rounded-2xl bg-blue-600 text-2xl font-bold text-white shadow-sm">
                  {initials}
                </div>
              )}

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Upload or replace profile picture"
                title="Upload or replace photo"
                className="absolute -bottom-2 -right-2 flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-sm transition-colors hover:bg-slate-50 hover:text-blue-600 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-300 dark:hover:text-blue-400"
              >
                <CameraIcon className="h-4 w-4" />
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={handlePhotoSelect}
              className="hidden"
              aria-label="Profile picture file input"
            />

            <h2 className="mt-4 text-lg font-semibold text-slate-900 dark:text-slate-50">
              {getUserDisplayName(user)}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">{user?.email}</p>

            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <Badge variant={isAdmin ? 'primary' : 'neutral'}>
                <ShieldCheckIcon className="h-3.5 w-3.5" />
                {roleLabel}
              </Badge>
              {!isAdmin && user?.store_name && (
                <Badge variant="neutral">{user.store_name}</Badge>
              )}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={profileSaving}
              >
                <CameraIcon className="h-3.5 w-3.5" />
                {displayedPhotoUrl ? 'Replace Photo' : 'Upload Photo'}
              </Button>

              {displayedPhotoUrl && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleRemovePhoto}
                  disabled={profileSaving}
                  className="text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:text-rose-400 dark:hover:bg-rose-900/20"
                >
                  <TrashIcon className="h-3.5 w-3.5" />
                  Remove
                </Button>
              )}
            </div>

            <p className="mt-3 text-xs text-slate-400 dark:text-slate-500">
              JPEG, PNG, WebP, or GIF up to 5 MB.
            </p>
          </div>
        </Card>

        {/* Right Column: Account Details & Security */}
        <div className="space-y-6 lg:col-span-2">
          {/* Profile Details Form */}
          <Card>
            <div className="mb-5 flex items-center gap-2.5 border-b border-slate-100 pb-4 dark:border-[#2e3446]">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
                <UserIcon className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                  Account Information
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isAdmin
                    ? 'Update your display name, email address, role, and profile photo.'
                    : 'Update your display name and profile photo. Email and role are managed by an Admin.'}
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4">
              {profileError && <Alert variant="error">{profileError}</Alert>}
              {profileSuccess && <Alert variant="success">{profileSuccess}</Alert>}

              <div>
                <label
                  htmlFor="profile-name"
                  className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  Display Name
                </label>
                <input
                  id="profile-name"
                  type="text"
                  value={nameInput}
                  onChange={(e) => {
                    setNameInput(e.target.value);
                    setProfileError(null);
                    setProfileSuccess(null);
                  }}
                  maxLength={255}
                  placeholder="Enter your display name"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 shadow-xs transition-colors focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="profile-email"
                    className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300"
                  >
                    Email Address
                    {!isAdmin && <LockIcon className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />}
                  </label>
                  <input
                    id="profile-email"
                    type="email"
                    value={isAdmin ? emailInput : user?.email || ''}
                    onChange={
                      isAdmin
                        ? (e) => {
                            setEmailInput(e.target.value);
                            setProfileError(null);
                            setProfileSuccess(null);
                          }
                        : undefined
                    }
                    readOnly={!isAdmin}
                    disabled={!isAdmin}
                    className={
                      isAdmin
                        ? 'w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 shadow-xs transition-colors focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100'
                        : 'w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-500 dark:border-[#2e3446] dark:bg-[#222634]/50 dark:text-slate-400'
                    }
                  />
                </div>

                <div>
                  <label
                    htmlFor="profile-role"
                    className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300"
                  >
                    Role
                    {!isAdmin && <LockIcon className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />}
                  </label>
                  {isAdmin ? (
                    <select
                      id="profile-role"
                      value={roleInput}
                      onChange={(e) => {
                        const nextRole = e.target.value;
                        setRoleInput(nextRole);
                        if (
                          nextRole === USER_ROLES.STORE_MANAGER &&
                          !storeIdInput &&
                          stores.length > 0
                        ) {
                          setStoreIdInput(String(stores[0].id));
                        }
                        setProfileError(null);
                        setProfileSuccess(null);
                      }}
                      className="w-full cursor-pointer rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 shadow-xs transition-colors focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
                    >
                      <option value={USER_ROLES.ADMIN}>Admin</option>
                      <option value={USER_ROLES.STORE_MANAGER}>
                        Store Manager
                      </option>
                    </select>
                  ) : (
                    <input
                      id="profile-role"
                      type="text"
                      value={roleLabel}
                      readOnly
                      disabled
                      className="w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-500 dark:border-[#2e3446] dark:bg-[#222634]/50 dark:text-slate-400"
                    />
                  )}
                </div>
              </div>

              {isAdmin && roleInput === USER_ROLES.STORE_MANAGER && (
                <div>
                  <label
                    htmlFor="profile-admin-store"
                    className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
                  >
                    Assigned Store (Required for Store Manager)
                  </label>
                  <select
                    id="profile-admin-store"
                    value={storeIdInput}
                    onChange={(e) => {
                      setStoreIdInput(e.target.value);
                      setProfileError(null);
                      setProfileSuccess(null);
                    }}
                    className="w-full cursor-pointer rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 shadow-xs transition-colors focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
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

              {!isAdmin && (
                <div>
                  <label
                    htmlFor="profile-store"
                    className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300"
                  >
                    Assigned Store
                    <LockIcon className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                  </label>
                  <input
                    id="profile-store"
                    type="text"
                    value={user?.store_name || 'No store assigned'}
                    readOnly
                    disabled
                    className="w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-500 dark:border-[#2e3446] dark:bg-[#222634]/50 dark:text-slate-400"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleCancelProfile}
                  disabled={profileSaving || !hasProfileChanges}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  loading={profileSaving}
                  disabled={profileSaving || !hasProfileChanges}
                >
                  {profileSaving ? 'Saving…' : 'Save Changes'}
                </Button>
              </div>
            </form>
          </Card>

          {/* Security / Password Change Card */}
          <div ref={securitySectionRef}>
            <Card>
              <div className="mb-5 flex items-center gap-2.5 border-b border-slate-100 pb-4 dark:border-[#2e3446]">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
                  <KeyIcon className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                    Change Password
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Use a strong password with at least 8 characters.
                  </p>
                </div>
              </div>

              <form onSubmit={handleChangePassword} className="space-y-4">
                {passwordError && <Alert variant="error">{passwordError}</Alert>}
                {passwordSuccess && (
                  <Alert variant="success">{passwordSuccess}</Alert>
                )}

                <div>
                  <label
                    htmlFor="current-password"
                    className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
                  >
                    Current Password
                  </label>
                  <div className="relative">
                    <input
                      id="current-password"
                      type={showCurrentPw ? 'text' : 'password'}
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      autoComplete="current-password"
                      placeholder="Enter current password"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 pr-10 text-sm text-slate-900 shadow-xs focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPw((prev) => !prev)}
                      aria-label={
                        showCurrentPw
                          ? 'Hide current password'
                          : 'Show current password'
                      }
                      className="absolute inset-y-0 right-0 flex cursor-pointer items-center px-3 text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300"
                    >
                      {showCurrentPw ? (
                        <EyeOffIcon className="h-4 w-4" />
                      ) : (
                        <EyeIcon className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="new-password"
                      className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
                    >
                      New Password
                    </label>
                    <div className="relative">
                      <input
                        id="new-password"
                        type={showNewPw ? 'text' : 'password'}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        autoComplete="new-password"
                        placeholder="Minimum 8 characters"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 pr-10 text-sm text-slate-900 shadow-xs focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPw((prev) => !prev)}
                        aria-label={
                          showNewPw ? 'Hide new password' : 'Show new password'
                        }
                        className="absolute inset-y-0 right-0 flex cursor-pointer items-center px-3 text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300"
                      >
                        {showNewPw ? (
                          <EyeOffIcon className="h-4 w-4" />
                        ) : (
                          <EyeIcon className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="confirm-password"
                      className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
                    >
                      Confirm New Password
                    </label>
                    <div className="relative">
                      <input
                        id="confirm-password"
                        type={showConfirmPw ? 'text' : 'password'}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        autoComplete="new-password"
                        placeholder="Re-enter new password"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 pr-10 text-sm text-slate-900 shadow-xs focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPw((prev) => !prev)}
                        aria-label={
                          showConfirmPw
                            ? 'Hide confirm password'
                            : 'Show confirm password'
                        }
                        className="absolute inset-y-0 right-0 flex cursor-pointer items-center px-3 text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300"
                      >
                        {showConfirmPw ? (
                          <EyeOffIcon className="h-4 w-4" />
                        ) : (
                          <EyeIcon className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={handleCancelPassword}
                    disabled={
                      passwordSaving ||
                      (!currentPassword && !newPassword && !confirmPassword)
                    }
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    loading={passwordSaving}
                    disabled={passwordSaving}
                  >
                    {passwordSaving ? 'Updating…' : 'Update Password'}
                  </Button>
                </div>
              </form>
            </Card>
          </div>

          {/* Application Controls / Preferences */}
          {typeof onToggleSidebar === 'function' && (
            <Card>
              <div className="mb-4 flex items-center gap-2.5 border-b border-slate-100 pb-4 dark:border-[#2e3446]">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
                  <SettingsIcon className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                    Application Controls
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Workspace layout preferences saved in your browser.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    Compact Sidebar Navigation
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Collapse the desktop sidebar to icon-only mode with hover tooltips.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={onToggleSidebar}
                >
                  {sidebarCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
                </Button>
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
