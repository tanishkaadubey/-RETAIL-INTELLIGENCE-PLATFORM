export const USER_ROLES = {
  ADMIN: 'Admin',
  STORE_MANAGER: 'StoreManager',
};

/**
 * Return true if the backend user object represents an Admin.
 */
export function isAdminUser(user) {
  return user?.role === USER_ROLES.ADMIN;
}

/**
 * Format backend role identifier into a clean UI label.
 */
export function formatRoleLabel(role) {
  if (role === USER_ROLES.ADMIN) return 'Admin';
  if (role === USER_ROLES.STORE_MANAGER) return 'Store Manager';
  return role || 'User';
}

/**
 * Return the best human-readable name for the authenticated user.
 */
export function getUserDisplayName(user) {
  if (!user) return 'Guest';
  return user.name?.trim() || user.username?.trim() || user.email || 'User';
}

/**
 * Compute up to 2 uppercase initials for user avatars.
 */
export function getUserInitials(user) {
  const displayName = getUserDisplayName(user);
  const parts = displayName.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return displayName.slice(0, 2).toUpperCase();
}
