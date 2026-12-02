import type { Invoice, OrderPaymentStatus } from '@/types';
import { formatDate, formatINR } from '@/utils/formatters';
import { StatusBadge } from '@/components/common';

interface InvoicePreviewProps {
  invoice: Invoice;
  paymentStatus?: OrderPaymentStatus;
}

export function InvoicePreview({ invoice, paymentStatus }: InvoicePreviewProps) {
  return (
    <div
      id="commercial-invoice-printable"
      className="rounded-xl border border-[#CBD5E1] bg-white p-6 text-slate-800 shadow-sm print:border-none print:p-0 print:shadow-none"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="inline-block rounded bg-[#4355DB]/10 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wider text-[#4355DB]">
            Commercial Invoice (Demo • Non-GST)
          </span>
          <h2 className="mt-2 text-2xl font-bold text-slate-900">
            {invoice.invoiceNumber}
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Order Reference: <span className="font-semibold text-slate-700">{invoice.orderId}</span>
          </p>
        </div>

        <div className="text-right">
          <div className="flex items-center justify-end gap-2">
            <StatusBadge status={invoice.status} />
            {paymentStatus ? <StatusBadge status={paymentStatus} /> : null}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Invoice Date:{' '}
            <span className="font-medium text-slate-800">
              {formatDate(invoice.invoiceDate)}
            </span>
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Currency: <span className="font-medium text-slate-800">INR (₹)</span>
          </p>
        </div>
      </div>

      {/* Parties */}
      <div className="mt-5 grid grid-cols-1 gap-4 rounded-lg bg-slate-50 p-4 sm:grid-cols-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Issued By (Seller)
          </p>
          <p className="mt-1 text-sm font-semibold text-slate-900">
            {invoice.sellerInfo.companyName}
          </p>
          <p className="mt-0.5 text-xs text-slate-600">{invoice.sellerInfo.address}</p>
          <p className="mt-1 text-xs text-slate-600">
            {invoice.sellerInfo.phone} • {invoice.sellerInfo.email}
          </p>
        </div>

        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Billed To (Customer)
          </p>
          <p className="mt-1 text-sm font-semibold text-slate-900">
            {invoice.buyerInfo.name}
          </p>
          <p className="mt-0.5 text-xs text-slate-600">{invoice.buyerInfo.address}</p>
          <p className="mt-1 text-xs text-slate-600">
            {invoice.buyerInfo.phone} • {invoice.buyerInfo.email}
          </p>
        </div>
      </div>

      {/* Line items */}
      <div className="mt-5 overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <th className="px-3 py-2.5 font-semibold">#</th>
              <th className="px-3 py-2.5 font-semibold">Product &amp; Variant</th>
              <th className="px-3 py-2.5 font-semibold">SKU</th>
              <th className="px-3 py-2.5 text-right font-semibold">Qty</th>
              <th className="px-3 py-2.5 text-right font-semibold">Unit Price</th>
              <th className="px-3 py-2.5 text-right font-semibold">Discount</th>
              <th className="px-3 py-2.5 text-right font-semibold">Line Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {invoice.items.map((item, idx) => (
              <tr key={`${item.variantId}-${idx}`}>
                <td className="px-3 py-2.5 text-slate-500">{idx + 1}</td>
                <td className="px-3 py-2.5 font-medium text-slate-900">
                  {item.productName}
                </td>
                <td className="px-3 py-2.5 font-mono text-[11px] text-slate-600">
                  {item.sku}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums">{item.quantity}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">
                  {formatINR(item.unitPrice)}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums text-emerald-700">
                  {item.discountAmount > 0 ? `- ${formatINR(item.discountAmount)}` : '—'}
                </td>
                <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-slate-900">
                  {formatINR(item.lineTotal)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Totals */}
      <div className="mt-5 flex flex-col items-end border-t border-slate-200 pt-4">
        <div className="w-full max-w-xs space-y-1.5 text-xs">
          <div className="flex justify-between text-slate-600">
            <span>Subtotal</span>
            <span className="tabular-nums font-medium">{formatINR(invoice.subtotal)}</span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>Discount Total</span>
            <span className="tabular-nums font-medium text-emerald-700">
              - {formatINR(invoice.discountTotal)}
            </span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>Shipping Fee</span>
            <span className="tabular-nums font-medium">{formatINR(invoice.shippingFee)}</span>
          </div>
          <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-900">
            <span>Total Commercial Amount</span>
            <span className="tabular-nums text-[#4355DB]">
              {formatINR(invoice.totalAmount)}
            </span>
          </div>
        </div>
      </div>

      {/* Notes */}
      <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
        <span className="font-semibold text-slate-700">Notes: </span>
        {invoice.notes ?? 'Simulated commercial invoice for Textile ERP demonstration.'}
      </div>
    </div>
  );
}
