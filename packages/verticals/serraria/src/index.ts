import { ALL_MODULES_ON, type VerticalDefinition } from '@atlas/shared';

/**
 * Setor: SERRARIA com fábrica de portas e janelas de madeira.
 * Tudo o que é específico do setor (vocabulário, tipos de peça, categorias,
 * etapas de produção, checklist de instalação) vive aqui; o núcleo é genérico.
 */
export const serraria: VerticalDefinition = {
  id: 'serraria',
  name: 'Serraria e fábrica de esquadrias de madeira',
  labels: {
    modules: {
      compras: 'Compras de madeira',
      catalogo: 'Portas e janelas',
      producao: 'Produção e fabricação',
      estoque_mp: 'Estoque de matéria-prima',
      estoque_acabados: 'Estoque de acabados',
      vendas: 'Vendas e clientes',
      entregas: 'Entregas',
      instalacoes: 'Instalações',
      financeiro: 'Financeiro',
      relatorios: 'Relatórios gerenciais',
    },
    dashboardSubtitle: 'Confira o resumo da sua serraria',
    material: 'Espécie de madeira / insumo',
    materials: 'Espécies de madeira e insumos',
    product: 'Produto',
    products: 'Portas, janelas e peças',
    supplier: 'Fornecedor',
    suppliers: 'Fornecedores',
  },
  materialKinds: [
    { value: 'MADEIRA', label: 'Madeira (espécie)', defaultUnit: 'm3', usesDimensions: true },
    { value: 'INSUMO', label: 'Insumo / ferragem', defaultUnit: 'un', usesDimensions: false },
  ],
  materialForms: [
    { value: 'TORA', label: 'Tora' },
    { value: 'PRANCHA', label: 'Prancha' },
    { value: 'TABUA', label: 'Tábua' },
    { value: 'VIGA', label: 'Viga' },
    { value: 'CAIBRO', label: 'Caibro' },
    { value: 'RIPA', label: 'Ripa' },
  ],
  productCategories: ['Porta', 'Janela', 'Batente', 'Rodapé', 'Forro', 'Outros'],
  finishes: ['Natural', 'Verniz', 'Laca', 'Pintura'],
  productionSteps: ['Corte', 'Aplainamento', 'Montagem', 'Lixamento', 'Acabamento'],
  installationChecklist: [
    'Conferir medidas do vão',
    'Conferir esquadro e prumo',
    'Fixar batente/marco',
    'Instalar folha e ferragens',
    'Vedação e acabamento',
    'Teste de abertura e fechamento',
    'Limpeza do local',
  ],
  defaultModules: ALL_MODULES_ON,
  units: [
    { code: 'm3', name: 'Metro cúbico' },
    { code: 'm2', name: 'Metro quadrado' },
    { code: 'm', name: 'Metro linear' },
    { code: 'un', name: 'Unidade' },
    { code: 'pc', name: 'Peça' },
    { code: 'kg', name: 'Quilograma' },
    { code: 'L', name: 'Litro' },
  ],
  paymentMethods: ['Pix', 'Dinheiro', 'Boleto', 'Cartão de crédito', 'Cartão de débito', 'Transferência', 'Cheque'],
  financialCategories: [
    { name: 'Venda de produtos', type: 'RECEITA', key: 'vendas' },
    { name: 'Serviço de instalação', type: 'RECEITA', key: 'instalacao' },
    { name: 'Frete cobrado', type: 'RECEITA', key: 'frete' },
    { name: 'Outras receitas', type: 'RECEITA' },
    { name: 'Compra de madeira', type: 'DESPESA', key: 'compras' },
    { name: 'Insumos e ferragens', type: 'DESPESA' },
    { name: 'Salários e encargos', type: 'DESPESA' },
    { name: 'Energia elétrica', type: 'DESPESA' },
    { name: 'Combustível', type: 'DESPESA' },
    { name: 'Manutenção de máquinas', type: 'DESPESA' },
    { name: 'Aluguel', type: 'DESPESA' },
    { name: 'Impostos', type: 'DESPESA' },
    { name: 'Outras despesas', type: 'DESPESA' },
  ],
  suggestedMaterials: [
    { name: 'Angelim', kind: 'MADEIRA', unit: 'm3', scientificName: 'Hymenolobium petraeum' },
    { name: 'Cedro', kind: 'MADEIRA', unit: 'm3', scientificName: 'Cedrela fissilis' },
    { name: 'Ipê', kind: 'MADEIRA', unit: 'm3', scientificName: 'Handroanthus spp.' },
    { name: 'Maçaranduba', kind: 'MADEIRA', unit: 'm3', scientificName: 'Manilkara huberi' },
    { name: 'Garapeira', kind: 'MADEIRA', unit: 'm3', scientificName: 'Apuleia leiocarpa' },
    { name: 'Pinus', kind: 'MADEIRA', unit: 'm3', scientificName: 'Pinus elliottii' },
    { name: 'Eucalipto', kind: 'MADEIRA', unit: 'm3', scientificName: 'Eucalyptus grandis' },
    { name: 'Cumaru', kind: 'MADEIRA', unit: 'm3', scientificName: 'Dipteryx odorata' },
  ],
};

export default serraria;
