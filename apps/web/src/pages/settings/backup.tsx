import { useState } from 'react';
import { Download, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { useTenant } from '@/lib/auth';
import { errorMessage } from '@/hooks/use-api-mutation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { isoDate } from '@atlas/shared';

export function BackupSettings() {
  const t = useTenant();
  const [loading, setLoading] = useState(false);
  const run = async () => {
    setLoading(true);
    try {
      const data = await api<unknown>('/backup/export');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `backup-${t.slug}-${isoDate()}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      toast.success('Exportação concluída.');
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };
  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle>Backup e exportação dos dados</CardTitle>
        <CardDescription>
          Baixe todos os dados da empresa (cadastros, movimentações, pedidos e financeiro) em um arquivo JSON. Senhas não são exportadas.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-start gap-3 rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" />
          <p>
            O backup completo do banco (todas as empresas) deve ser feito no servidor com <code className="rounded bg-card px-1">pg_dump</code> — veja o README.
            Esta exportação é por empresa, útil para auditoria ou migração.
          </p>
        </div>
        <Button onClick={run} loading={loading}>
          <Download /> Exportar dados (JSON)
        </Button>
      </CardContent>
    </Card>
  );
}
