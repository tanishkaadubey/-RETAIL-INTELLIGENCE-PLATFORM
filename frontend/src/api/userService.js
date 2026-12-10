import { apiClient } from './client';

/**
 * Fetch paginated, searchable, filterable users list (Admin only).
 */
export async function listUsers({
  search = '',
  role = '',
  storeId = '',
  isActive = '',
  page = 1,
  pageSize = 10,
  signal,
} = {}) {
  const params = { page, page_size: pageSize };
  if (search.trim()) params.search = search.trim();
  if (role) params.role = role;
  if (storeId !== '' && storeId !== null && storeId !== undefined) {
    params.store_id = storeId;
  }
  if (isActive !== '' && isActive !== null && isActive !== undefined) {
    params.is_active = isActive;
  }

  const response = await apiClient.get('/api/auth/users/', {
    params,
    signal,
  });
  return response.data;
}

/**
 * Create a new user account (Admin only).
 */
export async function createUser({
  name,
  email,
  role,
  storeId,
  isActive = true,
  password,
}) {
  const response = await apiClient.post('/api/auth/users/', {
    name: name.trim(),
    email: email.trim(),
    role,
    store_id: role === 'StoreManager' ? Number(storeId) : null,
    is_active: Boolean(isActive),
    password,
  });
  return response.data;
}

/**
 * Update an existing user account (Admin only).
 */
export async function updateUserAccount(
  userId,
  { name, email, role, storeId, isActive }
) {
  const payload = {};
  if (name !== undefined) payload.name = name.trim();
  if (email !== undefined) payload.email = email.trim();
  if (role !== undefined) payload.role = role;
  if (storeId !== undefined) {
    payload.store_id =
      role === 'Admin' ? null : storeId !== null && storeId !== '' ? Number(storeId) : null;
  }
  if (isActive !== undefined) payload.is_active = Boolean(isActive);

  const response = await apiClient.patch(`/api/auth/users/${userId}/`, payload);
  return response.data;
}

/**
 * Reset/set a user's password (Admin only).
 */
export async function resetUserPassword(
  userId,
  { newPassword, confirmPassword }
) {
  const response = await apiClient.post(
    `/api/auth/users/${userId}/reset-password/`,
    {
      new_password: newPassword,
      confirm_password: confirmPassword,
    }
  );
  return response.data;
}
