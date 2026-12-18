import { formatNumber } from '@atlas/shared';
import type { VerticalDefinition } from '@atlas/shared';

/** Descrição de dimensões de peça: "Tábua 2,5 × 30 cm × 3,00 m". */
export function formatDims(
  v: VerticalDefinition,
  s: { form?: string | null; thicknessCm?: number | null; widthCm?: number | null; lengthM?: number | null },
): string {
  const form = s.form ? (v.materialForms.find((f) => f.value === s.form)?.label ?? s.form) : '';
  const parts: string[] = [];
  if (s.thicknessCm && s.widthCm) parts.push(`${formatNumber(s.thicknessCm, s.thicknessCm % 1 ? 1 : 0)} × ${formatNumber(s.widthCm, s.widthCm % 1 ? 1 : 0)} cm`);
  if (s.lengthM) parts.push(`${formatNumber(s.lengthM, 2)} m`);
  return [form, parts.join(' × ')].filter(Boolean).join(' ') || 'Sem dimensão definida';
}
