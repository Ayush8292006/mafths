import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { api, setAccessToken, setOnUnauthorized, refreshAccessToken } from '../lib/api';

export const ROLES = {
  SUPER_ADMIN: 'super_admin',
  ADMIN: 'admin',
  PARTNERSHIP_MANAGER: 'partnership_manager',
  USER: 'user',
};

export const ROLE_LABELS = {
  [ROLES.SUPER_ADMIN]: 'Super Admin',
  [ROLES.ADMIN]: 'Admin',
  [ROLES.PARTNERSHIP_MANAGER]: 'Vendor Partner',
  [ROLES.USER]: 'Customer',
};

export const ROLE_HOME = {
  [ROLES.SUPER_ADMIN]: '/super-admin',
  [ROLES.ADMIN]: '/admin',
  [ROLES.PARTNERSHIP_MANAGER]: '/partner',
  [ROLES.USER]: '/profile',
};

export function mapApiRole(apiRole) {
  switch (apiRole) {
    case 'SUPER_ADMIN':
      return ROLES.SUPER_ADMIN;
    case 'ADMIN':
      return ROLES.ADMIN;
    case 'VENDOR':
      return ROLES.PARTNERSHIP_MANAGER;
    case 'CUSTOMER':
    default:
      return ROLES.USER;
  }
}

const initials = (name = '') =>
  name
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || 'U';

export const useAuthStore = create(
  persist(
    (set, get) => {
      setOnUnauthorized(() => {
        set({ isAuthenticated: false, currentRole: ROLES.USER, staff: null, user: null });
      });

      const applySession = (data) => {
        if (data.accessToken) setAccessToken(data.accessToken);
        const u = data.user;
        const role = mapApiRole(u.role);
        set({
          isAuthenticated: true,
          currentRole: role,
          user: {
            id: u.id,
            name: u.name,
            email: u.email,
            phone: u.phone || '',
            role: u.role,
            createdAt: u.createdAt || null,
          },
          staff:
            role === ROLES.USER
              ? null
              : {
                  id: u.id,
                  name: u.name,
                  email: u.email,
                  title: ROLE_LABELS[role],
                  initials: initials(u.name),
                },
        });
        return role;
      };

      return {
        isAuthenticated: false,
        currentRole: ROLES.USER,
        staff: null,
        user: null,

        login: async (email, password) => {
          try {
            const data = await api.post('/auth/login', { email: email.trim(), password });
            const role = applySession(data);
            return { ok: true, role, mustChangePassword: Boolean(data.user?.mustChangePassword) };
          } catch (err) {
            return { ok: false, error: err.message || 'Invalid email or password.' };
          }
        },

        changePassword: async (newPassword) => {
          try {
            const data = await api.post('/auth/change-password', { newPassword });
            const role = applySession(data);
            return { ok: true, role };
          } catch (err) {
            return { ok: false, error: err.message || 'Failed to update password.' };
          }
        },

        register: async ({ name, email, phone, password }) => {
          try {
            const data = await api.post('/auth/register', {
              name: name.trim(),
              email: email.trim(),
              phone: phone?.trim() || undefined,
              password,
            });
            const role = applySession(data);
            return { ok: true, role };
          } catch (err) {
            return { ok: false, error: err.message || 'Registration failed.' };
          }
        },

        refreshSession: async () => {
          try {
            const data = await refreshAccessToken();
            applySession(data);
            return true;
          } catch {
            setAccessToken(null);
            set({ isAuthenticated: false, currentRole: ROLES.USER, staff: null, user: null });
            return false;
          }
        },

        logout: async () => {
          try {
            await api.post('/auth/logout', {});
          } catch {
            // ignore network errors on logout
          } finally {
            setAccessToken(null);
            set({ isAuthenticated: false, currentRole: ROLES.USER, staff: null, user: null });
          }
        },
      };
    },
    {
      name: 'mafth-auth-v4',
      partialize: (state) => ({
        isAuthenticated: state.isAuthenticated,
        currentRole: state.currentRole,
        staff: state.staff,
        user: state.user,
      }),
    }
  )
);
