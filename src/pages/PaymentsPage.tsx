import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Download,
  Eye,
  Plus,
  RotateCcw,
} from 'lucide-react';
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
import { useAuth } from '@/context/AuthContext';
import { useErp } from '@/context/ErpContext';
import { useToast } from '@/context/ToastContext';
import type {
  PaymentMethod,
  PaymentTransaction,
  PaymentTransactionStatus,
} from '@/types';
import { downloadCsv } from '@/utils/csvExport';
import { formatDate, formatDateTime, formatINR } from '@/utils/formatters';
import { deriveOrderPaymentStatus } from '@/utils/paymentStatus';
import { getOrderPaymentTotals } from '@/utils/phase4Validators';

const METHOD_OPTIONS: PaymentMethod[] = [
  'UPI',
  'Credit Card',
  'Debit Card',
  'Card',
  'Net Banking',
  'COD',
];

const PAYMENT_STATUS_OPTIONS: PaymentTransactionStatus[] = [
  'Pending',
  'Paid',
  'Failed',
  'Partially Refunded',
  'Refunded',
];

export function PaymentsPage() {
  const { state, actions } = useErp();
  const { session } = useAuth();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | PaymentTransactionStatus>(
    'ALL'
  );
  const [methodFilter, setMethodFilter] = useState<'ALL' | PaymentMethod>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Record Demo Payment modal
  const [recordOpen, setRecordOpen] = useState(false);
  const [recordError, setRecordError] = useState('');
  const [recordOrderId, setRecordOrderId] = useState('');
  const [recordMethod, setRecordMethod] = useState<PaymentMethod>('UPI');
  const [recordOutcome, setRecordOutcome] = useState<'Paid' | 'Failed' | 'Pending'>(
    'Paid'
  );
  const [recordAmount, setRecordAmount] = useState('');
  const [recordRef, setRecordRef] = useState('');
  const [recordDate, setRecordDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [recordFailureReason, setRecordFailureReason] = useState('');
  const [recordNotes, setRecordNotes] = useState('');

  // Refund modal
  const [refundTxId, setRefundTxId] = useState<string | null>(null);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [refundError, setRefundError] = useState('');

  // Details modal
  const [detailTxId, setDetailTxId] = useState<string | null>(null);

  const customerMap = useMemo(
    () => new Map(state.customers.map((c) => [c.id, c])),
    [state.customers]
  );

  const orderMap = useMemo(
    () => new Map(state.orders.map((o) => [o.id, o])),
    [state.orders]
  );

  const filteredPayments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.payments.filter((tx) => {
      if (statusFilter !== 'ALL' && tx.status !== statusFilter) return false;
      if (methodFilter !== 'ALL' && tx.method !== methodFilter) return false;
      if (dateFrom && tx.date < dateFrom) return false;
      if (dateTo && tx.date > dateTo) return false;
      if (!q) return true;
      const customer = customerMap.get(tx.customerId);
      return (
        tx.id.toLowerCase().includes(q) ||
        tx.transactionRef.toLowerCase().includes(q) ||
        tx.orderId.toLowerCase().includes(q) ||
        (customer?.name.toLowerCase().includes(q) ?? false)
      );
    });
  }, [state.payments, customerMap, search, statusFilter, methodFilter, dateFrom, dateTo]);

  const pagedPayments = filteredPayments.slice((page - 1) * pageSize, page * pageSize);

  const metrics = useMemo(() => {
    let grossCollected = 0;
    let totalRefunded = 0;
    let failedCount = 0;
    let failedAmount = 0;

    for (const tx of state.payments) {
      if (
        tx.status === 'Paid' ||
        tx.status === 'Partially Refunded' ||
        tx.status === 'Refunded'
      ) {
        grossCollected += tx.amount;
        totalRefunded += tx.refundedAmount;
      } else if (tx.status === 'Failed') {
        failedCount += 1;
        failedAmount += tx.amount;
      }
    }

    return {
      grossCollected,
      netCollected: Math.max(0, grossCollected - totalRefunded),
      totalRefunded,
      failedCount,
      failedAmount,
    };
  }, [state.payments]);

  const openRecordModal = () => {
    const defaultOrder =
      state.orders.find((o) => o.orderStatus !== 'Cancelled') ?? state.orders[0];
    const orderId = defaultOrder?.id ?? '';
    const totals = orderId ? getOrderPaymentTotals(orderId, state.payments) : null;
    const due = defaultOrder
      ? Math.max(0, defaultOrder.totalAmount - (totals?.netCollected ?? 0))
      : 0;
    setRecordOrderId(orderId);
    setRecordMethod(defaultOrder?.preferredPaymentMethod ?? 'UPI');
    setRecordOutcome('Paid');
    setRecordAmount(due > 0 ? String(due) : String(defaultOrder?.totalAmount ?? 0));
    setRecordRef('');
    setRecordDate(new Date().toISOString().slice(0, 10));
    setRecordFailureReason('');
    setRecordNotes('');
    setRecordError('');
    setRecordOpen(true);
  };

  const handleOrderSelectChange = (orderId: string) => {
    setRecordOrderId(orderId);
    const ord = orderMap.get(orderId);
    if (ord) {
      const totals = getOrderPaymentTotals(orderId, state.payments);
      const due = Math.max(0, ord.totalAmount - totals.netCollected);
      setRecordMethod(ord.preferredPaymentMethod);
      setRecordAmount(due > 0 ? String(due) : String(ord.totalAmount));
    }
  };

  const handleRecordPayment = () => {
    setRecordError('');
    const result = actions.recordPayment(
      {
        orderId: recordOrderId,
        method: recordMethod,
        outcome: recordOutcome,
        amount: Number(recordAmount),
        transactionRef: recordRef,
        failureReason: recordFailureReason,
        notes: recordNotes,
        date: recordDate,
      },
      session?.username ?? 'admin'
    );
    if (!result.ok || !result.data) {
      setRecordError(result.error ?? 'Failed to record payment attempt.');
      return;
    }
    showToast({
      type: result.data.status === 'Failed' ? 'warning' : 'success',
      title: `Demo Payment ${result.data.status}`,
      description: `${result.data.transactionRef} (${formatINR(result.data.amount)}) recorded for ${result.data.orderId}.`,
    });
    setRecordOpen(false);
  };

  const refundTx = useMemo(
    () => state.payments.find((p) => p.id === refundTxId) ?? null,
    [state.payments, refundTxId]
  );

  const detailTx = useMemo(
    () => state.payments.find((p) => p.id === detailTxId) ?? null,
    [state.payments, detailTxId]
  );

  const openRefundModal = (tx: PaymentTransaction) => {
    setRefundTxId(tx.id);
    const remaining = Math.max(0, tx.amount - tx.refundedAmount);
    setRefundAmount(String(remaining));
    setRefundReason('');
    setRefundError('');
  };

  const handleProcessRefund = () => {
    if (!refundTx) return;
    setRefundError('');
    const result = actions.processRefund(
      {
        paymentId: refundTx.id,
        amount: Number(refundAmount),
        reason: refundReason,
      },
      session?.username ?? 'admin'
    );
    if (!result.ok || !result.data) {
      setRefundError(result.error ?? 'Unable to process refund.');
      return;
    }
    showToast({
      type: 'success',
      title: 'Demo refund processed',
      description: `${result.data.id} updated to ${result.data.status}.`,
    });
    setRefundTxId(null);
  };

  const handleExportCsv = () => {
    downloadCsv(
      `payments-export-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Payment ID',
        'Transaction Ref',
        'Order ID',
        'Customer',
        'Method',
        'Amount (INR)',
        'Refunded (INR)',
        'Tx Status',
        'Order Payment Status',
        'Date',
      ],
      filteredPayments.map((tx) => [
        tx.id,
        tx.transactionRef,
        tx.orderId,
        customerMap.get(tx.customerId)?.name ?? tx.customerId,
        tx.method,
        tx.amount,
        tx.refundedAmount,
        tx.status,
        deriveOrderPaymentStatus(tx.orderId, state.payments),
        tx.date,
      ])
    );
    showToast({
      type: 'info',
      title: 'Payments CSV exported',
      description: `Exported ${filteredPayments.length} simulated transaction(s).`,
    });
  };

  const columns: DataColumn<PaymentTransaction>[] = [
    {
      key: 'id',
      header: 'Payment / Ref',
      sortable: true,
      sortValue: (tx) => tx.id,
      render: (tx) => (
        <div>
          <div className="font-mono text-xs font-semibold text-[#1E293B]">{tx.id}</div>
          <div className="font-mono text-[11px] text-[#64748B]">
            {tx.transactionRef}
          </div>
        </div>
      ),
    },
    {
      key: 'orderId',
      header: 'Order & Derived Status',
      sortable: true,
      sortValue: (tx) => tx.orderId,
      render: (tx) => (
        <div className="space-y-1">
          <div className="font-mono text-xs font-medium text-[#4355DB]">
            {tx.orderId}
          </div>
          <StatusBadge status={deriveOrderPaymentStatus(tx.orderId, state.payments)} />
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      render: (tx) => (
        <span className="text-xs font-medium text-[#1E293B]">
          {customerMap.get(tx.customerId)?.name ?? tx.customerId}
        </span>
      ),
    },
    {
      key: 'method',
      header: 'Method',
      render: (tx) => (
        <span className="inline-flex rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-[#334155]">
          {tx.method}
        </span>
      ),
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      sortable: true,
      sortValue: (tx) => tx.amount,
      render: (tx) => (
        <span className="font-semibold tabular-nums text-[#1E293B]">
          {formatINR(tx.amount)}
        </span>
      ),
    },
    {
      key: 'refundedAmount',
      header: 'Refunded',
      align: 'right',
      render: (tx) => (
        <span className="tabular-nums text-[#64748B]">
          {tx.refundedAmount > 0 ? formatINR(tx.refundedAmount) : '—'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (tx) => <StatusBadge status={tx.status} />,
    },
    {
      key: 'date',
      header: 'Date',
      sortable: true,
      sortValue: (tx) => tx.date,
      render: (tx) => (
        <span className="text-xs text-[#475569]">{formatDate(tx.date)}</span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (tx) => {
        const canRefund =
          (tx.status === 'Paid' || tx.status === 'Partially Refunded') &&
          tx.amount - tx.refundedAmount > 0;
        return (
          <div className="flex items-center justify-end gap-1.5">
            {canRefund ? (
              <Button
                size="sm"
                variant="outline"
                leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                onClick={() => openRefundModal(tx)}
              >
                Refund
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              leftIcon={<Eye className="h-3.5 w-3.5" />}
              onClick={() => setDetailTxId(tx.id)}
            >
              View
            </Button>
          </div>
        );
      },
    },
  ];

  return (
    <PageContainer>
      <PageHeader
        title="Payments"
        subtitle="Simulated payment attempts, COD tracking, derived order payment statuses, and traceable demo refunds (no live payment gateways)."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              leftIcon={<Download className="h-4 w-4" />}
              onClick={handleExportCsv}
            >
              Export CSV
            </Button>
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openRecordModal}>
              Record Demo Payment
            </Button>
          </div>
        }
      />

      {/* Demo notice */}
      <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 px-4 py-2.5 text-xs text-[#334155]">
        <strong className="font-semibold text-[#4355DB]">Simulated Ledger:</strong>{' '}
        Failed payment attempts are logged for audit visibility and never count toward
        collected revenue or refundable balance. Refunds require a prior Paid
        transaction.
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Collected Revenue (Net)"
          value={metrics.netCollected}
          prefix="₹"
          subtitle={`Gross settled: ${formatINR(metrics.grossCollected)}`}
          icon={<CheckCircle2 className="h-5 w-5" />}
          accent="emerald"
          highlight
        />
        <StatCard
          label="Gross Settled"
          value={metrics.grossCollected}
          prefix="₹"
          subtitle="Paid transactions only"
          icon={<CreditCard className="h-5 w-5" />}
          accent="blue"
        />
        <StatCard
          label="Total Demo Refunds"
          value={metrics.totalRefunded}
          prefix="₹"
          subtitle="Traceable refund entries"
          icon={<RotateCcw className="h-5 w-5" />}
          accent="amber"
        />
        <StatCard
          label="Failed Attempts"
          value={metrics.failedCount}
          subtitle={`${formatINR(metrics.failedAmount)} excluded from revenue`}
          icon={<AlertTriangle className="h-5 w-5" />}
          accent="navy"
        />
      </div>

      <SearchFilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search payment ID, ref, order ID, or customer..."
        showReset={Boolean(
          search || statusFilter !== 'ALL' || methodFilter !== 'ALL' || dateFrom || dateTo
        )}
        onReset={() => {
          setSearch('');
          setStatusFilter('ALL');
          setMethodFilter('ALL');
          setDateFrom('');
          setDateTo('');
          setPage(1);
        }}
        filters={
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-44">
              <Select
                aria-label="Filter by payment status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as 'ALL' | PaymentTransactionStatus);
                  setPage(1);
                }}
                options={[
                  { label: 'All Statuses', value: 'ALL' },
                  ...PAYMENT_STATUS_OPTIONS.map((st) => ({ label: st, value: st })),
                ]}
              />
            </div>
            <div className="w-40">
              <Select
                aria-label="Filter by payment method"
                value={methodFilter}
                onChange={(e) => {
                  setMethodFilter(e.target.value as 'ALL' | PaymentMethod);
                  setPage(1);
                }}
                options={[
                  { label: 'All Methods', value: 'ALL' },
                  ...METHOD_OPTIONS.map((m) => ({ label: m, value: m })),
                ]}
              />
            </div>
            <Input
              type="date"
              aria-label="Payments from date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              className="w-36"
            />
            <Input
              type="date"
              aria-label="Payments to date"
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
        data={pagedPayments}
        columns={columns}
        rowKey={(tx) => tx.id}
        emptyTitle="No payment transactions found"
        emptyDescription="Record a simulated payment attempt or adjust your search filters."
      />

      <Pagination
        page={page}
        pageSize={pageSize}
        totalItems={filteredPayments.length}
        onPageChange={setPage}
        onPageSizeChange={(sz) => {
          setPageSize(sz);
          setPage(1);
        }}
      />

      {/* Record Demo Payment Modal */}
      <Modal
        open={recordOpen}
        onClose={() => setRecordOpen(false)}
        title="Record Demo Payment Attempt"
        subtitle="Simulates Paid, Failed, or Pending COD entry without real financial processing."
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setRecordOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleRecordPayment}>Record Transaction</Button>
          </>
        }
      >
        <div className="space-y-4">
          {recordError ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {recordError}
            </div>
          ) : null}

          <FormField label="Order" required>
            <Select
              aria-label="Payment order"
              value={recordOrderId}
              onChange={(e) => handleOrderSelectChange(e.target.value)}
              options={state.orders.map((ord) => ({
                label: `${ord.id} — ${customerMap.get(ord.customerId)?.name ?? ord.customerId} (${formatINR(ord.totalAmount)}) [${ord.orderStatus}]`,
                value: ord.id,
              }))}
            />
          </FormField>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Payment Method" required>
              <Select
                aria-label="Payment method"
                value={recordMethod}
                onChange={(e) => setRecordMethod(e.target.value as PaymentMethod)}
                options={METHOD_OPTIONS.filter((m) => m !== 'Card').map((m) => ({
                  label: m,
                  value: m,
                }))}
              />
            </FormField>

            <FormField label="Simulated Outcome" required>
              <Select
                aria-label="Payment outcome"
                value={recordOutcome}
                onChange={(e) =>
                  setRecordOutcome(e.target.value as 'Paid' | 'Failed' | 'Pending')
                }
                options={[
                  { label: 'Paid (Successful)', value: 'Paid' },
                  { label: 'Failed Attempt', value: 'Failed' },
                  { label: 'Pending (COD / Verification)', value: 'Pending' },
                ]}
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Amount (INR ₹)" required>
              <Input
                type="number"
                min={1}
                step="0.01"
                aria-label="Payment amount"
                value={recordAmount}
                onChange={(e) => setRecordAmount(e.target.value)}
              />
            </FormField>
            <FormField label="Transaction Date" required>
              <Input
                type="date"
                aria-label="Payment date"
                value={recordDate}
                onChange={(e) => setRecordDate(e.target.value)}
              />
            </FormField>
          </div>

          <FormField label="Demo Transaction Reference (Optional)">
            <Input
              aria-label="Transaction reference"
              value={recordRef}
              onChange={(e) => setRecordRef(e.target.value)}
              placeholder="Auto-generated DEMO-* ref if left blank"
            />
          </FormField>

          {recordOutcome === 'Failed' ? (
            <FormField label="Demo Failure Reason" required>
              <Input
                aria-label="Failure reason"
                value={recordFailureReason}
                onChange={(e) => setRecordFailureReason(e.target.value)}
                placeholder="e.g. Simulated UPI timeout or bank decline"
              />
            </FormField>
          ) : null}

          <FormField label="Notes">
            <Input
              value={recordNotes}
              onChange={(e) => setRecordNotes(e.target.value)}
              placeholder="Optional settlement note..."
            />
          </FormField>
        </div>
      </Modal>

      {/* Refund Modal */}
      <Modal
        open={Boolean(refundTx)}
        onClose={() => setRefundTxId(null)}
        title={refundTx ? `Process Demo Refund — ${refundTx.id}` : 'Process Demo Refund'}
        subtitle={
          refundTx
            ? `Order ${refundTx.orderId} • Max refundable: ${formatINR(refundTx.amount - refundTx.refundedAmount)}`
            : undefined
        }
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setRefundTxId(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleProcessRefund}>
              Confirm Demo Refund
            </Button>
          </>
        }
      >
        {refundTx ? (
          <div className="space-y-3.5">
            {refundError ? (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {refundError}
              </div>
            ) : null}
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs">
              <div className="flex justify-between">
                <span className="text-[#64748B]">Original Paid Amount:</span>
                <span className="font-semibold text-[#1E293B]">
                  {formatINR(refundTx.amount)}
                </span>
              </div>
              <div className="mt-1 flex justify-between">
                <span className="text-[#64748B]">Already Refunded:</span>
                <span className="font-semibold text-[#1E293B]">
                  {formatINR(refundTx.refundedAmount)}
                </span>
              </div>
              <div className="mt-1 flex justify-between border-t border-slate-200 pt-1">
                <span className="text-[#64748B]">Remaining Refundable:</span>
                <span className="font-bold text-[#4355DB]">
                  {formatINR(refundTx.amount - refundTx.refundedAmount)}
                </span>
              </div>
            </div>

            <FormField label="Refund Amount (₹)" required>
              <Input
                type="number"
                min={1}
                step="0.01"
                aria-label="Refund amount"
                value={refundAmount}
                onChange={(e) => setRefundAmount(e.target.value)}
              />
            </FormField>

            <FormField label="Refund Reason" required>
              <Input
                aria-label="Refund reason"
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="e.g. Partial size return approved"
              />
            </FormField>
          </div>
        ) : null}
      </Modal>

      {/* Transaction Details & Refund History Modal */}
      <Modal
        open={Boolean(detailTx)}
        onClose={() => setDetailTxId(null)}
        title={detailTx ? `Transaction ${detailTx.id}` : 'Transaction Details'}
        subtitle={detailTx ? `${detailTx.transactionRef} • ${detailTx.method}` : undefined}
        size="md"
        footer={
          <Button variant="outline" onClick={() => setDetailTxId(null)}>
            Close
          </Button>
        }
      >
        {detailTx ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs">
              <div>
                <span className="text-[#64748B]">Order ID</span>
                <p className="mt-0.5 font-mono font-semibold text-[#1E293B]">
                  {detailTx.orderId}
                </p>
              </div>
              <div>
                <span className="text-[#64748B]">Derived Order Payment Status</span>
                <div className="mt-1">
                  <StatusBadge
                    status={deriveOrderPaymentStatus(detailTx.orderId, state.payments)}
                  />
                </div>
              </div>
              <div>
                <span className="text-[#64748B]">Amount</span>
                <p className="mt-0.5 font-semibold text-[#1E293B]">
                  {formatINR(detailTx.amount)}
                </p>
              </div>
              <div>
                <span className="text-[#64748B]">Transaction Status</span>
                <div className="mt-1">
                  <StatusBadge status={detailTx.status} />
                </div>
              </div>
            </div>

            {detailTx.failureReason ? (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                <span className="font-semibold">Failure Reason: </span>
                {detailTx.failureReason}
              </div>
            ) : null}

            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#475569]">
                Refund History ({detailTx.refundHistory.length})
              </h4>
              {detailTx.refundHistory.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#CBD5E1] p-3 text-xs text-[#64748B]">
                  No demo refunds processed against this transaction.
                </p>
              ) : (
                <div className="space-y-2">
                  {detailTx.refundHistory.map((ref) => (
                    <div
                      key={ref.id}
                      className="rounded-lg border border-[#E2E8F0] p-3 text-xs"
                    >
                      <div className="flex items-center justify-between font-semibold text-[#1E293B]">
                        <span>{ref.id}</span>
                        <span className="text-amber-700">{formatINR(ref.amount)}</span>
                      </div>
                      <p className="mt-1 text-[#475569]">{ref.reason}</p>
                      <p className="mt-1 text-[11px] text-[#64748B]">
                        By {ref.processedBy} • {formatDateTime(ref.processedAt)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Modal>
    </PageContainer>
  );
}
