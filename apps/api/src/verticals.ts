import type { VerticalDefinition } from '@atlas/shared';
import { serraria } from '@atlas/vertical-serraria';

/** Registro de setores disponíveis. Para um novo setor: crie packages/verticals/<id> e registre aqui. */
export const VERTICALS: Record<string, VerticalDefinition> = { serraria };

export function getVertical(id: string | null | undefined): VerticalDefinition {
  return VERTICALS[id ?? ''] ?? serraria;
}
