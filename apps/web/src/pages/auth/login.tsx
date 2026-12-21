import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, ArrowRight, Eye, EyeOff } from 'lucide-react';
import { loginSchema, type LoginInput } from '@atlas/shared';
import { useAuth } from '@/lib/auth';
import { ApiError } from '@/lib/api';
import { getTenantSlug, setTenantSlug } from '@/lib/tenant-slug';
import { usePublicBranding } from '@/lib/branding';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/form/field';
import { BrandMark } from '@/components/layout/brand-mark';
import { AuthLayout } from './auth-layout';

type TenantChoice = { slug: string; name: string; companyName: string; logoUrl: string | null; primaryColor: string };

export default function LoginPage() {
  const { login, status } = useAuth();
  const location = useLocation();
  const { data: branding } = usePublicBranding();
  const [error, setError] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const [choices, setChoices] = useState<TenantChoice[] | null>(null);
  const [choosing, setChoosing] = useState<string | null>(null);
  const form = useForm<LoginInput>({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } });
  const pinned = getTenantSlug();

  if (status === 'authenticated') {
    const from = (location.state as { from?: string } | null)?.from ?? '/';
    return <Navigate to={from} replace />;
  }

  const onSubmit = async (v: LoginInput) => {
    setError(null);
    try {
      await login(v.email, v.password);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'ESCOLHER_EMPRESA') {
        setChoices((e.details?.tenants as TenantChoice[]) ?? []);
        return;
      }
      setError(e instanceof ApiError ? e.message : 'Não foi possível entrar. Tente novamente.');
    }
  };

  const choose = async (slug: string) => {
    setChoosing(slug);
    setError(null);
    try {
      const v = form.getValues();
      await login(v.email, v.password, slug);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível entrar. Tente novamente.');
    } finally {
      setChoosing(null);
    }
  };

  const unpin = () => {
    setTenantSlug(null);
    window.location.reload();
  };

  const e = form.formState.errors;

  if (choices) {
    return (
      <AuthLayout>
        <button type="button" onClick={() => setChoices(null)} className="mb-6 inline-flex items-center gap-1 rounded text-sm text-muted-foreground hover:text-foreground focus-ring">
          <ArrowLeft className="h-4 w-4" /> Voltar
        </button>
        <h1 className="text-2xl font-semibold tracking-tight">Escolha a empresa</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">Seu e-mail tem acesso a mais de uma empresa. Qual deseja abrir?</p>
        {error && (
          <div role="alert" className="mt-6 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </div>
        )}
        <ul className="mt-6 space-y-2">
          {choices.map((c) => (
            <li key={c.slug}>
              <button
                type="button"
                disabled={!!choosing}
                onClick={() => choose(c.slug)}
                className="group flex w-full items-center gap-3 rounded-xl border bg-card p-3 text-left shadow-soft transition-all hover:border-primary/40 hover:shadow-card focus-ring disabled:opacity-60"
              >
                {c.logoUrl ? (
                  <BrandMark logoUrl={c.logoUrl} name={c.name} />
                ) : (
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white" style={{ background: c.primaryColor }} aria-hidden>
                    {c.name.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{c.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{c.companyName}</span>
                </span>
                <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Bem-vindo de volta</h1>
        <p className="text-sm text-muted-foreground">Entre com seu e-mail e senha para acessar sua empresa.</p>
      </div>
      {pinned && branding?.slug && (
        <p className="mt-4 rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
          Acessando <strong className="font-medium text-foreground">{branding.companyName}</strong>.{' '}
          <button type="button" onClick={unpin} className="font-medium text-primary hover:underline focus-ring rounded">
            Entrar em outra empresa
          </button>
        </p>
      )}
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

      {!pinned && (
        <p className="mt-8 text-center text-sm text-muted-foreground">
          Ainda não tem conta?{' '}
          <Link to="/cadastro" className="font-medium text-primary hover:underline focus-ring rounded">
            Criar minha empresa
          </Link>
        </p>
      )}

      {import.meta.env.DEV && (
        <div className="mt-8 rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
          <p className="font-medium text-foreground">Demonstração (somente em desenvolvimento)</p>
          <p className="mt-1">
            admin@serraria.com / admin123 —{' '}
            <button type="button" className="font-medium text-primary hover:underline" onClick={() => form.reset({ email: 'admin@serraria.com', password: 'admin123' })}>
              preencher
            </button>{' '}
            (tem acesso às duas empresas de exemplo: o sistema pergunta qual abrir)
          </p>
        </div>
      )}
    </AuthLayout>
  );
}
