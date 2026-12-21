import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, ArrowRight, Eye, EyeOff, Lock, LogIn, Mail } from 'lucide-react';
import { loginSchema, type LoginInput } from '@atlas/shared';
import { useAuth } from '@/lib/auth';
import { ApiError } from '@/lib/api';
import { getTenantSlug, setTenantSlug } from '@/lib/tenant-slug';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/form/field';
import { BrandMark } from '@/components/layout/brand-mark';
import { AuthLayout } from './auth-layout';

type TenantChoice = { slug: string; name: string; companyName: string; logoUrl: string | null; primaryColor: string };

export default function LoginPage() {
  const { login, status } = useAuth();
  const location = useLocation();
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
      try {
        await login(v.email, v.password);
      } catch (first) {
        // link de uma empresa (?empresa=) fixado e a conta é de outra: tenta pelo e-mail, sem a empresa fixada
        if (pinned && first instanceof ApiError && first.status === 401) {
          setTenantSlug(null);
          await login(v.email, v.password);
        } else throw first;
      }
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


  const e = form.formState.errors;

  if (choices) {
    return (
      <AuthLayout>
        <button type="button" onClick={() => setChoices(null)} className="mb-6 inline-flex items-center gap-1 rounded text-sm text-muted-foreground hover:text-foreground focus-ring">
          <ArrowLeft className="h-4 w-4" /> Voltar
        </button>
        <h1 className="font-display text-3xl font-extrabold tracking-tight">Escolha a empresa</h1>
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
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Bem-vindo de volta!</h1>
        <p className="text-base text-muted-foreground">Entre com seu e-mail e senha para acessar sua empresa.</p>
      </div>
      <form className="mt-8 space-y-5" onSubmit={form.handleSubmit(onSubmit)} noValidate>
        {error && (
          <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </div>
        )}
        <Field label="E-mail" error={e.email?.message} prefix={<Mail className="ml-0.5 h-[18px] w-[18px]" aria-hidden />}>
          <Input type="email" autoComplete="email" autoFocus placeholder="voce@empresa.com.br" className="h-12 rounded-xl pl-11 text-[15px]" {...form.register('email')} />
        </Field>
        <div className="space-y-1.5">
          <div className="relative">
            <Field label="Senha" error={e.password?.message} prefix={<Lock className="ml-0.5 h-[18px] w-[18px]" aria-hidden />}>
              <Input type={show ? 'text' : 'password'} autoComplete="current-password" placeholder="Digite sua senha" className="h-12 rounded-xl pl-11 pr-11 text-[15px]" {...form.register('password')} />
            </Field>
            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              className="absolute right-3 top-[38px] rounded p-1 text-muted-foreground hover:text-foreground focus-ring"
              aria-label={show ? 'Ocultar senha' : 'Mostrar senha'}
            >
              {show ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
            </button>
          </div>
          <div className="text-right">
            <Link to="/esqueci-senha" className="text-sm font-medium text-primary hover:underline focus-ring rounded">
              Esqueceu sua senha?
            </Link>
          </div>
        </div>
        <Button type="submit" className="h-12 w-full rounded-xl text-base shadow-lg shadow-primary/25" size="lg" loading={form.formState.isSubmitting}>
          {!form.formState.isSubmitting && <LogIn aria-hidden />} Entrar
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

    </AuthLayout>
  );
}
