import { useTenant } from '@/lib/auth';

/** Atalhos sobre os tipos de material do nicho (quais usam medidas em m³, rótulos). */
export function useMaterialKinds() {
  const t = useTenant();
  const kinds = t.vertical.materialKinds;
  return {
    kinds,
    /** o tipo usa dimensões (espessura × largura × comprimento → m³)? */
    dimsKind: (k: string) => !!kinds.find((x) => x.value === k)?.usesDimensions,
    kindLabel: (k: string) => kinds.find((x) => x.value === k)?.label ?? k,
    /** o nicho tem algum material medido por dimensões (ex.: madeira serrada)? */
    anyDims: kinds.some((k) => k.usesDimensions),
    /** tipo "principal" do nicho (o primeiro: madeira, chapa, vidro, ingrediente…) */
    mainKind: kinds[0]?.value ?? '',
  };
}
