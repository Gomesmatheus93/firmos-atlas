import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { formatCurrency, formatDate, formatDocument, formatPhone } from '@atlas/shared';
import { get } from '@/lib/api';
import { useTenant } from '@/lib/auth';
import { docNumber } from '@/lib/nav';
import { PrintLayout } from '@/components/print/print-layout';
import { addressLine, type OrderDetail } from '../sales/order-detail';

export default function PrintOrderPage() {
  const { id } = useParams();
  const t = useTenant();
  const { data: o } = useQuery({ queryKey: ['sales-order', id], queryFn: () => get<OrderDetail>(`/sales-orders/${id}`) });
  if (!o) return <div className="p-10 text-center text-sm text-muted-foreground">Carregando…</div>;
  const quote = o.status === 'ORCAMENTO';
  return (
    <PrintLayout
      title={`${quote ? 'Orçamento' : 'Pedido'} nº ${docNumber(t, 'order', o.number)}`}
      subtitle={<><p>Emissão: {formatDate(o.issueDate)}</p>{quote && o.validUntil && <p>Válido até: {formatDate(o.validUntil)}</p>}{o.sellerName && <p>Vendedor: {o.sellerName}</p>}</>}
      autoPrint={new URLSearchParams(location.search).has('auto')}
    >
      <section className="grid grid-cols-2 gap-4 rounded border p-3">
        <div>
          <p className="text-[10px] uppercase tracking-wide text-neutral-500">Cliente</p>
          <p className="font-semibold">{o.customer.name}</p>
          {o.customer.document && <p>{o.customer.type === 'PJ' ? 'CNPJ' : 'CPF'} {formatDocument(o.customer.document)}</p>}
          <p>{[formatPhone(o.customer.whatsapp ?? o.customer.phone), o.customer.email].filter(Boolean).join(' · ')}</p>
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-wide text-neutral-500">{o.hasDelivery ? 'Endereço de entrega' : 'Entrega'}</p>
          <p>{o.hasDelivery ? addressLine(o.deliveryAddress) || 'A confirmar' : 'Retirada no local'}</p>
          {o.hasInstallation && <p className="mt-1 font-medium">Inclui instalação</p>}
        </div>
      </section>
      <table className="w-full border-collapse text-[11.5px]">
        <thead>
          <tr className="border-b-2 text-left text-[10px] uppercase tracking-wide text-neutral-500">
            <th className="py-1.5">Descrição</th><th className="py-1.5 text-right">Qtd.</th><th className="py-1.5 text-right">Unitário</th><th className="py-1.5 text-right">Total</th>
          </tr>
        </thead>
        <tbody>
          {o.items.map((i) => (
            <tr key={i.id} className="border-b">
              <td className="py-1.5">{i.description}<span className="text-neutral-500">{i.customHeightCm ? ` — ${i.customHeightCm} × ${i.customWidthCm} cm` : ''} · {i.product.sku}</span></td>
              <td className="py-1.5 text-right">{i.quantity}</td>
              <td className="py-1.5 text-right">{formatCurrency(i.unitPrice)}</td>
              <td className="py-1.5 text-right">{formatCurrency(i.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex justify-between gap-8">
        <div className="max-w-[60%] text-[11px]">
          <p><strong>Pagamento:</strong> {o.paymentMethod ?? '—'}{o.installments > 1 ? ` em ${o.installments}× de ${formatCurrency(o.total / o.installments)}` : ' à vista'}</p>
          {o.notes && <p className="mt-2 whitespace-pre-wrap"><strong>Observações:</strong> {o.notes}</p>}
        </div>
        <dl className="grid min-w-[200px] grid-cols-2 gap-x-4 text-right">
          <dt className="text-left text-neutral-500">Subtotal</dt><dd>{formatCurrency(o.subtotal)}</dd>
          {o.discountAmount > 0 && (<><dt className="text-left text-neutral-500">Desconto</dt><dd>− {formatCurrency(o.discountAmount)}</dd></>)}
          {o.freight > 0 && (<><dt className="text-left text-neutral-500">Frete</dt><dd>{formatCurrency(o.freight)}</dd></>)}
          {o.hasInstallation && o.installationValue > 0 && (<><dt className="text-left text-neutral-500">Instalação</dt><dd>{formatCurrency(o.installationValue)}</dd></>)}
          <dt className="mt-1 border-t pt-1 text-left font-bold">Total</dt><dd className="mt-1 border-t pt-1 text-[14px] font-bold" style={{ color: t.primaryColor }}>{formatCurrency(o.total)}</dd>
        </dl>
      </div>
      <div className="grid grid-cols-2 gap-10 pt-12 text-center text-[11px] text-neutral-600">
        <div className="border-t pt-1">{t.company.companyName || t.companyName}</div>
        <div className="border-t pt-1">{o.customer.name}</div>
      </div>
    </PrintLayout>
  );
}
