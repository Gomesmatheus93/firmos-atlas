import type { VerticalDefinition } from '@atlas/shared';
import { serraria } from './serraria';
import { marcenaria } from './marcenaria';
import { serralheria } from './serralheria';
import { vidracaria } from './vidracaria';
import { comercio } from './comercio';
import { perfumaria } from './perfumaria';
import { servicos } from './servicos';
import { alimentos } from './alimentos';

export { serraria, marcenaria, serralheria, vidracaria, comercio, perfumaria, servicos, alimentos };

/** Todos os nichos disponíveis, na ordem em que aparecem no cadastro. */
export const VERTICALS: VerticalDefinition[] = [serraria, marcenaria, serralheria, vidracaria, comercio, perfumaria, servicos, alimentos];

export const VERTICALS_BY_ID: Record<string, VerticalDefinition> = Object.fromEntries(VERTICALS.map((v) => [v.id, v]));
