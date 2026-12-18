import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Lock, Plus, Trash2 } from 'lucide-react';
import { del, get, post } from '@/lib/api';
import { useApiMutation } from '@/hooks/use-api-mutation';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton, Tooltip } from '@/components/ui/misc';
import { useConfirm } from '@/components/ui/confirm';

export interface Category {
  id: string;
  name: string;
  type: 'RECEITA' | 'DESPESA';
  key: string | null;
}

export function useCategories() {
  return useQuery({ queryKey: ['categories'], queryFn: () => get<Category[]>('/finance/categories'), staleTime: 60_000 });
}

export function CategoriesManager() {
  const { data, isLoading } = useCategories();
  const [name, setName] = useState('');
  const [type, setType] = useState<'RECEITA' | 'DESPESA'>('DESPESA');
  const confirm = useConfirm();
  const add = useApiMutation((b: { name: string; type: string }) => post('/finance/categories', b), {
    success: 'Categoria criada.',
    invalidate: ['categories'],
    onSuccess: () => setName(''),
  });
  const remove = useApiMutation((id: string) => del(`/finance/categories/${id}`), { success: 'Categoria excluída.', invalidate: ['categories'] });

  const col = (t: 'RECEITA' | 'DESPESA') => (
    <Card>
      <CardHeader>
        <CardTitle>{t === 'RECEITA' ? 'Receitas' : 'Despesas'}</CardTitle>
        <CardDescription>{t === 'RECEITA' ? 'Classificação das entradas.' : 'Classificação das saídas (despesas fixas, salários, combustível...).'}</CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-40" />
        ) : (
          <ul className="divide-y rounded-lg border">
            {data
              ?.filter((c) => c.type === t)
              .map((c) => (
                <li key={c.id} className="flex items-center justify-between px-3 py-2 text-sm">
                  <span>{c.name}</span>
                  {c.key ? (
                    <Tooltip content="Usada pelas integrações automáticas">
                      <Lock className="h-3.5 w-3.5 text-muted-foreground" aria-label="Categoria do sistema" />
                    </Tooltip>
                  ) : (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Excluir ${c.name}`}
                      onClick={async () => {
                        if (await confirm({ title: `Excluir “${c.name}”?`, description: 'Os títulos já lançados mantêm a categoria.', destructive: true, confirmText: 'Excluir' })) remove.mutate(c.id);
                      }}
                    >
                      <Trash2 />
                    </Button>
                  )}
                </li>
              ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );

  return (
    <div className="max-w-4xl space-y-4">
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) add.mutate({ name: name.trim(), type });
        }}
      >
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nova categoria (ex.: Manutenção de veículos)" aria-label="Nome da categoria" />
        <NativeSelect value={type} onChange={(e) => setType(e.target.value as 'RECEITA' | 'DESPESA')} className="sm:w-40" aria-label="Tipo">
          <option value="DESPESA">Despesa</option>
          <option value="RECEITA">Receita</option>
        </NativeSelect>
        <Button type="submit" loading={add.isPending}>
          <Plus /> Adicionar
        </Button>
      </form>
      <div className="grid gap-4 md:grid-cols-2">
        {col('RECEITA')}
        {col('DESPESA')}
      </div>
    </div>
  );
}
