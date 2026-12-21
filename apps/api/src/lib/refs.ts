import type { Db } from '../db';
import { notFound } from '../errors';

type RefModel = 'supplier' | 'material' | 'product' | 'customer' | 'customerAddress' | 'user' | 'employee' | 'financialAccount' | 'financialCategory' | 'salesOrder' | 'salesOrderItem' | 'rawMaterialStock';

export interface Ref {
  model: RefModel;
  ids: (string | null | undefined)[] | string | null | undefined;
  /** Nome usado na mensagem de erro (ex.: "Fornecedor"). */
  label: string;
  /** Filtro extra (ex.: o endereço precisa ser do cliente do pedido). */
  where?: Record<string, unknown>;
}

/**
 * Confere que todo ID recebido do cliente aponta para um registro da MESMA empresa.
 * A leitura já é isolada pelo `forTenant`, mas uma chave estrangeira de outra empresa
 * passaria pela integridade do banco — então toda escrita valida suas referências aqui.
 * `db` precisa ser o cliente (ou a transação) com escopo de tenant.
 */
export async function assertRefs(db: Db, refs: Ref[]) {
  for (const r of refs) {
    const list = (Array.isArray(r.ids) ? r.ids : [r.ids]).filter((x): x is string => typeof x === 'string' && x.length > 0);
    const ids = [...new Set(list)];
    if (!ids.length) continue;
    const delegate = (db as unknown as Record<RefModel, { count: (a: { where: Record<string, unknown> }) => Promise<number> }>)[r.model];
    const found = await delegate.count({ where: { id: { in: ids }, ...(r.where ?? {}) } });
    if (found !== ids.length) throw notFound(r.label);
  }
}
