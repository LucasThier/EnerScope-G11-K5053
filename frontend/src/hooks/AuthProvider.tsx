import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { authApi } from '../api/auth';
import { organizationsApi } from '../api/organizations';
import { session } from '../api/session';
import { registerAuthHandlers } from '../api/authEvents';
import type {
  LoginRequest,
  RegisterRequest,
  RegisterOrganizationUserRequest,
  UserSummary,
  OrganizationMemberSummary,
} from '../types/auth';
import { AuthContext, type AuthContextValue } from './useAuth';

/**
 * Holds the authentication state for the app and exposes the login / register /
 * logout / refresh actions through {@link useAuth}. On mount it rehydrates the
 * session from the stored refresh token so a page reload keeps the user signed
 * in (and silently logs them out if the token is no longer valid).
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserSummary | null>(() => session.getUser());
  const [isLoading, setIsLoading] = useState(true);
  const [sessionExpired, setSessionExpired] = useState(false);

  const refresh = useCallback(async (): Promise<UserSummary | null> => {
    const refreshToken = session.getRefreshToken();
    if (!refreshToken) {
      setUser(null);
      return null;
    }
    try {
      const res = await authApi.refresh({ refreshToken });
      const data = res.data.data;
      if (data) {
        session.save(data);
        setUser(data.user);
        return data.user;
      }
      session.clear();
      setUser(null);
      return null;
    } catch {
      session.clear();
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    registerAuthHandlers({
      refreshUser: refresh,
      sessionLost: () => {
        setSessionExpired(true);
        setUser(null);
      },
    });
    return () => registerAuthHandlers(null);
  }, [refresh]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (session.getRefreshToken()) {
        await refresh();
      }
      if (active) {
        setIsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [refresh]);

  const login = useCallback(async (data: LoginRequest): Promise<UserSummary> => {
    const res = await authApi.login(data);
    const body = res.data.data;
    if (!body) {
      throw new Error(res.data.message || 'No se pudo iniciar sesión');
    }
    session.save(body);
    setSessionExpired(false);
    setUser(body.user);
    return body.user;
  }, []);

  const register = useCallback(async (data: RegisterRequest): Promise<UserSummary> => {
    const res = await authApi.register(data);
    const created = res.data.data;
    if (!created) {
      throw new Error(res.data.message || 'No se pudo registrar el usuario');
    }
    return created;
  }, []);

  const registerInOrganization = useCallback(
    async (
      organizationId: string,
      data: RegisterOrganizationUserRequest,
    ): Promise<OrganizationMemberSummary> => {
      const res = await organizationsApi.registerUser(organizationId, data);
      const created = res.data.data;
      if (!created) {
        throw new Error(res.data.message || 'No se pudo registrar el usuario');
      }
      return created;
    },
    [],
  );

  const updateUser = useCallback((updated: UserSummary): void => {
    session.saveUser(updated);
    setUser(updated);
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    try {
      await authApi.logout();
    } finally {
      // `authApi.logout` drops the tokens even when the request fails, so the screen follows. Closing the session
      // on purpose is not an expiry, even if the request found the token expired.
      setSessionExpired(false);
      setUser(null);
    }
  }, []);

  const value: AuthContextValue = {
    user,
    isAuthenticated: user !== null,
    isLoading,
    sessionExpired,
    login,
    register,
    registerInOrganization,
    logout,
    refresh,
    updateUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
