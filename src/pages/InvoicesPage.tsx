import { useMemo, useState } from 'react';
import { Ban, Download, Eye, FileText, Plus, Printer } from 'lucide-react';
import {
  Button,
  DataTable,
  FormField,
  Input,
  Modal,
  PageContainer,
  PageHeader,
  Pagination,
  SearchFilterBar,
  Select,
  StatCard,
  StatusBadge,
  type DataColumn,
} from '@/components/common';
import { InvoicePreview } from '@/components/domain/InvoicePreview';
import { useAuth } from '@/context/AuthContext';
import { useErp } from '@/context/ErpContext';
import { useToast } from '@/context/ToastContext';
import type { Invoice, InvoiceStatus } from '@/types';
import { downloadCsv } from '@/utils/csvExport';
import { formatDate, formatINR } from '@/utils/formatters';
import { deriveOrderPaymentStatus } from '@/utils/paymentStatus';
import { downloadCommercialInvoicePdf } from '@/utils/pdfInvoice';

export function InvoicesPage() {
  const { state, actions } = useErp();
  const { session } = useAuth();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | InvoiceStatus>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Generate invoice modal
  const [generateOpen, setGenerateOpen] = useState(false);
  const [generateOrderId, setGenerateOrderId] = useState('');
  const [generateDate, setGenerateDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [generateNotes, setGenerateNotes] = useState('');
  const [generateError, setGenerateError] = useState('');

  // Preview modal
  const [previewInvoiceId, setPreviewInvoiceId] = useState<string | null>(null);

  // Cancel invoice modal
  const [cancelTargetId, setCancelTargetId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const eligibleOrders = useMemo(() => {
    const activeInvoicedOrderIds = new Set(
      state.invoices
        .filter((inv) => inv.status !== 'Cancelled')
        .map((inv) => inv.orderId)
    );
    return state.orders.filter(
      (o) =>
        o.orderStatus !== 'Cancelled' &&
        !activeInvoicedOrderIds.has(o.id) &&
        !o.invoiceId
    );
  }, [state.orders, state.invoices]);

  const customerMap = useMemo(
    () => new Map(state.customers.map((c) => [c.id, c])),
    [state.customers]
  );

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.invoices.filter((inv) => {
      if (statusFilter !== 'ALL' && inv.status !== statusFilter) return false;
      if (dateFrom && inv.invoiceDate < dateFrom) return false;
      if (dateTo && inv.invoiceDate > dateTo) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.orderId.toLowerCase().includes(q) ||
        inv.buyerInfo.name.toLowerCase().includes(q)
      );
    });
  }, [state.invoices, search, statusFilter, dateFrom, dateTo]);

  const pagedInvoices = filteredInvoices.slice((page - 1) * pageSize, page * pageSize);

  const metrics = useMemo(() => {
    const total = state.invoices.length;
    const issued = state.invoices.filter((i) => i.status === 'Issued');
    const cancelled = state.invoices.filter((i) => i.status === 'Cancelled').length;
    const issuedValue = issued.reduce((sum, i) => sum + i.totalAmount, 0);
    return {
      total,
      issuedCount: issued.length,
      cancelled,
      issuedValue,
    };
  }, [state.invoices]);

  const openGenerateModal = () => {
    setGenerateOrderId(eligibleOrders[0]?.id ?? '');
    setGenerateDate(new Date().toISOString().slice(0, 10));
    setGenerateNotes(
      state.settings.invoice.footerNote || 'Commercial invoice (non-GST demo template).'
    );
    setGenerateError('');
    setGenerateOpen(true);
  };

  const handleGenerateInvoice = () => {
    setGenerateError('');
    const result = actions.generateInvoice(
      generateOrderId,
      generateDate,
      generateNotes,
      session?.username ?? 'admin'
    );
    if (!result.ok || !result.data) {
      setGenerateError(result.error ?? 'Unable to generate invoice.');
      return;
    }
    showToast({
      type: 'success',
      title: 'Commercial invoice issued',
      description: `${result.data.invoiceNumber} issued for order ${result.data.orderId}.`,
    });
    setGenerateOpen(false);
    setPreviewInvoiceId(result.data.id);
  };

  const handleConfirmCancelInvoice = () => {
    if (!cancelTargetId) return;
    const result = actions.cancelInvoice(
      cancelTargetId,
      cancelReason || 'Administrative cancellation',
      session?.username ?? 'admin'
    );
    if (!result.ok || !result.data) {
      showToast({
        type: 'error',
        title: 'Cannot cancel invoice',
        description: result.error,
      });
      return;
    }
    showToast({
      type: 'info',
      title: 'Invoice cancelled',
      description: `${result.data.invoiceNumber} marked Cancelled (payment records remain independent).`,
    });
    setCancelTargetId(null);
    setCancelReason('');
  };

  const handleExportCsv = () => {
    downloadCsv(
      `invoices-export-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Invoice Number',
        'Order ID',
        'Buyer Name',
        'Invoice Date',
        'Subtotal (INR)',
        'Discount (INR)',
        'Shipping (INR)',
        'Total Amount (INR)',
        'Invoice Status',
        'Derived Payment Status',
      ],
      filteredInvoices.map((inv) => [
        inv.invoiceNumber,
        inv.orderId,
        inv.buyerInfo.name,
        inv.invoiceDate,
        inv.subtotal,
        inv.discountTotal,
        inv.shippingFee,
        inv.totalAmount,
        inv.status,
        deriveOrderPaymentStatus(inv.orderId, state.payments),
      ])
    );
    showToast({
      type: 'info',
      title: 'Invoices CSV exported',
      description: `Exported ${filteredInvoices.length} commercial invoice(s).`,
    });
  };

  const previewInvoice = useMemo(
    () => state.invoices.find((inv) => inv.id === previewInvoiceId) ?? null,
    [state.invoices, previewInvoiceId]
  );

  const selectedOrderForInvoice = useMemo(
    () => state.orders.find((o) => o.id === generateOrderId) ?? null,
    [state.orders, generateOrderId]
  );

  const columns: DataColumn<Invoice>[] = [
    {
      key: 'invoiceNumber',
      header: 'Invoice #',
      sortable: true,
      sortValue: (inv) => inv.invoiceNumber,
      render: (inv) => (
        <div>
          <div className="font-mono text-xs font-semibold text-[#1E293B]">
            {inv.invoiceNumber}
          </div>
          <div className="text-[11px] text-[#64748B]">Non-GST Commercial</div>
        </div>
      ),
    },
    {
      key: 'orderId',
      header: 'Order ID',
      sortable: true,
      sortValue: (inv) => inv.orderId,
      render: (inv) => (
        <span className="font-mono text-xs font-medium text-[#4355DB]">
          {inv.orderId}
        </span>
      ),
    },
    {
      key: 'buyer',
      header: 'Customer',
      sortable: true,
      sortValue: (inv) => inv.buyerInfo.name,
      render: (inv) => (
        <div>
          <div className="font-medium text-[#1E293B]">{inv.buyerInfo.name}</div>
          <div className="text-xs text-[#64748B]">{inv.buyerInfo.phone}</div>
        </div>
      ),
    },
    {
      key: 'invoiceDate',
      header: 'Invoice Date',
      sortable: true,
      sortValue: (inv) => inv.invoiceDate,
      render: (inv) => (
        <span className="text-xs text-[#334155]">{formatDate(inv.invoiceDate)}</span>
      ),
    },
    {
      key: 'totalAmount',
      header: 'Total Amount',
      align: 'right',
      sortable: true,
      sortValue: (inv) => inv.totalAmount,
      render: (inv) => (
        <span className="font-semibold tabular-nums text-[#1E293B]">
          {formatINR(inv.totalAmount)}
        </span>
      ),
    },
    {
      key: 'paymentStatus',
      header: 'Payment Status',
      render: (inv) => (
        <StatusBadge status={deriveOrderPaymentStatus(inv.orderId, state.payments)} />
      ),
    },
    {
      key: 'status',
      header: 'Invoice Status',
      render: (inv) => <StatusBadge status={inv.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (inv) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button
            size="sm"
            variant="ghost"
            leftIcon={<Eye className="h-3.5 w-3.5" />}
            onClick={() => setPreviewInvoiceId(inv.id)}
          >
            Preview
          </Button>
          <Button
            size="sm"
            variant="outline"
            leftIcon={<Download className="h-3.5 w-3.5" />}
            onClick={() => {
              downloadCommercialInvoicePdf(
                inv,
                deriveOrderPaymentStatus(inv.orderId, state.payments)
              );
              showToast({
                type: 'success',
                title: 'PDF Downloaded',
                description: `${inv.invoiceNumber}.pdf saved.`,
              });
            }}
          >
            PDF
          </Button>
          {inv.status === 'Issued' ? (
            <Button
              size="sm"
              variant="ghost"
              title="Cancel commercial invoice"
              onClick={() => {
                setCancelTargetId(inv.id);
                setCancelReason('');
              }}
            >
              <Ban className="h-3.5 w-3.5 text-red-500" />
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <PageContainer>
      <PageHeader
        title="Invoices"
        subtitle="Explicit non-GST commercial invoice generation, print-ready preview, and client-side PDF export (independent of payment status)."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              leftIcon={<Download className="h-4 w-4" />}
              onClick={handleExportCsv}
            >
              Export CSV
            </Button>
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openGenerateModal}>
              Generate Invoice
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Invoices"
          value={metrics.total}
          subtitle="Commercial demo documents"
          icon={<FileText className="h-5 w-5" />}
          accent="blue"
        />
        <StatCard
          label="Issued Invoices"
          value={metrics.issuedCount}
          subtitle="Active issued documents"
          icon={<FileText className="h-5 w-5" />}
          accent="emerald"
        />
        <StatCard
          label="Issued Invoice Value"
          value={metrics.issuedValue}
          prefix="₹"
          subtitle="Total commercial value"
          icon={<FileText className="h-5 w-5" />}
          accent="navy"
          highlight
        />
        <StatCard
          label="Cancelled Invoices"
          value={metrics.cancelled}
          subtitle="Voided commercial invoices"
          icon={<Ban className="h-5 w-5" />}
          accent="amber"
        />
      </div>

      <SearchFilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search invoice number, order ID, or buyer..."
        showReset={Boolean(search || statusFilter !== 'ALL' || dateFrom || dateTo)}
        onReset={() => {
          setSearch('');
          setStatusFilter('ALL');
          setDateFrom('');
          setDateTo('');
          setPage(1);
        }}
        filters={
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-40">
              <Select
                aria-label="Filter by invoice status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as 'ALL' | InvoiceStatus);
                  setPage(1);
                }}
                options={[
                  { label: 'All Statuses', value: 'ALL' },
                  { label: 'Issued', value: 'Issued' },
                  { label: 'Cancelled', value: 'Cancelled' },
                ]}
              />
            </div>
            <Input
              type="date"
              aria-label="Invoices from date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              className="w-36"
            />
            <Input
              type="date"
              aria-label="Invoices to date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              className="w-36"
            />
          </div>
        }
      />

      <DataTable
        data={pagedInvoices}
        columns={columns}
        rowKey={(inv) => inv.id}
        emptyTitle="No commercial invoices found"
        emptyDescription="Generate a commercial invoice for an existing order or clear filters."
      />

      <Pagination
        page={page}
        pageSize={pageSize}
        totalItems={filteredInvoices.length}
        onPageChange={setPage}
        onPageSizeChange={(sz) => {
          setPageSize(sz);
          setPage(1);
        }}
      />

      {/* Generate Invoice Modal */}
      <Modal
        open={generateOpen}
        onClose={() => setGenerateOpen(false)}
        title="Generate Commercial Invoice"
        subtitle="Non-GST commercial invoice matching order line items and totals. Blocks duplicates per order."
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setGenerateOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={eligibleOrders.length === 0 || !generateOrderId}
              onClick={handleGenerateInvoice}
            >
              Issue Commercial Invoice
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {generateError ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {generateError}
            </div>
          ) : null}

          {eligibleOrders.length === 0 ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-800">
              All non-cancelled orders currently already have an invoice issued. Create a
              new order first to generate another commercial invoice.
            </div>
          ) : (
            <>
              <FormField label="Select Order Without Invoice" required>
                <Select
                  aria-label="Select order for invoice"
                  value={generateOrderId}
                  onChange={(e) => setGenerateOrderId(e.target.value)}
                  options={eligibleOrders.map((ord) => ({
                    label: `${ord.id} — ${customerMap.get(ord.customerId)?.name ?? ord.customerId} (${formatINR(ord.totalAmount)})`,
                    value: ord.id,
                  }))}
                />
              </FormField>

              {selectedOrderForInvoice ? (
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">Subtotal:</span>
                    <span>{formatINR(selectedOrderForInvoice.subtotal)}</span>
                  </div>
                  <div className="mt-1 flex justify-between">
                    <span className="text-[#64748B]">Discount Total:</span>
                    <span>- {formatINR(selectedOrderForInvoice.discountAmount)}</span>
                  </div>
                  <div className="mt-1 flex justify-between">
                    <span className="text-[#64748B]">Shipping Fee:</span>
                    <span>{formatINR(selectedOrderForInvoice.shippingFee)}</span>
                  </div>
                  <div className="mt-1.5 flex justify-between border-t border-slate-200 pt-1.5 font-bold text-[#1E293B]">
                    <span>Commercial Total:</span>
                    <span>{formatINR(selectedOrderForInvoice.totalAmount)}</span>
                  </div>
                </div>
              ) : null}

              <FormField label="Invoice Date" required>
                <Input
                  type="date"
                  aria-label="Invoice date"
                  value={generateDate}
                  onChange={(e) => setGenerateDate(e.target.value)}
                />
              </FormField>

              <FormField label="Commercial Footer Notes">
                <Input
                  value={generateNotes}
                  onChange={(e) => setGenerateNotes(e.target.value)}
                />
              </FormField>
            </>
          )}
        </div>
      </Modal>

      {/* Preview Modal */}
      <Modal
        open={Boolean(previewInvoice)}
        onClose={() => setPreviewInvoiceId(null)}
        title={
          previewInvoice
            ? `Commercial Invoice Preview — ${previewInvoice.invoiceNumber}`
            : 'Invoice Preview'
        }
        size="xl"
        footer={
          previewInvoice ? (
            <>
              <Button
                variant="outline"
                leftIcon={<Printer className="h-4 w-4" />}
                onClick={() => window.print()}
              >
                Print Invoice
              </Button>
              <Button
                leftIcon={<Download className="h-4 w-4" />}
                onClick={() => {
                  downloadCommercialInvoicePdf(
                    previewInvoice,
                    deriveOrderPaymentStatus(previewInvoice.orderId, state.payments)
                  );
                  showToast({
                    type: 'success',
                    title: 'PDF Downloaded',
                    description: `${previewInvoice.invoiceNumber}.pdf generated cleanly.`,
                  });
                }}
              >
                Download PDF
              </Button>
              <Button variant="outline" onClick={() => setPreviewInvoiceId(null)}>
                Close
              </Button>
            </>
          ) : null
        }
      >
        {previewInvoice ? (
          <InvoicePreview
            invoice={previewInvoice}
            paymentStatus={deriveOrderPaymentStatus(
              previewInvoice.orderId,
              state.payments
            )}
          />
        ) : null}
      </Modal>

      {/* Cancel Invoice Modal */}
      <Modal
        open={Boolean(cancelTargetId)}
        onClose={() => setCancelTargetId(null)}
        title="Cancel Commercial Invoice"
        subtitle="Cancelling an invoice does not alter or refund order payment transactions."
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setCancelTargetId(null)}>
              Keep Issued
            </Button>
            <Button variant="danger" onClick={handleConfirmCancelInvoice}>
              Cancel Invoice
            </Button>
          </>
        }
      >
        <FormField label="Cancellation Note">
          <Input
            aria-label="Invoice cancellation reason"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="e.g. Re-issued billing details"
          />
        </FormField>
      </Modal>
    </PageContainer>
  );
}
