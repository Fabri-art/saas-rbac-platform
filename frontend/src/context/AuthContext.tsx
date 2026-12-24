import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  fetchMe,
  loginAccount,
  logoutAccount,
  registerAccount,
  switchOrganization,
} from '../api/auth';
import { ApiError } from '../api/client';
import type { LoginPayload, MeResponse, RegisterPayload } from '../types/api';
import { AuthContext, type AuthContextValue } from './useAuth';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<MeResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSwitchingOrg, setIsSwitchingOrg] = useState(false);

  const refreshSession = useCallback(async () => {
    try {
      const me = await fetchMe();
      setSession(me);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setSession(null);
        return;
      }
      setSession(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    fetchMe(controller.signal)
      .then((me) => {
        if (active) setSession(me);
      })
      .catch(() => {
        if (active) setSession(null);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  const login = useCallback(async (payload: LoginPayload) => {
    await loginAccount(payload);
    const me = await fetchMe();
    setSession(me);
  }, []);

  const register = useCallback(async (payload: RegisterPayload) => {
    await registerAccount(payload);
    const me = await fetchMe();
    setSession(me);
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutAccount();
    } finally {
      setSession(null);
    }
  }, []);

  const switchOrg = useCallback(async (orgId: string) => {
    setIsSwitchingOrg(true);
    try {
      await switchOrganization(orgId);
      const me = await fetchMe();
      setSession(me);
    } finally {
      setIsSwitchingOrg(false);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      isLoading,
      isSwitchingOrg,
      login,
      register,
      logout,
      switchOrg,
      refreshSession,
    }),
    [session, isLoading, isSwitchingOrg, login, register, logout, switchOrg, refreshSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
