import { useState } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft, MailCheck } from 'lucide-react';
import { forgotPasswordSchema, resetPasswordSchema } from '@atlas/shared';
import { ApiError, post } from '@/lib/api';
import { getTenantSlug } from '@/lib/tenant-slug';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/form/field';
import { AuthLayout } from './auth-layout';
import { toast } from 'sonner';

export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const form = useForm<{ email: string }>({ resolver: zodResolver(forgotPasswordSchema.pick({ email: true })) });
  const onSubmit = async (v: { email: string }) => {
    await post('/auth/forgot-password', { email: v.email, tenantSlug: getTenantSlug() ?? undefined });
    setSent(true);
  };
  return (
    <AuthLayout>
      <Link to="/login" className="mb-6 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Voltar ao login
      </Link>
      {sent ? (
        <div className="space-y-3">
          <MailCheck className="h-10 w-10 text-success" />
          <h1 className="font-display text-2xl font-extrabold tracking-tight">Verifique seu e-mail</h1>
          <p className="text-sm text-muted-foreground">
            Se o e-mail estiver cadastrado, enviaremos um link para redefinir a senha. O link vale por 1 hora.
          </p>
          {import.meta.env.DEV && (
            <p className="rounded-lg bg-muted p-3 text-xs text-muted-foreground">
              Ambiente de desenvolvimento: o envio de e-mail é <strong>simulado</strong> — o link aparece no console da API.
            </p>
          )}
        </div>
      ) : (
        <>
          <h1 className="font-display text-3xl font-extrabold tracking-tight">Recuperar senha</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">Informe seu e-mail para receber o link de redefinição.</p>
          <form className="mt-8 space-y-4" onSubmit={form.handleSubmit(onSubmit)} noValidate>
            <Field label="E-mail" error={form.formState.errors.email?.message}>
              <Input className="h-11 rounded-xl" type="email" autoComplete="email" autoFocus {...form.register('email')} />
            </Field>
            <Button type="submit" size="lg" className="h-12 w-full rounded-xl text-base shadow-lg shadow-primary/25" loading={form.formState.isSubmitting}>
              Enviar link
            </Button>
          </form>
        </>
      )}
    </AuthLayout>
  );
}

const resetForm = resetPasswordSchema.pick({ password: true }).extend({ confirm: z.string() }).refine((v) => v.password === v.confirm, {
  message: 'As senhas não conferem',
  path: ['confirm'],
});

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') ?? '';
  const [error, setError] = useState<string | null>(null);
  const form = useForm<z.infer<typeof resetForm>>({ resolver: zodResolver(resetForm) });
  const onSubmit = async (v: z.infer<typeof resetForm>) => {
    setError(null);
    try {
      await post('/auth/reset-password', { token, password: v.password });
      toast.success('Senha redefinida. Entre com a nova senha.');
      navigate('/login');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Erro ao redefinir a senha.');
    }
  };
  return (
    <AuthLayout>
      <h1 className="font-display text-3xl font-extrabold tracking-tight">Definir nova senha</h1>
      <form className="mt-8 space-y-4" onSubmit={form.handleSubmit(onSubmit)} noValidate>
        {error && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</div>}
        <Field label="Nova senha" error={form.formState.errors.password?.message}>
          <Input className="h-11 rounded-xl" type="password" autoComplete="new-password" {...form.register('password')} />
        </Field>
        <Field label="Confirmar senha" error={form.formState.errors.confirm?.message}>
          <Input className="h-11 rounded-xl" type="password" autoComplete="new-password" {...form.register('confirm')} />
        </Field>
        <Button type="submit" size="lg" className="h-12 w-full rounded-xl text-base shadow-lg shadow-primary/25" loading={form.formState.isSubmitting}>
          Salvar nova senha
        </Button>
      </form>
    </AuthLayout>
  );
}
