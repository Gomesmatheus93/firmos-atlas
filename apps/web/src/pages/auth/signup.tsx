import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, ArrowRight, Building2, CakeSlice, Check, Hammer, PanelsTopLeft, Sofa, SprayCan, Store, Trees, Wrench, type LucideIcon } from 'lucide-react';
import { signupSchema, type ModuleFlags, type SignupInput, type VerticalGroup } from '@atlas/shared';
import { useAuth } from '@/lib/auth';
import { ApiError, get } from '@/lib/api';
import { getTenantSlug } from '@/lib/tenant-slug';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/form/field';
import { Skeleton } from '@/components/ui/misc';
import { cn } from '@/lib/utils';
import { AuthLayout } from './auth-layout';

/** Ícones dos nichos (o nome vem do setor, em packages/verticals). */
const ICONS: Record<string, LucideIcon> = { Trees, Sofa, Hammer, PanelsTopLeft, Store, SprayCan, Wrench, CakeSlice };

interface NicheOption {
  id: string;
  name: string;
  group: VerticalGroup;
  description: string;
  examples: string;
  icon: string;
  modules: ModuleFlags;
  labels: Record<keyof ModuleFlags, string>;
}
interface VerticalsPayload {
  groups: Record<VerticalGroup, { label: string; description: string }>;
  verticals: NicheOption[];
}

export default function SignupPage() {
  const { signup, status } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState<1 | 2>(1);
  const [error, setError] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['public-verticals'], queryFn: () => get<VerticalsPayload>('/public/verticals'), staleTime: Infinity });
  const form = useForm<SignupInput>({
    resolver: zodResolver(signupSchema),
    defaultValues: { vertical: '', companyName: '', name: '', email: '', phone: '', password: '' },
  });
  const vertical = form.watch('vertical');
  const chosen = q.data?.verticals.find((v) => v.id === vertical);

  // empresa fixada por link white label: o cadastro é da plataforma, não da empresa
  if (getTenantSlug()) return <Navigate to="/login" replace />;
  if (status === 'authenticated') return <Navigate to="/" replace />;

  const onSubmit = async (v: SignupInput) => {
    setError(null);
    try {
      await signup(v);
      navigate('/', { replace: true });
    } catch (e) {
      if (e instanceof ApiError && e.details?.fields) {
        for (const [k, msg] of Object.entries(e.details.fields)) form.setError(k as keyof SignupInput, { message: msg });
      }
      setError(e instanceof ApiError ? e.message : 'Não foi possível criar a conta. Tente novamente.');
    }
  };

  const e = form.formState.errors;
  const groups = q.data ? (Object.keys(q.data.groups) as VerticalGroup[]) : [];

  return (
    <AuthLayout wide>
      <Steps step={step} />

      {step === 1 ? (
        <>
          <h1 className="mt-6 font-display text-3xl font-extrabold tracking-tight">Qual é o seu negócio?</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            O sistema já vem configurado para o seu nicho: módulos, nomes das telas, categorias financeiras e cadastros iniciais. Dá para ajustar tudo depois.
          </p>
          <div className="mt-6 space-y-6">
            {q.isLoading &&
              Array.from({ length: 2 }).map((_, i) => (
                <div key={i} className="grid gap-3 sm:grid-cols-2">
                  <Skeleton className="h-28" />
                  <Skeleton className="h-28" />
                </div>
              ))}
            {q.isError && <p className="text-sm text-destructive">Não foi possível carregar os nichos. Recarregue a página.</p>}
            {groups.map((g) => {
              const items = q.data!.verticals.filter((v) => v.group === g);
              if (!items.length) return null;
              return (
                <section key={g} aria-labelledby={`grupo-${g}`}>
                  <h2 id={`grupo-${g}`} className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {q.data!.groups[g].label}
                  </h2>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-labelledby={`grupo-${g}`}>
                    {items.map((v) => {
                      const Icon = ICONS[v.icon] ?? Building2;
                      const selected = v.id === vertical;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => form.setValue('vertical', v.id, { shouldValidate: true })}
                          className={cn(
                            'relative flex gap-3 rounded-xl border bg-card p-4 text-left shadow-soft transition-all focus-ring',
                            selected ? 'border-primary ring-1 ring-primary' : 'hover:border-primary/40 hover:shadow-card',
                          )}
                        >
                          <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-lg', selected ? 'bg-primary text-primary-foreground' : 'bg-brand-50 text-primary dark:bg-primary/15')}>
                            <Icon className="h-5 w-5" aria-hidden />
                          </span>
                          <span className="min-w-0">
                            <span className="block pr-5 text-sm font-semibold">{v.name}</span>
                            <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{v.description}</span>
                            <span className="mt-1.5 block text-[11px] text-muted-foreground/80">Ex.: {v.examples}</span>
                          </span>
                          {selected && (
                            <span className="absolute right-3 top-3 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                              <Check className="h-3 w-3" aria-hidden />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
          {e.vertical && <p className="mt-3 text-sm text-destructive">{e.vertical.message}</p>}
          <div className="sticky bottom-0 -mx-1 mt-6 flex flex-col-reverse items-center justify-between gap-3 bg-card/90 px-1 py-3 backdrop-blur sm:flex-row">
            <p className="text-sm text-muted-foreground">
              Já tem conta?{' '}
              <Link to="/login" className="font-medium text-primary hover:underline focus-ring rounded">
                Entrar
              </Link>
            </p>
            <Button size="lg" className="w-full sm:w-auto" disabled={!chosen} onClick={() => setStep(2)}>
              Continuar <ArrowRight />
            </Button>
          </div>
        </>
      ) : (
        <div className="max-w-md">
          <button type="button" onClick={() => setStep(1)} className="mt-6 inline-flex items-center gap-1 rounded text-sm text-muted-foreground hover:text-foreground focus-ring">
            <ArrowLeft className="h-4 w-4" /> Trocar o nicho
          </button>
          <h1 className="mt-3 font-display text-3xl font-extrabold tracking-tight">Dados da empresa</h1>
          {chosen && (
            <div className="mt-4 rounded-xl border bg-muted/40 p-3">
              <p className="text-sm">
                Nicho: <strong className="font-semibold">{chosen.name}</strong>
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(Object.keys(chosen.modules) as (keyof ModuleFlags)[])
                  .filter((m) => chosen.modules[m])
                  .map((m) => (
                    <span key={m} className="rounded-md bg-card px-2 py-0.5 text-[11px] font-medium text-muted-foreground ring-1 ring-inset ring-border">
                      {chosen.labels[m]}
                    </span>
                  ))}
              </div>
            </div>
          )}
          <form className="mt-6 space-y-4" onSubmit={form.handleSubmit(onSubmit)} noValidate>
            {error && (
              <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {error}
              </div>
            )}
            <Field label="Nome da empresa" error={e.companyName?.message}>
              <Input className="h-11 rounded-xl" autoFocus autoComplete="organization" placeholder="Ex.: Móveis Silva" {...form.register('companyName')} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Seu nome" error={e.name?.message}>
                <Input className="h-11 rounded-xl" autoComplete="name" {...form.register('name')} />
              </Field>
              <Field label="Telefone" hint="Opcional" error={e.phone?.message}>
                <Input className="h-11 rounded-xl" type="tel" autoComplete="tel" placeholder="(00) 00000-0000" {...form.register('phone')} />
              </Field>
            </div>
            <Field label="E-mail" error={e.email?.message}>
              <Input className="h-11 rounded-xl" type="email" autoComplete="email" placeholder="voce@empresa.com.br" {...form.register('email')} />
            </Field>
            <Field label="Senha" hint="Mínimo de 8 caracteres" error={e.password?.message}>
              <Input className="h-11 rounded-xl" type="password" autoComplete="new-password" {...form.register('password')} />
            </Field>
            <Button type="submit" size="lg" className="h-12 w-full rounded-xl text-base shadow-lg shadow-primary/25" loading={form.formState.isSubmitting}>
              Criar minha empresa
            </Button>
            <p className="text-center text-xs text-muted-foreground">Você entra como administrador e pode convidar sua equipe depois.</p>
          </form>
        </div>
      )}
    </AuthLayout>
  );
}

function Steps({ step }: { step: 1 | 2 }) {
  const items = ['Seu negócio', 'Sua empresa'];
  return (
    <ol className="flex items-center gap-3 text-sm" aria-label="Etapas do cadastro">
      {items.map((label, i) => {
        const n = (i + 1) as 1 | 2;
        const done = step > n;
        const active = step === n;
        return (
          <li key={label} className="flex items-center gap-3" aria-current={active ? 'step' : undefined}>
            {i > 0 && <span className="h-px w-8 bg-border" aria-hidden />}
            <span
              className={cn(
                'flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold',
                done || active ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
              )}
            >
              {done ? <Check className="h-3.5 w-3.5" aria-hidden /> : n}
            </span>
            <span className={cn('font-medium', active ? 'text-foreground' : 'text-muted-foreground')}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}
