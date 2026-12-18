import * as React from 'react';
import { ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { uploadFile } from '@/lib/api';
import { errorMessage } from '@/hooks/use-api-mutation';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function ImageUpload({
  value,
  onChange,
  label = 'Enviar imagem',
  className,
  accept = 'image/png,image/jpeg,image/webp,image/gif',
  previewClassName,
}: {
  value: string | null | undefined;
  onChange: (url: string | null) => void;
  label?: string;
  className?: string;
  accept?: string;
  previewClassName?: string;
}) {
  const ref = React.useRef<HTMLInputElement>(null);
  const [loading, setLoading] = React.useState(false);
  const pick = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) return toast.error('Arquivo muito grande (máximo 5 MB).');
    setLoading(true);
    try {
      onChange(await uploadFile(f));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setLoading(false);
      if (ref.current) ref.current.value = '';
    }
  };
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <div className={cn('flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted/50', previewClassName)}>
        {loading ? (
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        ) : value ? (
          <img src={value} alt="" className="h-full w-full object-contain" />
        ) : (
          <ImagePlus className="h-5 w-5 text-muted-foreground" aria-hidden />
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <input ref={ref} type="file" accept={accept} className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
        <Button type="button" variant="outline" size="sm" onClick={() => ref.current?.click()} disabled={loading}>
          {label}
        </Button>
        {value && (
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)} aria-label="Remover imagem">
            <Trash2 /> Remover
          </Button>
        )}
      </div>
    </div>
  );
}
