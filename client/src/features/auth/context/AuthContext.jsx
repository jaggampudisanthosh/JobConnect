import { useCallback, useEffect, useState } from 'react';
import {
  authApi,
  clearInMemoryCsrfToken,
  registerUnauthorizedHandler,
} from '../../../services/apiClient.js';
import { AuthContext } from './authContext.js';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadCurrentUser = useCallback(async () => {
    try {
      const data = await authApi.getMe();
      setUser(data?.user || null);
      return data?.user || null;
    } catch {
      setUser(null);
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    registerUnauthorizedHandler(() => setUser(null));

    authApi
      .getMe()
      .then((data) => {
        if (active) setUser(data?.user || null);
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
      registerUnauthorizedHandler(null);
    };
  }, []);

  const login = useCallback(async (credentials) => {
    const data = await authApi.login(credentials);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      clearInMemoryCsrfToken();
      setUser(null);
    }
  }, []);

  const registerCandidate = useCallback((payload) => authApi.registerCandidate(payload), []);
  const registerRecruiter = useCallback((payload) => authApi.registerRecruiter(payload), []);

  const value = {
    user,
    isAuthenticated: Boolean(user),
    isLoading,
    login,
    logout,
    registerCandidate,
    registerRecruiter,
    refreshUser: loadCurrentUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
