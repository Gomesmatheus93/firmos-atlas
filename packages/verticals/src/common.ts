import { ALL_MODULES_ON, type ModuleFlags, type VerticalDefinition } from '@atlas/shared';

export const PAYMENT_METHODS = ['Pix', 'Dinheiro', 'Boleto', 'Cartão de crédito', 'Cartão de débito', 'Transferência', 'Cheque'];

export const modules = (off: (keyof ModuleFlags)[] = []): ModuleFlags =>
  Object.fromEntries(Object.entries(ALL_MODULES_ON).map(([k, v]) => [k, off.includes(k as keyof ModuleFlags) ? false : v])) as ModuleFlags;

export const BASE_UNITS: VerticalDefinition['units'] = [
  { code: 'un', name: 'Unidade' },
  { code: 'pc', name: 'Peça' },
  { code: 'm', name: 'Metro linear' },
  { code: 'm2', name: 'Metro quadrado' },
  { code: 'm3', name: 'Metro cúbico' },
  { code: 'kg', name: 'Quilograma' },
  { code: 'g', name: 'Grama' },
  { code: 'L', name: 'Litro' },
  { code: 'cx', name: 'Caixa' },
  { code: 'ch', name: 'Chapa' },
];

/** Despesas que quase todo negócio tem. */
export const COMMON_EXPENSES: VerticalDefinition['financialCategories'] = [
  { name: 'Salários e encargos', type: 'DESPESA' },
  { name: 'Aluguel', type: 'DESPESA' },
  { name: 'Energia elétrica', type: 'DESPESA' },
  { name: 'Água, internet e telefone', type: 'DESPESA' },
  { name: 'Combustível', type: 'DESPESA' },
  { name: 'Marketing', type: 'DESPESA' },
  { name: 'Impostos', type: 'DESPESA' },
  { name: 'Outras despesas', type: 'DESPESA' },
];
