import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { ApiError } from '@/lib/api';

/**
 * Mutation com toast de sucesso/erro e invalidação de cache.
 * Erros de validação da API (details.fields) são aplicados nos campos do formulário, se informado.
 */
export function useApiMutation<TVars, TRes = unknown, TForm extends FieldValues = FieldValues>(
  fn: (v: TVars) => Promise<TRes>,
  opts: {
    success?: string | ((r: TRes) => string);
    invalidate?: string[];
    onSuccess?: (r: TRes, v: TVars) => void;
    setError?: UseFormSetError<TForm>;
  } = {},
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r, v) => {
      if (opts.success) toast.success(typeof opts.success === 'function' ? opts.success(r) : opts.success);
      for (const k of opts.invalidate ?? []) qc.invalidateQueries({ queryKey: [k] });
      qc.invalidateQueries({ queryKey: ['alerts'] });
      opts.onSuccess?.(r, v);
    },
    onError: (e) => {
      const err = e as ApiError;
      const fields = err.details?.fields;
      if (fields && opts.setError) {
        for (const [k, m] of Object.entries(fields)) opts.setError(k as Path<TForm>, { message: m });
      }
      toast.error(err.message ?? 'Erro inesperado');
    },
  });
}

export function errorMessage(e: unknown): string {
  return e instanceof ApiError ? e.message : 'Erro inesperado';
}
