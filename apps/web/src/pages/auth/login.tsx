import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff } from 'lucide-react';
import { loginSchema, type LoginInput } from '@atlas/shared';
import { useAuth } from '@/lib/auth';
import { ApiError } from '@/lib/api';
import { setTenantSlug } from '@/lib/tenant-slug';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/form/field';
import { AuthLayout } from './auth-layout';

export default function LoginPage() {
  const { login, status } = useAuth();
  const location = useLocation();
  const [error, setError] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const form = useForm<LoginInput>({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } });

  if (status === 'authenticated') {
    const from = (location.state as { from?: string } | null)?.from ?? '/';
    return <Navigate to={from} replace />;
  }

  const onSubmit = async (v: LoginInput) => {
    setError(null);
    try {
      await login(v.email, v.password);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível entrar. Tente novamente.');
    }
  };

  const switchTenant = (slug: string) => {
    setTenantSlug(slug);
    window.location.reload();
  };

  const e = form.formState.errors;
  return (
    <AuthLayout>
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Entrar</h1>
        <p className="text-sm text-muted-foreground">Acesse com seu e-mail e senha.</p>
      </div>
      <form className="mt-8 space-y-4" onSubmit={form.handleSubmit(onSubmit)} noValidate>
        {error && (
          <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </div>
        )}
        <Field label="E-mail" error={e.email?.message}>
          <Input type="email" autoComplete="email" autoFocus placeholder="voce@empresa.com.br" {...form.register('email')} />
        </Field>
        <div className="space-y-1.5">
          <div className="relative">
            <Field label="Senha" error={e.password?.message}>
              <Input type={show ? 'text' : 'password'} autoComplete="current-password" className="pr-10" {...form.register('password')} />
            </Field>
            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              className="absolute right-2 top-[30px] rounded p-1 text-muted-foreground hover:text-foreground focus-ring"
              aria-label={show ? 'Ocultar senha' : 'Mostrar senha'}
            >
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <div className="text-right">
            <Link to="/esqueci-senha" className="text-xs font-medium text-primary hover:underline focus-ring rounded">
              Esqueci minha senha
            </Link>
          </div>
        </div>
        <Button type="submit" className="w-full" size="lg" loading={form.formState.isSubmitting}>
          Entrar
        </Button>
      </form>

      {import.meta.env.DEV && (
        <div className="mt-8 rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
          <p className="font-medium text-foreground">Demonstração (somente em desenvolvimento)</p>
          <p className="mt-1">
            admin@serraria.com / admin123 —{' '}
            <button type="button" className="font-medium text-primary hover:underline" onClick={() => form.reset({ email: 'admin@serraria.com', password: 'admin123' })}>
              preencher
            </button>
          </p>
          <p className="mt-1">
            Empresa:{' '}
            <button type="button" className="font-medium text-primary hover:underline" onClick={() => switchTenant('serraria-pro')}>
              Serraria Pro
            </button>{' '}
            ·{' '}
            <button type="button" className="font-medium text-primary hover:underline" onClick={() => switchTenant('verde-vale')}>
              Verde Vale
            </button>
          </p>
        </div>
      )}
    </AuthLayout>
  );
}
