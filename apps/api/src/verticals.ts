import type { VerticalDefinition } from '@atlas/shared';
import { VERTICALS, VERTICALS_BY_ID, serraria } from '@atlas/verticals';

/** Nichos (setores) disponíveis. Para um novo nicho: crie packages/verticals/src/<id>.ts e inclua em VERTICALS. */
export { VERTICALS };

export function getVertical(id: string | null | undefined): VerticalDefinition {
  return VERTICALS_BY_ID[id ?? ''] ?? serraria;
}
