import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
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
import type { RejectedStockRecord, ReturnRequest, ReturnStatus } from '@/types';
import { downloadCsv } from '@/utils/csvExport';
import { formatDate, formatDateTime } from '@/utils/formatters';
import {
  ALLOWED_RETURN_TRANSITIONS,
  getOrderItemReturnSummary,
} from '@/utils/phase4Validators';

const RETURN_STATUS_OPTIONS: ReturnStatus[] = [
  'Requested',
  'Approved',
  'Rejected',
  'Received',
  'Inspected',
  'Completed',
];

export function ReturnsPage() {
  const { state, actions } = useErp();
  const { session } = useAuth();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ReturnStatus>('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'Return' | 'Exchange'>('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Create return modal
  const [createOpen, setCreateOpen] = useState(false);
  const [createOrderId, setCreateOrderId] = useState('');
  const [createOrderItemId, setCreateOrderItemId] = useState('');
  const [createQty, setCreateQty] = useState('1');
  const [createType, setCreateType] = useState<'Return' | 'Exchange'>('Return');
  const [createReason, setCreateReason] = useState('');
  const [createDate, setCreateDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [createError, setCreateError] = useState('');

  // Inspection modal (Mandatory 3-Way)
  const [inspectReturnId, setInspectReturnId] = useState<string | null>(null);
  const [inspectWarehouseId, setInspectWarehouseId] = useState('');
  const [sellableQty, setSellableQty] = useState('0');
  const [damagedQty, setDamagedQty] = useState('0');
  const [rejectedQty, setRejectedQty] = useState('0');
  const [rejectedDisposition, setRejectedDisposition] =
    useState<RejectedStockRecord['disposition']>('Quarantined');
  const [inspectionNotes, setInspectionNotes] = useState('');
  const [inspectError, setInspectError] = useState('');

  // Detail modal
  const [detailReturnId, setDetailReturnId] = useState<string | null>(null);

  const customerMap = useMemo(
    () => new Map(state.customers.map((c) => [c.id, c])),
    [state.customers]
  );

  const warehouseMap = useMemo(
    () => new Map(state.warehouses.map((w) => [w.id, w])),
    [state.warehouses]
  );

  // Eligible orders have at least one item with remainingReturnableQty > 0
  const eligibleReturnOrders = useMemo(() => {
    return state.orders.filter(
      (o) =>
        o.orderStatus !== 'Cancelled' &&
        o.items.some(
          (it) => getOrderItemReturnSummary(it, state.returns).remainingReturnableQty > 0
        )
    );
  }, [state.orders, state.returns]);

  const filteredReturns = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.returns.filter((r) => {
      if (statusFilter !== 'ALL' && r.returnStatus !== statusFilter) return false;
      if (typeFilter !== 'ALL' && r.requestType !== typeFilter) return false;
      if (!q) return true;
      const customer = customerMap.get(r.customerId);
      return (
        r.id.toLowerCase().includes(q) ||
        r.orderId.toLowerCase().includes(q) ||
        r.sku.toLowerCase().includes(q) ||
        r.reason.toLowerCase().includes(q) ||
        (customer?.name.toLowerCase().includes(q) ?? false)
      );
    });
  }, [state.returns, customerMap, search, statusFilter, typeFilter]);

  const pagedReturns = filteredReturns.slice((page - 1) * pageSize, page * pageSize);

  const metrics = useMemo(() => {
    const total = state.returns.length;
    const awaiting = state.returns.filter((r) =>
      ['Requested', 'Approved', 'Received'].includes(r.returnStatus)
    ).length;
    const completed = state.returns.filter((r) => r.returnStatus === 'Completed').length;
    const totalRejectedUnits = state.rejectedStocks.reduce(
      (sum, rec) => sum + rec.quantity,
      0
    );
    return { total, awaiting, completed, totalRejectedUnits };
  }, [state.returns, state.rejectedStocks]);

  const selectedCreateOrder = useMemo(
    () => eligibleReturnOrders.find((o) => o.id === createOrderId) ?? null,
    [eligibleReturnOrders, createOrderId]
  );

  const initOrderForReturn = (orderId: string) => {
    setCreateOrderId(orderId);
    const ord = eligibleReturnOrders.find((o) => o.id === orderId);
    if (ord) {
      const firstItem =
        ord.items.find(
          (it) => getOrderItemReturnSummary(it, state.returns).remainingReturnableQty > 0
        ) ?? ord.items[0];
      setCreateOrderItemId(firstItem?.id ?? '');
      setCreateQty('1');
    } else {
      setCreateOrderItemId('');
    }
  };

  const openCreateModal = () => {
    const firstOrderId = eligibleReturnOrders[0]?.id ?? '';
    initOrderForReturn(firstOrderId);
    setCreateType('Return');
    setCreateReason('');
    setCreateDate(new Date().toISOString().slice(0, 10));
    setCreateError('');
    setCreateOpen(true);
  };

  const handleCreateReturn = () => {
    setCreateError('');
    const result = actions.createReturnRequest(
      {
        orderId: createOrderId,
        orderItemId: createOrderItemId,
        quantity: Number(createQty),
        requestType: createType,
        reason: createReason,
        requestDate: createDate,
      },
      session?.username ?? 'admin'
    );
    if (!result.ok || !result.data) {
      setCreateError(result.error ?? 'Failed to create return request.');
      return;
    }
    showToast({
      type: 'success',
      title: `${result.data.requestType} request created`,
      description: `${result.data.id} logged for ${result.data.sku} x${result.data.quantity}.`,
    });
    setCreateOpen(false);
    setDetailReturnId(result.data.id);
  };

  const inspectTarget = useMemo(
    () => state.returns.find((r) => r.id === inspectReturnId) ?? null,
    [state.returns, inspectReturnId]
  );

  const detailTarget = useMemo(
    () => state.returns.find((r) => r.id === detailReturnId) ?? null,
    [state.returns, detailReturnId]
  );

  const openInspectionModal = (ret: ReturnRequest) => {
    setInspectReturnId(ret.id);
    setInspectWarehouseId(
      ret.inspection?.warehouseId ||
        state.settings.inventory.defaultWarehouseId ||
        state.warehouses.find((w) => w.isDefault && w.status === 'Active')?.id ||
        state.warehouses.find((w) => w.status === 'Active')?.id ||
        ''
    );
    setSellableQty(String(ret.quantity));
    setDamagedQty('0');
    setRejectedQty('0');
    setRejectedDisposition('Quarantined');
    setInspectionNotes('');
    setInspectError('');
  };

  const handleCompleteInspection = () => {
    if (!inspectTarget) return;
    setInspectError('');
    const result = actions.completeReturnInspection(
      {
        returnId: inspectTarget.id,
        warehouseId: inspectWarehouseId,
        sellableQty: Number(sellableQty),
        damagedQty: Number(damagedQty),
        rejectedQty: Number(rejectedQty),
        rejectedDisposition: Number(rejectedQty) > 0 ? rejectedDisposition : undefined,
        inspectionNotes,
      },
      session?.username ?? 'admin'
    );
    if (!result.ok || !result.data) {
      setInspectError(result.error ?? 'Inspection validation failed.');
      return;
    }
    showToast({
      type: 'success',
      title: '3-way inspection completed',
      description: `${result.data.id} stock updated (Sellable ${result.data.inspection?.sellableQty ?? 0}, Damaged ${result.data.inspection?.damagedQty ?? 0}, Rejected ${result.data.inspection?.rejectedQty ?? 0}).`,
    });
    setInspectReturnId(null);
  };

  const handleLifecycleChange = (ret: ReturnRequest, nextStatus: ReturnStatus) => {
    const result = actions.updateReturnStatus(
      ret.id,
      nextStatus,
      '',
      session?.username ?? 'admin'
    );
    if (!result.ok) {
      showToast({
        type: 'error',
        title: 'Status update blocked',
        description: result.error,
      });
      return;
    }
    showToast({
      type: 'success',
      title: 'Return updated',
      description: `${ret.id} moved to ${nextStatus}.`,
    });
  };

  const handleExportCsv = () => {
    downloadCsv(
      `returns-export-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Return ID',
        'Order ID',
        'SKU',
        'Customer',
        'Type',
        'Quantity',
        'Return Status',
        'Refund Status',
        'Sellable Qty',
        'Damaged Qty',
        'Rejected Qty',
      ],
      filteredReturns.map((r) => [
        r.id,
        r.orderId,
        r.sku,
        customerMap.get(r.customerId)?.name ?? r.customerId,
        r.requestType,
        r.quantity,
        r.returnStatus,
        r.refundStatus,
        r.inspection?.sellableQty ?? 0,
        r.inspection?.damagedQty ?? 0,
        r.inspection?.rejectedQty ?? 0,
      ])
    );
    showToast({
      type: 'info',
      title: 'Returns CSV exported',
      description: `Exported ${filteredReturns.length} return/exchange request(s).`,
    });
  };

  const columns: DataColumn<ReturnRequest>[] = [
    {
      key: 'id',
      header: 'Return ID',
      sortable: true,
      sortValue: (r) => r.id,
      render: (r) => (
        <div>
          <div className="font-mono text-xs font-semibold text-[#1E293B]">{r.id}</div>
          <div className="text-[11px] text-[#64748B]">{r.requestType}</div>
        </div>
      ),
    },
    {
      key: 'orderId',
      header: 'Order / SKU',
      render: (r) => (
        <div>
          <div className="font-mono text-xs font-medium text-[#4355DB]">
            {r.orderId}
          </div>
          <div className="font-mono text-[11px] text-[#64748B]">{r.sku}</div>
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      render: (r) => (
        <span className="text-xs font-medium text-[#1E293B]">
          {customerMap.get(r.customerId)?.name ?? r.customerId}
        </span>
      ),
    },
    {
      key: 'quantity',
      header: 'Qty',
      align: 'right',
      render: (r) => (
        <span className="font-semibold tabular-nums text-[#1E293B]">{r.quantity}</span>
      ),
    },
    {
      key: 'inspection',
      header: '3-Way Split (S/D/R)',
      render: (r) =>
        r.inspection?.inventoryApplied ? (
          <span className="font-mono text-xs text-[#334155]">
            {r.inspection.sellableQty}S / {r.inspection.damagedQty}D /{' '}
            {r.inspection.rejectedQty}R
          </span>
        ) : (
          <span className="text-xs text-[#64748B]">Pending Inspection</span>
        ),
    },
    {
      key: 'returnStatus',
      header: 'Status',
      render: (r) => <StatusBadge status={r.returnStatus} />,
    },
    {
      key: 'requestDate',
      header: 'Requested',
      sortable: true,
      sortValue: (r) => r.requestDate,
      render: (r) => (
        <span className="text-xs text-[#475569]">{formatDate(r.requestDate)}</span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => {
        const canInspect =
          !r.inspection?.inventoryApplied &&
          (r.returnStatus === 'Received' || r.returnStatus === 'Approved');
        return (
          <div className="flex items-center justify-end gap-1.5">
            {canInspect ? (
              <Button
                size="sm"
                variant="outline"
                leftIcon={<ClipboardCheck className="h-3.5 w-3.5" />}
                onClick={() => openInspectionModal(r)}
              >
                Inspect
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              leftIcon={<Eye className="h-3.5 w-3.5" />}
              onClick={() => setDetailReturnId(r.id)}
            >
              View
            </Button>
          </div>
        );
      },
    },
  ];

  const inspectSum =
    (Number(sellableQty) || 0) +
    (Number(damagedQty) || 0) +
    (Number(rejectedQty) || 0);

  return (
    <PageContainer>
      <PageHeader
        title="Returns & Exchanges"
        subtitle="Return capacity enforcement against dispatched quantities and mandatory 3-way inspection (Sellable / Damaged / Rejected)."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              leftIcon={<Download className="h-4 w-4" />}
              onClick={handleExportCsv}
            >
              Export CSV
            </Button>
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openCreateModal}>
              Create Return / Exchange
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Requests"
          value={metrics.total}
          subtitle="Returns & exchanges"
          icon={<RotateCcw className="h-5 w-5" />}
          accent="blue"
        />
        <StatCard
          label="Awaiting Inspection"
          value={metrics.awaiting}
          subtitle="Requested / Approved / Received"
          icon={<ClipboardCheck className="h-5 w-5" />}
          accent="amber"
        />
        <StatCard
          label="Completed"
          value={metrics.completed}
          subtitle="Inspection & inventory applied"
          icon={<CheckCircle2 className="h-5 w-5" />}
          accent="emerald"
        />
        <StatCard
          label="Rejected Units (Excluded)"
          value={metrics.totalRejectedUnits}
          subtitle="Excluded from sellable/available stock"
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
        searchPlaceholder="Search return ID, order ID, SKU, customer, or reason..."
        showReset={Boolean(search || statusFilter !== 'ALL' || typeFilter !== 'ALL')}
        onReset={() => {
          setSearch('');
          setStatusFilter('ALL');
          setTypeFilter('ALL');
          setPage(1);
        }}
        filters={
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-40">
              <Select
                aria-label="Filter by return status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as 'ALL' | ReturnStatus);
                  setPage(1);
                }}
                options={[
                  { label: 'All Statuses', value: 'ALL' },
                  ...RETURN_STATUS_OPTIONS.map((st) => ({ label: st, value: st })),
                ]}
              />
            </div>
            <div className="w-36">
              <Select
                aria-label="Filter by request type"
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value as 'ALL' | 'Return' | 'Exchange');
                  setPage(1);
                }}
                options={[
                  { label: 'All Types', value: 'ALL' },
                  { label: 'Return', value: 'Return' },
                  { label: 'Exchange', value: 'Exchange' },
                ]}
              />
            </div>
          </div>
        }
      />

      <DataTable
        data={pagedReturns}
        columns={columns}
        rowKey={(r) => r.id}
        emptyTitle="No return or exchange requests found"
        emptyDescription="Create a return/exchange request against dispatched order units or adjust filters."
      />

      <Pagination
        page={page}
        pageSize={pageSize}
        totalItems={filteredReturns.length}
        onPageChange={setPage}
        onPageSizeChange={(sz) => {
          setPageSize(sz);
          setPage(1);
        }}
      />

      {/* Rejected Stock Ledger Summary */}
      <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-xs">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-[#1E293B]">
              Rejected Return Stock Ledger
            </h3>
            <p className="text-xs text-[#64748B]">
              Units graded Rejected during 3-way inspection. Never added to totalStock,
              reservedStock, damagedStock, or availableStock.
            </p>
          </div>
          <span className="rounded-full bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700">
            {state.rejectedStocks.length} record(s)
          </span>
        </div>

        {state.rejectedStocks.length === 0 ? (
          <p className="text-xs text-[#64748B]">No rejected units recorded yet.</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {state.rejectedStocks.map((rec) => (
              <div
                key={rec.id}
                className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-[#1E293B]">
                    {rec.id}
                  </span>
                  <StatusBadge status={rec.disposition} />
                </div>
                <div className="mt-1.5 font-mono text-[11px] text-[#475569]">
                  {rec.returnId} / {rec.orderId} • {rec.sku}
                </div>
                <div className="mt-2 flex items-center justify-between text-[#64748B]">
                  <span>
                    Qty:{' '}
                    <strong className="text-rose-700">{rec.quantity}</strong>
                  </span>
                  <span>
                    {warehouseMap.get(rec.warehouseId)?.name ?? rec.warehouseId}
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-[#64748B]">
                  {formatDateTime(rec.inspectedAt)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create Return / Exchange Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Return / Exchange Request"
        subtitle="Validates remaining returnable capacity: dispatchedQty minus completed & active returns."
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={eligibleReturnOrders.length === 0 || !createOrderItemId}
              onClick={handleCreateReturn}
            >
              Submit Request
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {createError ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {createError}
            </div>
          ) : null}

          {eligibleReturnOrders.length === 0 ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-800">
              No orders currently have remaining returnable dispatched units. Dispatch an
              order first.
            </div>
          ) : (
            <>
              <FormField label="Dispatched Order" required>
                <Select
                  aria-label="Return order"
                  value={createOrderId}
                  onChange={(e) => initOrderForReturn(e.target.value)}
                  options={eligibleReturnOrders.map((ord) => ({
                    label: `${ord.id} — ${customerMap.get(ord.customerId)?.name ?? ord.customerId}`,
                    value: ord.id,
                  }))}
                />
              </FormField>

              {selectedCreateOrder ? (
                <FormField label="Order Line Item" required>
                  <Select
                    aria-label="Return order item"
                    value={createOrderItemId}
                    onChange={(e) => setCreateOrderItemId(e.target.value)}
                    options={selectedCreateOrder.items.map((it) => {
                      const summary = getOrderItemReturnSummary(it, state.returns);
                      return {
                        label: `${it.sku} — ${it.productName} [Dispatched: ${summary.dispatchedQty}, Returnable: ${summary.remainingReturnableQty}]`,
                        value: it.id,
                        disabled: summary.remainingReturnableQty <= 0,
                      };
                    })}
                  />
                </FormField>
              ) : null}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <FormField label="Request Type" required>
                  <Select
                    aria-label="Request type"
                    value={createType}
                    onChange={(e) =>
                      setCreateType(e.target.value as 'Return' | 'Exchange')
                    }
                    options={[
                      { label: 'Return', value: 'Return' },
                      { label: 'Exchange', value: 'Exchange' },
                    ]}
                  />
                </FormField>
                <FormField label="Quantity" required>
                  <Input
                    type="number"
                    min={1}
                    step={1}
                    aria-label="Return quantity"
                    value={createQty}
                    onChange={(e) => setCreateQty(e.target.value)}
                  />
                </FormField>
                <FormField label="Request Date" required>
                  <Input
                    type="date"
                    aria-label="Return request date"
                    value={createDate}
                    onChange={(e) => setCreateDate(e.target.value)}
                  />
                </FormField>
              </div>

              <FormField label="Reason" required>
                <Input
                  aria-label="Return reason"
                  value={createReason}
                  onChange={(e) => setCreateReason(e.target.value)}
                  placeholder="e.g. Incorrect size / minor fabric defect"
                />
              </FormField>
            </>
          )}
        </div>
      </Modal>

      {/* Mandatory 3-Way Inspection Modal */}
      <Modal
        open={Boolean(inspectTarget)}
        onClose={() => setInspectReturnId(null)}
        title={
          inspectTarget
            ? `3-Way Return Inspection — ${inspectTarget.id}`
            : '3-Way Return Inspection'
        }
        subtitle={
          inspectTarget
            ? `${inspectTarget.sku} • Must allocate exact total of ${inspectTarget.quantity} unit(s)`
            : undefined
        }
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setInspectReturnId(null)}>
              Cancel
            </Button>
            <Button onClick={handleCompleteInspection}>
              Complete Inspection &amp; Apply Stock
            </Button>
          </>
        }
      >
        {inspectTarget ? (
          <div className="space-y-4">
            {inspectError ? (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {inspectError}
              </div>
            ) : null}

            <FormField label="Receiving Inspection Warehouse" required>
              <Select
                aria-label="Inspection warehouse"
                value={inspectWarehouseId}
                onChange={(e) => setInspectWarehouseId(e.target.value)}
                options={state.warehouses
                  .filter((w) => w.status === 'Active')
                  .map((w) => ({ label: `${w.name} (${w.code})`, value: w.id }))}
              />
            </FormField>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <FormField
                label="Sellable Qty"
                hint="Restocked to Available & Total"
              >
                <Input
                  type="number"
                  min={0}
                  step={1}
                  aria-label="Sellable quantity"
                  value={sellableQty}
                  onChange={(e) => setSellableQty(e.target.value)}
                />
              </FormField>
              <FormField
                label="Damaged Qty"
                hint="Adds Total & Damaged only"
              >
                <Input
                  type="number"
                  min={0}
                  step={1}
                  aria-label="Damaged quantity"
                  value={damagedQty}
                  onChange={(e) => setDamagedQty(e.target.value)}
                />
              </FormField>
              <FormField label="Rejected Qty" hint="Excluded from all stock">
                <Input
                  type="number"
                  min={0}
                  step={1}
                  aria-label="Rejected quantity"
                  value={rejectedQty}
                  onChange={(e) => setRejectedQty(e.target.value)}
                />
              </FormField>
            </div>

            <div
              className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                inspectSum === inspectTarget.quantity
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
              }`}
            >
              Allocated Total: {inspectSum} / {inspectTarget.quantity} unit(s)
              {inspectSum === inspectTarget.quantity
                ? ' (Exact match ready to commit)'
                : ' — Sellable + Damaged + Rejected must equal return quantity'}
            </div>

            {Number(rejectedQty) > 0 ? (
              <FormField label="Rejected Stock Disposition" required>
                <Select
                  aria-label="Rejected stock disposition"
                  value={rejectedDisposition}
                  onChange={(e) =>
                    setRejectedDisposition(
                      e.target.value as RejectedStockRecord['disposition']
                    )
                  }
                  options={[
                    { label: 'Quarantined', value: 'Quarantined' },
                    { label: 'Scrapped', value: 'Scrapped' },
                    { label: 'Returned to Vendor', value: 'Returned to Vendor' },
                  ]}
                />
              </FormField>
            ) : null}

            <FormField label="Inspection Notes">
              <Input
                aria-label="Inspection notes"
                value={inspectionNotes}
                onChange={(e) => setInspectionNotes(e.target.value)}
                placeholder="e.g. Packaging intact on sellable units; tag missing on rejected unit"
              />
            </FormField>
          </div>
        ) : null}
      </Modal>

      {/* Return Detail & Lifecycle Modal */}
      <Modal
        open={Boolean(detailTarget)}
        onClose={() => setDetailReturnId(null)}
        title={detailTarget ? `Return Details — ${detailTarget.id}` : 'Return Details'}
        subtitle={
          detailTarget
            ? `Order ${detailTarget.orderId} • ${detailTarget.sku} (Qty: ${detailTarget.quantity})`
            : undefined
        }
        size="md"
        footer={
          <Button variant="outline" onClick={() => setDetailReturnId(null)}>
            Close
          </Button>
        }
      >
        {detailTarget ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs">
              <div>
                <span className="text-[#64748B]">Customer</span>
                <p className="mt-0.5 font-medium text-[#1E293B]">
                  {customerMap.get(detailTarget.customerId)?.name ??
                    detailTarget.customerId}
                </p>
              </div>
              <div>
                <span className="text-[#64748B]">Status</span>
                <div className="mt-1">
                  <StatusBadge status={detailTarget.returnStatus} />
                </div>
              </div>
              <div>
                <span className="text-[#64748B]">Reason</span>
                <p className="mt-0.5 text-[#1E293B]">{detailTarget.reason}</p>
              </div>
              <div>
                <span className="text-[#64748B]">Inventory Applied Lock</span>
                <p className="mt-0.5 font-semibold text-[#1E293B]">
                  {detailTarget.inspection?.inventoryApplied
                    ? 'Locked (Applied)'
                    : 'Not Yet Applied'}
                </p>
              </div>
            </div>

            {detailTarget.inspection?.inventoryApplied ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3.5 text-xs">
                <p className="font-semibold text-emerald-900">
                  3-Way Inspection Breakdown
                </p>
                <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded bg-white p-2">
                    <div className="text-[11px] text-[#64748B]">Sellable</div>
                    <div className="text-base font-bold text-emerald-700">
                      {detailTarget.inspection.sellableQty}
                    </div>
                  </div>
                  <div className="rounded bg-white p-2">
                    <div className="text-[11px] text-[#64748B]">Damaged</div>
                    <div className="text-base font-bold text-amber-700">
                      {detailTarget.inspection.damagedQty}
                    </div>
                  </div>
                  <div className="rounded bg-white p-2">
                    <div className="text-[11px] text-[#64748B]">Rejected</div>
                    <div className="text-base font-bold text-rose-700">
                      {detailTarget.inspection.rejectedQty}
                    </div>
                  </div>
                </div>
                <p className="mt-2 text-[#334155]">
                  Notes: {detailTarget.inspection.inspectionNotes}
                </p>
              </div>
            ) : null}

            {/* Lifecycle transitions */}
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#E2E8F0] p-3">
              <span className="text-xs font-semibold text-[#475569]">Actions:</span>
              {(ALLOWED_RETURN_TRANSITIONS[detailTarget.returnStatus] ?? [])
                .filter((st) => st !== 'Inspected' && st !== 'Completed')
                .map((nextSt) => (
                  <Button
                    key={nextSt}
                    size="sm"
                    variant={nextSt === 'Rejected' ? 'danger' : 'outline'}
                    onClick={() => handleLifecycleChange(detailTarget, nextSt)}
                  >
                    Mark {nextSt}
                  </Button>
                ))}
              {!detailTarget.inspection?.inventoryApplied &&
              (detailTarget.returnStatus === 'Approved' ||
                detailTarget.returnStatus === 'Received') ? (
                <Button
                  size="sm"
                  onClick={() => {
                    const target = detailTarget;
                    setDetailReturnId(null);
                    openInspectionModal(target);
                  }}
                >
                  Open 3-Way Inspection
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </Modal>
    </PageContainer>
  );
}
