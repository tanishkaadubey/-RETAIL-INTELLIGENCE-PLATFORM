import { apiClient } from './client';

/**
 * Authenticate with email and password against POST /api/auth/login/.
 * Returns { access, refresh, user }.
 */
export async function loginUser({ email, password }) {
  const response = await apiClient.post('/api/auth/login/', {
    email: email.trim(),
    password,
  });
  return response.data;
}

/**
 * Fetch the authenticated user's profile from GET /api/auth/me/.
 */
export async function fetchCurrentUser() {
  const response = await apiClient.get('/api/auth/me/');
  return response.data;
}

/**
 * Update the authenticated user's own profile via PATCH /api/auth/me/.
 * Store Managers can update name and profile_picture.
 * Admins can also update email, role, and store_id.
 */
export async function updateProfile({
  name,
  email,
  role,
  storeId,
  profilePicture,
  removeProfilePicture = false,
}) {
  if (profilePicture instanceof File) {
    const formData = new FormData();
    if (name !== undefined) {
      formData.append('name', name.trim());
    }
    if (email !== undefined) {
      formData.append('email', email.trim());
    }
    if (role !== undefined) {
      formData.append('role', role);
    }
    if (storeId !== undefined) {
      formData.append('store_id', storeId === null ? '' : String(storeId));
    }
    formData.append('profile_picture', profilePicture);

    const response = await apiClient.patch('/api/auth/me/', formData, {
      headers: { 'Content-Type': undefined },
    });
    return response.data;
  }

  const payload = {};
  if (name !== undefined) {
    payload.name = name.trim();
  }
  if (email !== undefined) {
    payload.email = email.trim();
  }
  if (role !== undefined) {
    payload.role = role;
  }
  if (storeId !== undefined) {
    payload.store_id = storeId;
  }
  if (removeProfilePicture) {
    payload.remove_profile_picture = true;
  }

  const response = await apiClient.patch('/api/auth/me/', payload);
  return response.data;
}

/**
 * Change the authenticated user's password via POST /api/auth/change-password/.
 */
export async function changePassword({
  currentPassword,
  newPassword,
  confirmPassword,
}) {
  const response = await apiClient.post('/api/auth/change-password/', {
    current_password: currentPassword,
    new_password: newPassword,
    confirm_password: confirmPassword,
  });
  return response.data;
}
