import { createContext, useContext } from 'react';
import type { LoginPayload, MeResponse, RegisterPayload } from '../types/api';

export interface AuthContextValue {
  session: MeResponse | null;
  isLoading: boolean;
  isSwitchingOrg: boolean;
  login: (payload: LoginPayload) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  logout: () => Promise<void>;
  switchOrg: (orgId: string) => Promise<void>;
  refreshSession: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
