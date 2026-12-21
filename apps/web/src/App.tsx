import { lazy, Suspense, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { Loader2, ShieldAlert } from 'lucide-react';
import type { Resource } from '@atlas/shared';
import { AuthProvider, useAuth } from './lib/auth';
import { ThemeModeProvider, useThemeMode } from './lib/theme-mode';
import { BrandingSync } from './lib/branding';
import { ApiError } from './lib/api';
import { AppShell } from './components/layout/app-shell';
import { ConfirmProvider } from './components/ui/confirm';
import { TooltipProvider } from './components/ui/misc';
import { EmptyState } from './components/data/empty-state';
import LoginPage from './pages/auth/login';
import SignupPage from './pages/auth/signup';
import { ForgotPasswordPage, ResetPasswordPage } from './pages/auth/forgot';
import { ROUTES } from './routes';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: false,
      retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 2,
    },
  },
});

function FullScreenLoader() {
  return (
    <div className="flex min-h-dvh items-center justify-center" role="status" aria-label="Carregando">
      <Loader2 className="h-6 w-6 animate-spin text-primary" />
    </div>
  );
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <FullScreenLoader />;
  if (status === 'anonymous') return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return <>{children}</>;
}

function Guard({ resource, children }: { resource?: Resource; children: ReactNode }) {
  const { can } = useAuth();
  if (resource && !can(resource)) {
    return (
      <EmptyState
        icon={ShieldAlert}
        title="Acesso não permitido"
        description="Seu perfil não tem acesso a este módulo, ou ele está desativado para a sua empresa. Fale com o administrador."
      />
    );
  }
  return <>{children}</>;
}

function ThemedToaster() {
  const { mode } = useThemeMode();
  return <Toaster richColors closeButton position="top-right" theme={mode} toastOptions={{ duration: 4000 }} />;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeModeProvider>
        <AuthProvider>
          <TooltipProvider>
            <ConfirmProvider>
              <BrandingSync />
              <BrowserRouter>
                <Suspense fallback={<FullScreenLoader />}>
                  <Routes>
                    <Route path="/login" element={<LoginPage />} />
                    <Route path="/cadastro" element={<SignupPage />} />
                    <Route path="/esqueci-senha" element={<ForgotPasswordPage />} />
                    <Route path="/redefinir-senha" element={<ResetPasswordPage />} />
                    {ROUTES.filter((r) => r.bare).map((r) => (
                      <Route key={r.path} path={r.path} element={<RequireAuth><Guard resource={r.resource}><r.Component /></Guard></RequireAuth>} />
                    ))}
                    <Route element={<RequireAuth><AppShell /></RequireAuth>}>
                      {ROUTES.filter((r) => !r.bare).map((r) => (
                        <Route
                          key={r.path}
                          path={r.path}
                          element={
                            <Guard resource={r.resource}>
                              <Suspense fallback={<div className="flex justify-center py-20"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>}>
                                <r.Component />
                              </Suspense>
                            </Guard>
                          }
                        />
                      ))}
                      <Route path="*" element={<EmptyState title="Página não encontrada" description="O endereço acessado não existe." />} />
                    </Route>
                  </Routes>
                </Suspense>
              </BrowserRouter>
              <ThemedToaster />
            </ConfirmProvider>
          </TooltipProvider>
        </AuthProvider>
      </ThemeModeProvider>
    </QueryClientProvider>
  );
}

export { lazy };
