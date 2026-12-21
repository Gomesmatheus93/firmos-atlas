import type { ModuleFlags, ModuleKey } from './permissions';

/**
 * Contrato de um SETOR (vertical). O núcleo de gestão é genérico; cada setor
 * fornece vocabulário, listas padrão e quais módulos fazem sentido.
 * Implementações ficam em packages/verticals/<setor>.
 */
export type VerticalGroup = 'industria' | 'comercio' | 'servicos' | 'alimentos';

export const VERTICAL_GROUPS: Record<VerticalGroup, { label: string; description: string }> = {
  industria: { label: 'Indústria sob encomenda', description: 'Fabrica sob pedido: compra matéria-prima, produz, entrega e instala.' },
  comercio: { label: 'Comércio', description: 'Compra mercadorias de fornecedores e revende para clientes.' },
  servicos: { label: 'Prestação de serviços', description: 'Orçamentos, ordens de serviço com agenda da equipe e financeiro.' },
  alimentos: { label: 'Alimentos', description: 'Produção por receita, estoque de ingredientes, vendas e entregas.' },
};

export interface VerticalDefinition {
  id: string;
  name: string;
  /** Agrupamento exibido no cadastro (escolha do nicho). */
  group: VerticalGroup;
  /** Frase curta do que o nicho cobre, exibida no cadastro. */
  description: string;
  /** Exemplos de negócios do nicho (ex.: "marcenarias, móveis planejados"). */
  examples: string;
  /** Nome de um ícone do lucide-react (ex.: "Trees", "Store"). */
  icon: string;
  /** Padrões do formulário de pedido (ex.: serviços já marcam "com execução no local"). */
  orderDefaults: { hasDelivery: boolean; hasInstallation: boolean };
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
    /** Ex.: "Madeira principal", "Chapa principal" — campo de material principal do produto. */
    mainMaterial: string;
    /** Ex.: "compra de madeira", "compra de mercadoria". */
    purchase: string;
    /** Ex.: "Instalação", "Ordem de serviço" — um registro do módulo instalações. */
    installation: string;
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
