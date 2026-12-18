import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Ban, CalendarCheck, CheckCircle2, ExternalLink, Factory, Hammer, MapPin, MessageCircle, PackageCheck, Pencil, Printer, Receipt, Trash2, Truck } from 'lucide-react';
import {
  DELIVERY_STATUS_META,
  INSTALLATION_STATUS_META,
  ORDER_STATUS_META,
  PRODUCTION_STATUS_META,
  TITLE_STATUS_META,
  formatCurrency,
  formatDate,
  formatDateTime,
  formatDocument,
  formatPhone,
  isoDate,
  type DeliveryStatus,
  type InstallationStatus,
  type OrderStatus,
  type ProductionStatus,
  type TitleStatus,
} from '@atlas/shared';
import { get } from '@/lib/api';
import { useAuth, useTenant } from '@/lib/auth';
import { docNumber } from '@/lib/nav';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/misc';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { EmptyState } from '@/components/data/empty-state';
import { OrderSheet, type OrderEditable } from './order-form';
import { ApproveDialog, useOrderActions } from './shared';
import { waLink } from './customers';

export interface OrderDetail extends OrderEditable {
  number: number;
  status: OrderStatus;
  sellerName: string | null;
  approvedAt: string | null;
  deliveredAt: string | null;
  completedAt: string | null;
  canceledAt: string | null;
  subtotal: number;
  discountAmount: number;
  total: number;
  createdAt: string;
  customer: { id: string; name: string; type: string; document: string | null; phone: string | null; whatsapp: string | null; email: string | null };
  deliveryAddress: { label: string; street: string; number: string | null; complement: string | null; district: string | null; city: string; state: string | null; zip: string | null } | null;
  items: (OrderEditable['items'][number] & { id: string; total: number; reservedQty: number; deliveredQty: number; product: { id: string; sku: string; name: string; isCustom: boolean; photoUrl: string | null; category: string } })[];
  productionOrders: { id: string; number: number; status: ProductionStatus; quantity: number; product: { name: string }; dueDate: string | null }[];
  deliveries: { id: string; number: number; status: DeliveryStatus; scheduledAt: string | null; deliveredAt: string | null; receivedBy: string | null }[];
  installations: { id: string; number: number; status: InstallationStatus; scheduledAt: string | null; completedAt: string | null }[];
  titles: { id: string; installment: number; installmentsTotal: number; dueDate: string; amount: number; paidAmount: number; status: TitleStatus }[];
}

export const addressLine = (a: OrderDetail['deliveryAddress']) =>
  a ? [`${a.street}${a.number ? `, ${a.number}` : ''}`, a.complement, a.district, `${a.city}${a.state ? `/${a.state}` : ''}`, a.zip].filter(Boolean).join(' — ') : '';

const STEPS: { key: OrderStatus; label: string }[] = [
  { key: 'ORCAMENTO', label: 'Orçamento' },
  { key: 'APROVADO', label: 'Aprovado' },
  { key: 'EM_PRODUCAO', label: 'Em produção' },
  { key: 'PRONTO', label: 'Pronto' },
  { key: 'ENTREGUE', label: 'Entregue' },
  { key: 'CONCLUIDO', label: 'Concluído' },
];

export default function OrderDetailPage() {
  const { id } = useParams();
  const t = useTenant();
  const { can } = useAuth();
  const navigate = useNavigate();
  const canWrite = can('vendas', 'write');
  const { data: o, isLoading, error } = useQuery({ queryKey: ['sales-order', id], queryFn: () => get<OrderDetail>(`/sales-orders/${id}`) });
  const [editing, setEditing] = useState(false);
  const actions = useOrderActions();
  const mod = t.vertical.labels.modules.vendas;

  if (isLoading) return <div className="space-y-4"><Skeleton className="h-16" /><Skeleton className="h-72" /></div>;
  if (error || !o) return <EmptyState title="Pedido não encontrado" description="Ele pode ter sido excluído." action={<Button asChild variant="outline"><Link to="/vendas">Voltar</Link></Button>} />;

  const num = docNumber(t, 'order', o.number);
  const isQuote = o.status === 'ORCAMENTO';
  const label = `${isQuote ? 'orçamento' : 'pedido'} ${num}`;
  const stepIdx = STEPS.findIndex((s) => s.key === o.status);
  const received = o.titles.reduce((s, x) => s + x.paidAmount, 0);
  const wa = waLink(o.customer.whatsapp ?? o.customer.phone, `Olá ${o.customer.name.split(' ')[0]}! Segue o ${label} da ${t.companyName}, no valor de ${formatCurrency(o.total)}.`);
  const today = isoDate();

  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-3">{isQuote ? 'Orçamento' : 'Pedido'} {num} <StatusBadge value={o.status} meta={ORDER_STATUS_META} /></span>}
        description={`${o.customer.name} · emitido em ${formatDate(o.issueDate)}${o.sellerName ? ` · vendedor ${o.sellerName}` : ''}`}
        breadcrumbs={[{ label: 'Operação' }, { label: mod, to: `/vendas${isQuote ? '?aba=orcamentos' : ''}` }, { label: num }]}
        actions={
          <>
            {wa && <Button variant="outline" asChild><a href={wa} target="_blank" rel="noreferrer"><MessageCircle /> WhatsApp</a></Button>}
            <Button variant="outline" asChild><a href={`/imprimir/pedido/${o.id}`} target="_blank" rel="noreferrer"><Printer /> Imprimir / PDF</a></Button>
            {canWrite && isQuote && <Button variant="outline" onClick={() => setEditing(true)}><Pencil /> Editar</Button>}
            {canWrite && isQuote && <Button onClick={() => actions.approve({ id: o.id, number: num, hasDelivery: o.hasDelivery, hasInstallation: o.hasInstallation })}><CheckCircle2 /> Aprovar</Button>}
            {canWrite && o.status === 'PRONTO' && !o.hasDelivery && <Button onClick={() => actions.pickup(o.id, label)}><PackageCheck /> Registrar retirada</Button>}
            {canWrite && o.status === 'ENTREGUE' && <Button onClick={() => actions.complete(o.id)}><CheckCircle2 /> Concluir</Button>}
            {canWrite && !['CANCELADO', 'CONCLUIDO', 'ENTREGUE'].includes(o.status) && <Button variant="ghost" className="text-destructive" onClick={() => actions.cancel(o.id, label)}><Ban /> Cancelar</Button>}
            {canWrite && ['ORCAMENTO', 'CANCELADO'].includes(o.status) && <Button variant="ghost" className="text-destructive" onClick={() => actions.remove(o.id, label, () => navigate('/vendas'))}><Trash2 /> Excluir</Button>}
          </>
        }
      />

      {o.status !== 'CANCELADO' ? (
        <ol className="card-surface mb-4 grid grid-cols-3 gap-y-3 p-4 sm:grid-cols-6" aria-label="Etapas do pedido">
          {STEPS.map((s, i) => {
            const done = i <= stepIdx;
            return (
              <li key={s.key} className="flex items-center gap-2 text-xs">
                <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${done ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>{i + 1}</span>
                <span className={done ? 'font-medium' : 'text-muted-foreground'}>{s.label}</span>
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">Cancelado em {formatDateTime(o.canceledAt)}.</div>
      )}

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card className="overflow-hidden">
            <div className="border-b px-4 py-3"><h2 className="font-semibold">Itens</h2></div>
            <div className="overflow-x-auto">
              <Table>
                <THead><TR className="hover:bg-transparent"><TH>Produto</TH><TH className="text-right">Qtd.</TH><TH className="text-right">Unitário</TH><TH className="text-right">Total</TH>{!isQuote && <TH>Atendimento</TH>}</TR></THead>
                <TBody>
                  {o.items.map((i) => (
                    <TR key={i.id} className="hover:bg-transparent">
                      <TD className="whitespace-normal">
                        <p className="font-medium">{i.description}</p>
                        <p className="text-xs text-muted-foreground"><span className="font-mono">{i.product.sku}</span>{i.customHeightCm && ` · ${i.customHeightCm} × ${i.customWidthCm} cm (sob medida)`}</p>
                      </TD>
                      <TD className="text-right tabular-nums">{i.quantity}</TD>
                      <TD className="text-right tabular-nums">{formatCurrency(i.unitPrice)}</TD>
                      <TD className="text-right font-medium tabular-nums">{formatCurrency(i.total)}</TD>
                      {!isQuote && (
                        <TD className="text-xs text-muted-foreground">
                          {i.deliveredQty >= i.quantity ? <span className="text-success">Entregue</span> : `${i.reservedQty}/${i.quantity} reservado(s)`}
                        </TD>
                      )}
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
            <dl className="ml-auto grid max-w-xs grid-cols-2 gap-x-6 gap-y-1 border-t p-4 text-sm">
              <dt className="text-muted-foreground">Subtotal</dt><dd className="text-right tabular-nums">{formatCurrency(o.subtotal)}</dd>
              {o.discountAmount > 0 && (<><dt className="text-muted-foreground">Desconto{o.discountType === 'PERCENT' && ` (${o.discountValue}%)`}</dt><dd className="text-right tabular-nums">− {formatCurrency(o.discountAmount)}</dd></>)}
              {o.freight > 0 && (<><dt className="text-muted-foreground">Frete</dt><dd className="text-right tabular-nums">{formatCurrency(o.freight)}</dd></>)}
              {o.hasInstallation && o.installationValue > 0 && (<><dt className="text-muted-foreground">Instalação</dt><dd className="text-right tabular-nums">{formatCurrency(o.installationValue)}</dd></>)}
              <dt className="font-semibold">Total</dt><dd className="text-right text-base font-semibold tabular-nums">{formatCurrency(o.total)}</dd>
            </dl>
          </Card>

          {!isQuote && (
            <div className="grid gap-4 md:grid-cols-2">
              <LinkedCard icon={Factory} title="Ordens de produção" empty="Atendido pelo estoque, sem OPs." to={can('producao') ? '/producao' : undefined}>
                {o.productionOrders.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                    <span><span className="font-mono text-xs">{docNumber(t, 'production', p.number)}</span> · {p.quantity}× {p.product.name}</span>
                    <StatusBadge value={p.status} meta={PRODUCTION_STATUS_META} />
                  </li>
                ))}
              </LinkedCard>
              <LinkedCard icon={Receipt} title="Contas a receber" empty="Nenhum título." to={can('financeiro') ? '/financeiro' : undefined} extra={o.titles.length > 0 && <span className="text-xs text-muted-foreground">Recebido {formatCurrency(received)} de {formatCurrency(o.total)}</span>}>
                {o.titles.map((x) => {
                  const late = ['ABERTO', 'PARCIAL'].includes(x.status) && x.dueDate.slice(0, 10) < today;
                  return (
                    <li key={x.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                      <span>Parcela {x.installment}/{x.installmentsTotal} · {formatDate(x.dueDate)}</span>
                      <span className="flex items-center gap-2"><span className="tabular-nums">{formatCurrency(x.amount)}</span><StatusBadge value={late ? 'VENCIDO' : x.status} meta={TITLE_STATUS_META} /></span>
                    </li>
                  );
                })}
              </LinkedCard>
              {o.hasDelivery && (
                <LinkedCard icon={Truck} title="Entrega" empty="—" to={can('entregas') ? '/entregas' : undefined}>
                  {o.deliveries.map((d) => (
                    <li key={d.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                      <span><Link to={`/entregas?id=${d.id}`} className="font-mono text-xs text-primary hover:underline">{docNumber(t, 'delivery', d.number)}</Link> · {d.deliveredAt ? `entregue ${formatDate(d.deliveredAt)}${d.receivedBy ? ` (${d.receivedBy})` : ''}` : d.scheduledAt ? `prevista ${formatDate(d.scheduledAt)}` : 'a agendar'}</span>
                      <StatusBadge value={d.status} meta={DELIVERY_STATUS_META} />
                    </li>
                  ))}
                </LinkedCard>
              )}
              {o.hasInstallation && (
                <LinkedCard icon={Hammer} title="Instalação" empty="—" to={can('instalacoes') ? '/instalacoes' : undefined}>
                  {o.installations.map((d) => (
                    <li key={d.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                      <span><Link to={`/instalacoes?id=${d.id}`} className="font-mono text-xs text-primary hover:underline">{docNumber(t, 'installation', d.number)}</Link> · {d.completedAt ? `concluída ${formatDate(d.completedAt)}` : d.scheduledAt ? `agendada ${formatDate(d.scheduledAt)}` : 'a agendar'}</span>
                      <StatusBadge value={d.status} meta={INSTALLATION_STATUS_META} />
                    </li>
                  ))}
                </LinkedCard>
              )}
            </div>
          )}
        </div>

        <div className="space-y-4">
          <Card className="space-y-3 p-4 text-sm">
            <h2 className="font-semibold">Cliente</h2>
            <div>
              <Link to={`/vendas?aba=clientes&cliente=${o.customer.id}`} className="font-medium text-primary hover:underline">{o.customer.name}</Link>
              <p className="text-muted-foreground">{formatDocument(o.customer.document)}</p>
              <p className="text-muted-foreground">{[formatPhone(o.customer.whatsapp ?? o.customer.phone), o.customer.email].filter(Boolean).join(' · ')}</p>
            </div>
            {(o.hasDelivery || o.hasInstallation) && (
              <div className="flex gap-2 border-t pt-3">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <p>{o.deliveryAddress ? <><span className="font-medium">{o.deliveryAddress.label}:</span> {addressLine(o.deliveryAddress)}</> : <span className="text-warning">Endereço a confirmar</span>}</p>
              </div>
            )}
          </Card>
          <Card className="space-y-2 p-4 text-sm">
            <h2 className="font-semibold">Condições</h2>
            <Row k="Pagamento" v={`${o.paymentMethod ?? '—'} · ${o.installments}× ${o.installments > 1 ? `de ${formatCurrency(o.total / o.installments)}` : ''}`} />
            <Row k="1º vencimento" v={o.firstDueDays ? `${o.firstDueDays} dias após aprovação` : 'Na aprovação'} />
            {isQuote && <Row k="Validade" v={formatDate(o.validUntil)} />}
            <Row k="Entrega" v={o.hasDelivery ? 'Sim' : 'Retirada no local'} />
            <Row k="Instalação" v={o.hasInstallation ? 'Sim' : 'Não'} />
          </Card>
          <Card className="space-y-2 p-4 text-sm">
            <h2 className="flex items-center gap-2 font-semibold"><CalendarCheck className="h-4 w-4" /> Histórico</h2>
            <Row k="Criado" v={formatDateTime(o.createdAt)} />
            {o.approvedAt && <Row k="Aprovado" v={formatDateTime(o.approvedAt)} />}
            {o.deliveredAt && <Row k="Entregue" v={formatDateTime(o.deliveredAt)} />}
            {o.completedAt && <Row k="Concluído" v={formatDateTime(o.completedAt)} />}
          </Card>
          {o.notes && <Card className="p-4 text-sm"><h2 className="mb-1 font-semibold">Observações</h2><p className="whitespace-pre-wrap text-muted-foreground">{o.notes}</p></Card>}
        </div>
      </div>

      <OrderSheet open={editing} initial={o} onClose={() => setEditing(false)} />
      <ApproveDialog order={actions.approving} onClose={actions.closeApprove} />
    </>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="flex justify-between gap-3"><span className="text-muted-foreground">{k}</span><span className="text-right font-medium">{v}</span></div>;
}

function LinkedCard({ icon: Icon, title, empty, to, extra, children }: { icon: typeof Truck; title: string; empty: string; to?: string; extra?: React.ReactNode; children: React.ReactNode[] }) {
  return (
    <Card className="p-4">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold"><Icon className="h-4 w-4 text-muted-foreground" /> {title}</h3>
        {to && <Link to={to} className="text-xs text-primary hover:underline" aria-label={`Abrir ${title}`}><ExternalLink className="h-3.5 w-3.5" /></Link>}
      </div>
      {extra}
      {children.length ? <ul className="divide-y">{children}</ul> : <p className="py-2 text-sm text-muted-foreground">{empty}</p>}
    </Card>
  );
}
