import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { companySchema, type CompanyInput } from '@atlas/shared';
import { useAuth, useTenant } from '@/lib/auth';
import { put } from '@/lib/api';
import { useApiMutation } from '@/hooks/use-api-mutation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/form/field';
import type { TenantConfig } from '@/lib/types';

export function CompanySettings() {
  const t = useTenant();
  const { setTenant } = useAuth();
  const form = useForm<CompanyInput>({
    resolver: zodResolver(companySchema),
    defaultValues: { ...t.company, cnpj: t.company.cnpj ?? '', phone: t.company.phone ?? '', email: t.company.email ?? '', address: t.company.address ?? '', city: t.company.city ?? '', state: t.company.state ?? '' },
  });
  const m = useApiMutation((b: CompanyInput) => put<TenantConfig>('/tenant/company', b), { success: 'Dados da empresa salvos.', onSuccess: setTenant, setError: form.setError });
  const e = form.formState.errors;
  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <CardTitle>Dados da empresa</CardTitle>
        <CardDescription>Usados no cabeçalho de orçamentos, pedidos e relatórios.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={form.handleSubmit((b) => m.mutate(b))}>
          <Field label="Razão social / nome" required error={e.companyName?.message} className="sm:col-span-2">
            <Input {...form.register('companyName')} />
          </Field>
          <Field label="CNPJ" error={e.cnpj?.message}>
            <Input {...form.register('cnpj')} placeholder="00.000.000/0000-00" />
          </Field>
          <Field label="Telefone" error={e.phone?.message}>
            <Input {...form.register('phone')} placeholder="(00) 0000-0000" />
          </Field>
          <Field label="E-mail" error={e.email?.message} className="sm:col-span-2">
            <Input type="email" {...form.register('email')} />
          </Field>
          <Field label="Endereço" error={e.address?.message} className="sm:col-span-2">
            <Input {...form.register('address')} />
          </Field>
          <Field label="Cidade" error={e.city?.message}>
            <Input {...form.register('city')} />
          </Field>
          <Field label="UF" error={e.state?.message}>
            <Input maxLength={2} className="uppercase" {...form.register('state')} />
          </Field>
          <div className="flex justify-end sm:col-span-2">
            <Button type="submit" loading={m.isPending}>Salvar</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
