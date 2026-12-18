/** Status de cada entidade, com rótulo pt-BR e tom de badge (consistente em todo o sistema). */
export type Tone = 'neutral' | 'info' | 'warning' | 'success' | 'danger' | 'brand' | 'violet';
type StatusMap<K extends string> = Record<K, { label: string; tone: Tone }>;

export const PURCHASE_STATUS = ['PEDIDO', 'RECEBIDO', 'CANCELADO'] as const;
export type PurchaseStatus = (typeof PURCHASE_STATUS)[number];
export const PURCHASE_STATUS_META: StatusMap<PurchaseStatus> = {
  PEDIDO: { label: 'Pedido', tone: 'info' },
  RECEBIDO: { label: 'Recebido', tone: 'success' },
  CANCELADO: { label: 'Cancelado', tone: 'neutral' },
};

export const PRODUCTION_STATUS = ['AGUARDANDO', 'EM_PRODUCAO', 'ACABAMENTO', 'CONCLUIDA', 'CANCELADA'] as const;
export type ProductionStatus = (typeof PRODUCTION_STATUS)[number];
export const PRODUCTION_STATUS_META: StatusMap<ProductionStatus> = {
  AGUARDANDO: { label: 'Aguardando início', tone: 'neutral' },
  EM_PRODUCAO: { label: 'Em produção', tone: 'info' },
  ACABAMENTO: { label: 'Acabamento', tone: 'violet' },
  CONCLUIDA: { label: 'Concluída', tone: 'success' },
  CANCELADA: { label: 'Cancelada', tone: 'danger' },
};

export const PRIORITIES = ['BAIXA', 'NORMAL', 'ALTA', 'URGENTE'] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_META: StatusMap<Priority> = {
  BAIXA: { label: 'Baixa', tone: 'neutral' },
  NORMAL: { label: 'Normal', tone: 'info' },
  ALTA: { label: 'Alta', tone: 'warning' },
  URGENTE: { label: 'Urgente', tone: 'danger' },
};

export const ORDER_STATUS = [
  'ORCAMENTO',
  'APROVADO',
  'EM_PRODUCAO',
  'PRONTO',
  'ENTREGUE',
  'CONCLUIDO',
  'CANCELADO',
] as const;
export type OrderStatus = (typeof ORDER_STATUS)[number];
export const ORDER_STATUS_META: StatusMap<OrderStatus> = {
  ORCAMENTO: { label: 'Orçamento', tone: 'neutral' },
  APROVADO: { label: 'Aprovado', tone: 'brand' },
  EM_PRODUCAO: { label: 'Em produção', tone: 'info' },
  PRONTO: { label: 'Pronto', tone: 'violet' },
  ENTREGUE: { label: 'Entregue', tone: 'success' },
  CONCLUIDO: { label: 'Concluído', tone: 'success' },
  CANCELADO: { label: 'Cancelado', tone: 'danger' },
};

export const DELIVERY_STATUS = ['PENDENTE', 'AGENDADA', 'EM_ROTA', 'ENTREGUE', 'FALHOU', 'REAGENDADA', 'CANCELADA'] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUS)[number];
export const DELIVERY_STATUS_META: StatusMap<DeliveryStatus> = {
  PENDENTE: { label: 'A agendar', tone: 'warning' },
  AGENDADA: { label: 'Agendada', tone: 'info' },
  EM_ROTA: { label: 'Em rota', tone: 'violet' },
  ENTREGUE: { label: 'Entregue', tone: 'success' },
  FALHOU: { label: 'Falhou', tone: 'danger' },
  REAGENDADA: { label: 'Reagendada', tone: 'warning' },
  CANCELADA: { label: 'Cancelada', tone: 'neutral' },
};

export const INSTALLATION_STATUS = ['PENDENTE', 'AGENDADA', 'EM_ANDAMENTO', 'CONCLUIDA', 'PENDENCIA', 'CANCELADA'] as const;
export type InstallationStatus = (typeof INSTALLATION_STATUS)[number];
export const INSTALLATION_STATUS_META: StatusMap<InstallationStatus> = {
  PENDENTE: { label: 'A agendar', tone: 'warning' },
  AGENDADA: { label: 'Agendada', tone: 'info' },
  EM_ANDAMENTO: { label: 'Em andamento', tone: 'violet' },
  CONCLUIDA: { label: 'Concluída', tone: 'success' },
  PENDENCIA: { label: 'Pendência', tone: 'danger' },
  CANCELADA: { label: 'Cancelada', tone: 'neutral' },
};

export const TITLE_STATUS = ['ABERTO', 'PARCIAL', 'PAGO', 'VENCIDO', 'CANCELADO'] as const;
export type TitleStatus = (typeof TITLE_STATUS)[number];
export const TITLE_STATUS_META: StatusMap<TitleStatus> = {
  ABERTO: { label: 'Aberto', tone: 'info' },
  PARCIAL: { label: 'Parcial', tone: 'warning' },
  PAGO: { label: 'Pago', tone: 'success' },
  VENCIDO: { label: 'Vencido', tone: 'danger' },
  CANCELADO: { label: 'Cancelado', tone: 'neutral' },
};

export const RAW_MOVEMENT_TYPES = ['ENTRADA_COMPRA', 'SAIDA_PRODUCAO', 'PERDA', 'AJUSTE', 'INVENTARIO', 'ESTORNO'] as const;
export type RawMovementType = (typeof RAW_MOVEMENT_TYPES)[number];
export const RAW_MOVEMENT_META: StatusMap<RawMovementType> = {
  ENTRADA_COMPRA: { label: 'Entrada por compra', tone: 'success' },
  SAIDA_PRODUCAO: { label: 'Saída para produção', tone: 'info' },
  PERDA: { label: 'Perda / refugo', tone: 'danger' },
  AJUSTE: { label: 'Ajuste manual', tone: 'warning' },
  INVENTARIO: { label: 'Inventário', tone: 'violet' },
  ESTORNO: { label: 'Estorno', tone: 'neutral' },
};

export const FG_MOVEMENT_TYPES = [
  'ENTRADA_PRODUCAO',
  'SAIDA_ENTREGA',
  'RESERVA',
  'LIBERACAO_RESERVA',
  'AJUSTE',
  'DEVOLUCAO',
  'AVARIA',
] as const;
export type FgMovementType = (typeof FG_MOVEMENT_TYPES)[number];
export const FG_MOVEMENT_META: StatusMap<FgMovementType> = {
  ENTRADA_PRODUCAO: { label: 'Entrada por produção', tone: 'success' },
  SAIDA_ENTREGA: { label: 'Saída por venda/entrega', tone: 'info' },
  RESERVA: { label: 'Reserva para pedido', tone: 'brand' },
  LIBERACAO_RESERVA: { label: 'Reserva liberada', tone: 'neutral' },
  AJUSTE: { label: 'Ajuste manual', tone: 'warning' },
  DEVOLUCAO: { label: 'Devolução', tone: 'violet' },
  AVARIA: { label: 'Avaria', tone: 'danger' },
};

export const EMPLOYEE_ROLES = ['MARCENEIRO', 'MOTORISTA', 'INSTALADOR', 'AJUDANTE', 'OPERADOR', 'OUTRO'] as const;
export type EmployeeRole = (typeof EMPLOYEE_ROLES)[number];
export const EMPLOYEE_ROLE_LABELS: Record<EmployeeRole, string> = {
  MARCENEIRO: 'Marceneiro',
  MOTORISTA: 'Motorista',
  INSTALADOR: 'Instalador',
  AJUDANTE: 'Ajudante',
  OPERADOR: 'Operador de máquinas',
  OUTRO: 'Outro',
};
