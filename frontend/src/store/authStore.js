import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { fetchCurrentUser, loginUser } from '../api/authService';
import { extractApiError, registerAuthHandlers } from '../api/client';
import { fetchStores } from '../api/storeService';
import { isAdminUser } from '../utils/roleUtils';

const AUTH_STORAGE_KEY = 'retail-intelligence-auth';

function resolveSelectedStoreId(user, stores, currentSelectedId) {
  if (!user) return null;

  if (!isAdminUser(user)) {
    if (user.store_id != null) {
      return user.store_id;
    }
    return stores.length > 0 ? stores[0].id : null;
  }

  if (currentSelectedId == null) return null;

  const numericId = Number(currentSelectedId);
  const exists = stores.some((store) => store.id === numericId);
  return exists ? numericId : null;
}

export const useAuthStore = create(
  persist(
    (set, get) => ({
      user: null,
      accessToken: null,
      refreshToken: null,
      isAuthenticated: false,

      stores: [],
      selectedStoreId: null,

      isHydrating: false,
      hydrateError: null,
      storesLoading: false,
      storesError: null,

      login: async (credentials) => {
        const data = await loginUser(credentials);
        const { access, refresh, user } = data;

        const initialStoreId = isAdminUser(user)
          ? null
          : (user?.store_id ?? null);

        set({
          accessToken: access,
          refreshToken: refresh,
          user,
          isAuthenticated: Boolean(access && user),
          selectedStoreId: initialStoreId,
          stores: [],
          hydrateError: null,
          storesError: null,
        });

        return data;
      },

      logout: () => {
        set({
          user: null,
          accessToken: null,
          refreshToken: null,
          isAuthenticated: false,
          stores: [],
          selectedStoreId: null,
          isHydrating: false,
          hydrateError: null,
          storesLoading: false,
          storesError: null,
        });
      },

      setTokens: (accessToken, refreshToken) => {
        set((state) => ({
          accessToken,
          refreshToken: refreshToken || state.refreshToken,
          isAuthenticated: Boolean(accessToken && state.user),
        }));
      },

      updateUser: (updatedUser) => {
        if (!updatedUser) return;
        set((state) => ({
          user: state.user ? { ...state.user, ...updatedUser } : updatedUser,
        }));
      },

      setSelectedStoreId: (storeId) => {
        const { user, stores } = get();
        if (!isAdminUser(user)) {
          return;
        }
        if (storeId === null || storeId === '' || storeId === 'all') {
          set({ selectedStoreId: null });
          return;
        }
        const numericId = Number(storeId);
        if (stores.some((store) => store.id === numericId)) {
          set({ selectedStoreId: numericId });
        }
      },

      hydrateWorkspace: async () => {
        const { accessToken } = get();
        if (!accessToken) {
          set({ isHydrating: false, isAuthenticated: false });
          return;
        }

        set({
          isHydrating: true,
          hydrateError: null,
          storesLoading: true,
          storesError: null,
        });

        try {
          const [freshUser, accessibleStores] = await Promise.all([
            fetchCurrentUser(),
            fetchStores(),
          ]);

          // If the user logged out or token failed while awaiting, abort state update.
          if (!get().accessToken) return;

          const storeList = Array.isArray(accessibleStores)
            ? accessibleStores
            : [];
          const resolvedStoreId = resolveSelectedStoreId(
            freshUser,
            storeList,
            get().selectedStoreId
          );

          set({
            user: freshUser,
            isAuthenticated: true,
            stores: storeList,
            selectedStoreId: resolvedStoreId,
            isHydrating: false,
            hydrateError: null,
            storesLoading: false,
            storesError: null,
          });
        } catch (error) {
          // 401 after refresh attempt triggers onAuthFailure -> logout.
          if (!get().accessToken) return;

          const message = extractApiError(
            error,
            'Failed to load your profile and store access.'
          );
          set({
            isHydrating: false,
            hydrateError: message,
            storesLoading: false,
            storesError: message,
          });
        }
      },

      refreshStores: async () => {
        if (!get().accessToken) return;
        set({ storesLoading: true, storesError: null });

        try {
          const accessibleStores = await fetchStores();
          const storeList = Array.isArray(accessibleStores)
            ? accessibleStores
            : [];
          const resolvedStoreId = resolveSelectedStoreId(
            get().user,
            storeList,
            get().selectedStoreId
          );

          set({
            stores: storeList,
            selectedStoreId: resolvedStoreId,
            storesLoading: false,
            storesError: null,
          });
        } catch (error) {
          if (!get().accessToken) return;
          set({
            storesLoading: false,
            storesError: extractApiError(error, 'Failed to load stores.'),
          });
        }
      },
    }),
    {
      name: AUTH_STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        user: state.user,
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
        selectedStoreId: state.selectedStoreId,
      }),
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        state.isAuthenticated = Boolean(state.accessToken && state.user);
      },
    }
  )
);

registerAuthHandlers({
  getAccessToken: () => useAuthStore.getState().accessToken,
  getRefreshToken: () => useAuthStore.getState().refreshToken,
  onTokenRefreshed: (access, refresh) => {
    useAuthStore.getState().setTokens(access, refresh);
  },
  onAuthFailure: () => {
    useAuthStore.getState().logout();
  },
});
