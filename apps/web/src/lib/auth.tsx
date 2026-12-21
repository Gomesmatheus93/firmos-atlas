import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { can as canBase, type Access, type ModuleKey, type Resource } from '@atlas/shared';
import { useQueryClient } from '@tanstack/react-query';
import { api, post, refreshSession, setAccessToken, setSessionHandlers } from './api';
import type { SignupInput } from '@atlas/shared';
import { getTenantSlug } from './tenant-slug';
import type { SessionUser, TenantConfig } from './types';

interface AuthState {
  status: 'loading' | 'authenticated' | 'anonymous';
  user: SessionUser | null;
  tenant: TenantConfig | null;
  /** tenantSlug: empresa escolhida quando o e-mail tem acesso a mais de uma (erro 409 ESCOLHER_EMPRESA). */
  login: (email: string, password: string, tenantSlug?: string) => Promise<void>;
  signup: (data: SignupInput) => Promise<void>;
  logout: () => Promise<void>;
  setTenant: (t: TenantConfig) => void;
  can: (resource: Resource, access?: Access) => boolean;
  moduleOn: (m: ModuleKey) => boolean;
  /** recarrega o usuário da sessão (ex.: após o admin alterar o próprio cadastro) */
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

type SessionPayload = { accessToken: string; user: SessionUser; tenant: TenantConfig };

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<AuthState['status']>('loading');
  const [user, setUser] = useState<SessionUser | null>(null);
  const [tenant, setTenantState] = useState<TenantConfig | null>(null);

  const applySession = useCallback((d: SessionPayload) => {
    setAccessToken(d.accessToken);
    setUser(d.user);
    setTenantState(d.tenant);
    setStatus('authenticated');
  }, []);

  useEffect(() => {
    setSessionHandlers({
      expired: () => {
        setAccessToken(null);
        setUser(null);
        setStatus('anonymous');
      },
      refreshed: (d) => applySession(d as SessionPayload),
    });
    refreshSession().then((ok) => {
      if (!ok) setStatus('anonymous');
    });
  }, [applySession]);

  const login = useCallback(
    async (email: string, password: string, tenantSlug?: string) => {
      // sem empresa escolhida: usa a fixada pelo link white label (?empresa=), se houver; senão a API descobre pelo e-mail
      const d = await api<SessionPayload>('/auth/login', {
        method: 'POST',
        body: { email, password, tenantSlug: tenantSlug ?? getTenantSlug() ?? undefined },
      });
      qc.clear();
      applySession(d);
    },
    [applySession, qc],
  );

  const signup = useCallback(
    async (data: SignupInput) => {
      const d = await api<SessionPayload>('/auth/signup', { method: 'POST', body: data });
      qc.clear();
      applySession(d);
    },
    [applySession, qc],
  );

  const logout = useCallback(async () => {
    try {
      await post('/auth/logout');
    } finally {
      setAccessToken(null);
      setUser(null);
      setStatus('anonymous');
      qc.clear();
    }
  }, [qc]);

  const value = useMemo<AuthState>(
    () => ({
      status,
      user,
      tenant,
      login,
      signup,
      logout,
      setTenant: setTenantState,
      can: (r, a = 'read') => {
        if (!canBase(user?.role, r, a)) return false;
        if (tenant && r in tenant.modules) return tenant.modules[r as ModuleKey];
        return true;
      },
      moduleOn: (m) => !!tenant?.modules[m],
      refreshUser: async () => {
        const d = await api<{ user: SessionUser }>('/auth/me');
        setUser(d.user);
      },
    }),
    [status, user, tenant, login, signup, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth fora do AuthProvider');
  return ctx;
}

/** Atalho: tenant garantido (somente em telas autenticadas). */
export function useTenant(): TenantConfig {
  const { tenant } = useAuth();
  if (!tenant) throw new Error('Tenant não carregado');
  return tenant;
}
