import type { ModuleFlags, ModuleKey } from './permissions';

/**
 * Contrato de um SETOR (vertical). O núcleo de gestão é genérico; cada setor
 * fornece vocabulário, listas padrão e quais módulos fazem sentido.
 * Implementações ficam em packages/verticals/<setor>.
 */
export interface VerticalDefinition {
  id: string;
  name: string;
  labels: {
    /** Rótulos dos itens de menu / títulos de página por módulo. */
    modules: Record<ModuleKey, string>;
    dashboardSubtitle: string;
    material: string;
    materials: string;
    product: string;
    products: string;
    supplier: string;
    suppliers: string;
  };
  /** Tipos de material (ex.: madeira x insumo) e unidade padrão de cada um. */
  materialKinds: { value: string; label: string; defaultUnit: string; usesDimensions: boolean }[];
  /** Formas físicas da matéria-prima (ex.: tora, prancha, tábua, viga). */
  materialForms: { value: string; label: string }[];
  productCategories: string[];
  finishes: string[];
  productionSteps: string[];
  installationChecklist: string[];
  defaultModules: ModuleFlags;
  units: { code: string; name: string }[];
  paymentMethods: string[];
  financialCategories: { name: string; type: 'RECEITA' | 'DESPESA'; key?: string }[];
  /** Exemplos de materiais sugeridos ao criar um tenant novo. */
  suggestedMaterials: { name: string; kind: string; unit: string; scientificName?: string }[];
}
