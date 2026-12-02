import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  MapPin,
  Plus,
  Truck,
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
import type { Shipment, ShipmentStatus } from '@/types';
import { downloadCsv } from '@/utils/csvExport';
import { formatDate, formatDateTime } from '@/utils/formatters';
import { ALLOWED_SHIPMENT_TRANSITIONS } from '@/utils/phase4Validators';

const SHIPMENT_STATUS_OPTIONS: ShipmentStatus[] = [
  'Pending',
  'Ready for Dispatch',
  'Awaiting Dispatch',
  'Packed',
  'Dispatched',
  'Shipped',
  'In Transit',
  'Out for Delivery',
  'Delivered',
  'Delivery Failed',
  'Returned to Sender',
];

const DEMO_COURIERS = [
  'BlueDart Air (Demo)',
  'Delhivery Surface (Demo)',
  'DTDC Express (Demo)',
  'Xpressbees Cargo (Demo)',
];

export function ShippingPage() {
  const { state, actions } = useErp();
  const { session } = useAuth();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ShipmentStatus>('ALL');
  const [courierFilter, setCourierFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Dispatch modal
  const [dispatchOpen, setDispatchOpen] = useState(false);
  const [dispatchOrderId, setDispatchOrderId] = useState('');
  const [dispatchWarehouseId, setDispatchWarehouseId] = useState('');
  const [courierPartner, setCourierPartner] = useState(DEMO_COURIERS[0]);
  const [trackingNumber, setTrackingNumber] = useState('');
  const [dispatchDate, setDispatchDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [expectedDelivery, setExpectedDelivery] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 4);
    return d.toISOString().slice(0, 10);
  });
  const [initialStatus, setInitialStatus] = useState<'Dispatched' | 'Shipped'>(
    'Dispatched'
  );
  const [dispatchNotes, setDispatchNotes] = useState('');
  const [lineQtys, setLineQtys] = useState<Record<string, number>>({});
  const [dispatchError, setDispatchError] = useState('');

  // Detail / Status update modal
  const [detailShipmentId, setDetailShipmentId] = useState<string | null>(null);
  const [nextStatusChoice, setNextStatusChoice] = useState<ShipmentStatus | ''>('');
  const [eventLocation, setEventLocation] = useState('');
  const [eventDescription, setEventDescription] = useState('');

  const customerMap = useMemo(
    () => new Map(state.customers.map((c) => [c.id, c])),
    [state.customers]
  );

  const warehouseMap = useMemo(
    () => new Map(state.warehouses.map((w) => [w.id, w])),
    [state.warehouses]
  );

  const dispatchableOrders = useMemo(
    () =>
      state.orders.filter(
        (o) =>
          o.orderStatus !== 'Cancelled' &&
          o.orderStatus !== 'Returned' &&
          (o.stockReservationStatus === 'reserved' ||
            o.stockReservationStatus === 'partially_fulfilled') &&
          o.items.some((it) => it.reservedQty > 0)
      ),
    [state.orders]
  );

  const courierOptions = useMemo(() => {
    const set = new Set<string>(DEMO_COURIERS);
    for (const s of state.shipments) {
      if (s.courierPartner) set.add(s.courierPartner);
    }
    return Array.from(set);
  }, [state.shipments]);

  const filteredShipments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.shipments.filter((shp) => {
      if (statusFilter !== 'ALL' && shp.status !== statusFilter) return false;
      if (courierFilter !== 'ALL' && shp.courierPartner !== courierFilter) return false;
      if (!q) return true;
      const customer = customerMap.get(shp.customerId);
      return (
        shp.id.toLowerCase().includes(q) ||
        shp.orderId.toLowerCase().includes(q) ||
        shp.trackingNumber.toLowerCase().includes(q) ||
        shp.courierPartner.toLowerCase().includes(q) ||
        (customer?.name.toLowerCase().includes(q) ?? false)
      );
    });
  }, [state.shipments, customerMap, search, statusFilter, courierFilter]);

  const pagedShipments = filteredShipments.slice((page - 1) * pageSize, page * pageSize);

  const metrics = useMemo(() => {
    const total = state.shipments.length;
    const delivered = state.shipments.filter((s) => s.status === 'Delivered').length;
    const issues = state.shipments.filter(
      (s) => s.status === 'Delivery Failed' || s.status === 'Returned to Sender'
    ).length;
    const active = total - delivered - issues;
    return { total, active, delivered, issues };
  }, [state.shipments]);

  const initDispatchOrder = (orderId: string) => {
    setDispatchOrderId(orderId);
    const ord = dispatchableOrders.find((o) => o.id === orderId);
    if (ord) {
      setDispatchWarehouseId(
        ord.reservedWarehouseId ||
          state.warehouses.find((w) => w.isDefault && w.status === 'Active')?.id ||
          state.warehouses.find((w) => w.status === 'Active')?.id ||
          ''
      );
      const map: Record<string, number> = {};
      for (const it of ord.items) {
        map[it.id] = it.reservedQty;
      }
      setLineQtys(map);
    } else {
      setLineQtys({});
    }
  };

  const openDispatchModal = () => {
    const firstId = dispatchableOrders[0]?.id ?? '';
    initDispatchOrder(firstId);
    setCourierPartner(DEMO_COURIERS[0]);
    setTrackingNumber(`DEMO-TRK-${Math.floor(1000000 + Math.random() * 8999999)}`);
    setDispatchDate(new Date().toISOString().slice(0, 10));
    const exp = new Date();
    exp.setDate(exp.getDate() + 4);
    setExpectedDelivery(exp.toISOString().slice(0, 10));
    setInitialStatus('Dispatched');
    setDispatchNotes('');
    setDispatchError('');
    setDispatchOpen(true);
  };

  const selectedDispatchOrder = useMemo(
    () => dispatchableOrders.find((o) => o.id === dispatchOrderId) ?? null,
    [dispatchableOrders, dispatchOrderId]
  );

  const handleCreateDispatch = () => {
    if (!selectedDispatchOrder) {
      setDispatchError('Select an order with reserved stock to dispatch.');
      return;
    }
    setDispatchError('');
    const lines = selectedDispatchOrder.items
      .filter((it) => it.reservedQty > 0)
      .map((it) => ({
        orderItemId: it.id,
        quantity: Number(lineQtys[it.id] ?? 0),
      }))
      .filter((l) => l.quantity > 0);

    const result = actions.createDispatchShipment(
      {
        orderId: selectedDispatchOrder.id,
        warehouseId: dispatchWarehouseId,
        courierPartner,
        trackingNumber,
        dispatchDate,
        expectedDelivery,
        initialStatus,
        notes: dispatchNotes,
        lines,
      },
      session?.username ?? 'admin'
    );
    if (!result.ok || !result.data) {
      setDispatchError(result.error ?? 'Failed to dispatch shipment.');
      return;
    }
    showToast({
      type: 'success',
      title: 'Shipment dispatched',
      description: `${result.data.id} dispatched (${result.data.trackingNumber}). Stock reserved & physical counts updated.`,
    });
    setDispatchOpen(false);
    setDetailShipmentId(result.data.id);
  };

  const detailShipment = useMemo(
    () => state.shipments.find((s) => s.id === detailShipmentId) ?? null,
    [state.shipments, detailShipmentId]
  );

  const openDetailModal = (shp: Shipment) => {
    setDetailShipmentId(shp.id);
    const allowed = ALLOWED_SHIPMENT_TRANSITIONS[shp.status] ?? [];
    setNextStatusChoice(allowed[0] ?? '');
    setEventLocation(warehouseMap.get(shp.warehouseId)?.city ?? 'Transit Hub');
    setEventDescription('');
  };

  const handleUpdateShipmentStatus = () => {
    if (!detailShipment || !nextStatusChoice) return;
    const result = actions.updateShipmentStatus(
      detailShipment.id,
      nextStatusChoice,
      eventLocation,
      eventDescription || `Shipment marked ${nextStatusChoice} in demo simulation.`,
      session?.username ?? 'admin'
    );
    if (!result.ok || !result.data) {
      showToast({
        type: 'error',
        title: 'Status update blocked',
        description: result.error,
      });
      return;
    }
    showToast({
      type: 'success',
      title: 'Shipment updated',
      description: `${result.data.id} is now ${result.data.status}.`,
    });
    const nextAllowed = ALLOWED_SHIPMENT_TRANSITIONS[result.data.status] ?? [];
    setNextStatusChoice(nextAllowed[0] ?? '');
    setEventDescription('');
  };

  const handleExportCsv = () => {
    downloadCsv(
      `shipments-export-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Shipment ID',
        'Order ID',
        'Customer',
        'Warehouse',
        'Courier (Demo)',
        'Tracking Number',
        'Units Dispatched',
        'Dispatch Date',
        'Expected Delivery',
        'Status',
      ],
      filteredShipments.map((s) => [
        s.id,
        s.orderId,
        customerMap.get(s.customerId)?.name ?? s.customerId,
        warehouseMap.get(s.warehouseId)?.name ?? s.warehouseId,
        s.courierPartner,
        s.trackingNumber,
        s.items.reduce((sum, it) => sum + it.quantity, 0),
        s.dispatchDate,
        s.expectedDelivery,
        s.status,
      ])
    );
    showToast({
      type: 'info',
      title: 'Shipments CSV exported',
      description: `Exported ${filteredShipments.length} shipment record(s).`,
    });
  };

  const columns: DataColumn<Shipment>[] = [
    {
      key: 'id',
      header: 'Shipment / Tracking',
      sortable: true,
      sortValue: (s) => s.id,
      render: (s) => (
        <div>
          <div className="font-mono text-xs font-semibold text-[#1E293B]">{s.id}</div>
          <div className="font-mono text-[11px] text-[#64748B]">{s.trackingNumber}</div>
        </div>
      ),
    },
    {
      key: 'orderId',
      header: 'Order ID',
      sortable: true,
      sortValue: (s) => s.orderId,
      render: (s) => (
        <span className="font-mono text-xs font-medium text-[#4355DB]">{s.orderId}</span>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      render: (s) => (
        <span className="text-xs font-medium text-[#1E293B]">
          {customerMap.get(s.customerId)?.name ?? s.customerId}
        </span>
      ),
    },
    {
      key: 'courier',
      header: 'Courier (Demo)',
      render: (s) => <span className="text-xs text-[#334155]">{s.courierPartner}</span>,
    },
    {
      key: 'qty',
      header: 'Units',
      align: 'right',
      render: (s) => (
        <span className="font-semibold tabular-nums text-[#1E293B]">
          {s.items.reduce((sum, it) => sum + it.quantity, 0)}
        </span>
      ),
    },
    {
      key: 'dispatchDate',
      header: 'Dispatch Date',
      sortable: true,
      sortValue: (s) => s.dispatchDate ?? '',
      render: (s) => (
        <span className="text-xs text-[#475569]">
          {formatDate(s.dispatchDate ?? s.expectedDelivery)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (s) => <StatusBadge status={s.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (s) => (
        <Button
          size="sm"
          variant="ghost"
          leftIcon={<Eye className="h-3.5 w-3.5" />}
          onClick={() => openDetailModal(s)}
        >
          View
        </Button>
      ),
    },
  ];

  return (
    <PageContainer>
      <PageHeader
        title="Shipping & Delivery"
        subtitle="Simulated courier dispatch supporting atomic partial/full multi-item dispatches, warehouse stock deduction, and delivery timeline tracking."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              leftIcon={<Download className="h-4 w-4" />}
              onClick={handleExportCsv}
            >
              Export CSV
            </Button>
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openDispatchModal}>
              Create Dispatch Shipment
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Shipments"
          value={metrics.total}
          subtitle="Simulated courier dispatches"
          icon={<Truck className="h-5 w-5" />}
          accent="blue"
        />
        <StatCard
          label="Active / In Transit"
          value={metrics.active}
          subtitle="Dispatched or out for delivery"
          icon={<MapPin className="h-5 w-5" />}
          accent="amber"
        />
        <StatCard
          label="Delivered"
          value={metrics.delivered}
          subtitle="Completed customer deliveries"
          icon={<CheckCircle2 className="h-5 w-5" />}
          accent="emerald"
        />
        <StatCard
          label="Delivery Issues"
          value={metrics.issues}
          subtitle="Failed / Returned to Sender"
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
        searchPlaceholder="Search shipment ID, tracking #, order ID, or courier..."
        showReset={Boolean(search || statusFilter !== 'ALL' || courierFilter !== 'ALL')}
        onReset={() => {
          setSearch('');
          setStatusFilter('ALL');
          setCourierFilter('ALL');
          setPage(1);
        }}
        filters={
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-44">
              <Select
                aria-label="Filter by shipment status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as 'ALL' | ShipmentStatus);
                  setPage(1);
                }}
                options={[
                  { label: 'All Statuses', value: 'ALL' },
                  ...SHIPMENT_STATUS_OPTIONS.map((st) => ({ label: st, value: st })),
                ]}
              />
            </div>
            <div className="w-48">
              <Select
                aria-label="Filter by courier"
                value={courierFilter}
                onChange={(e) => {
                  setCourierFilter(e.target.value);
                  setPage(1);
                }}
                options={[
                  { label: 'All Demo Couriers', value: 'ALL' },
                  ...courierOptions.map((c) => ({ label: c, value: c })),
                ]}
              />
            </div>
          </div>
        }
      />

      <DataTable
        data={pagedShipments}
        columns={columns}
        rowKey={(s) => s.id}
        emptyTitle="No shipments found"
        emptyDescription="Dispatch reserved stock from an order or clear active filters."
      />

      <Pagination
        page={page}
        pageSize={pageSize}
        totalItems={filteredShipments.length}
        onPageChange={setPage}
        onPageSizeChange={(sz) => {
          setPageSize(sz);
          setPage(1);
        }}
      />

      {/* Create Dispatch Shipment Modal (Multi-item Partial/Full) */}
      <Modal
        open={dispatchOpen}
        onClose={() => setDispatchOpen(false)}
        title="Create Demo Dispatch Shipment"
        subtitle="Deducts totalStock & reservedStock atomically while updating dispatchedQty and reservedQty."
        size="xl"
        footer={
          <>
            <Button variant="outline" onClick={() => setDispatchOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={dispatchableOrders.length === 0 || !selectedDispatchOrder}
              onClick={handleCreateDispatch}
            >
              Dispatch Selected Quantities
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {dispatchError ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {dispatchError}
            </div>
          ) : null}

          {dispatchableOrders.length === 0 ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-800">
              No orders currently have reserved stock waiting for dispatch. Reserve stock on
              an order first.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FormField label="Order with Reserved Stock" required>
                  <Select
                    aria-label="Dispatch order"
                    value={dispatchOrderId}
                    onChange={(e) => initDispatchOrder(e.target.value)}
                    options={dispatchableOrders.map((ord) => ({
                      label: `${ord.id} — ${customerMap.get(ord.customerId)?.name ?? ord.customerId} (${ord.stockReservationStatus})`,
                      value: ord.id,
                    }))}
                  />
                </FormField>

                <FormField label="Dispatch Warehouse" required>
                  <Select
                    aria-label="Dispatch warehouse"
                    value={dispatchWarehouseId}
                    onChange={(e) => setDispatchWarehouseId(e.target.value)}
                    disabled={Boolean(selectedDispatchOrder?.reservedWarehouseId)}
                    options={state.warehouses
                      .filter((w) => w.status === 'Active')
                      .map((w) => ({ label: `${w.name} (${w.code})`, value: w.id }))}
                  />
                </FormField>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <FormField label="Demo Courier Partner" required>
                  <Select
                    aria-label="Courier partner"
                    value={courierPartner}
                    onChange={(e) => setCourierPartner(e.target.value)}
                    options={DEMO_COURIERS.map((c) => ({ label: c, value: c }))}
                  />
                </FormField>
                <FormField label="Demo Tracking Number" required>
                  <Input
                    aria-label="Tracking number"
                    value={trackingNumber}
                    onChange={(e) => setTrackingNumber(e.target.value)}
                  />
                </FormField>
                <FormField label="Dispatch Date" required>
                  <Input
                    type="date"
                    aria-label="Dispatch date"
                    value={dispatchDate}
                    onChange={(e) => setDispatchDate(e.target.value)}
                  />
                </FormField>
                <FormField label="Expected Delivery" required>
                  <Input
                    type="date"
                    aria-label="Expected delivery date"
                    value={expectedDelivery}
                    onChange={(e) => setExpectedDelivery(e.target.value)}
                  />
                </FormField>
              </div>

              {/* Line-level partial/full dispatch quantities */}
              {selectedDispatchOrder ? (
                <div className="overflow-x-auto rounded-lg border border-[#E2E8F0]">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]">
                        <th className="px-3 py-2 font-semibold">Product / SKU</th>
                        <th className="px-3 py-2 text-right font-semibold">Ordered</th>
                        <th className="px-3 py-2 text-right font-semibold">
                          Dispatched So Far
                        </th>
                        <th className="px-3 py-2 text-right font-semibold">
                          Remaining Reserved
                        </th>
                        <th className="px-3 py-2 text-right font-semibold">
                          Dispatch Now
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {selectedDispatchOrder.items.map((item) => (
                        <tr key={item.id}>
                          <td className="px-3 py-2.5">
                            <div className="font-medium text-[#1E293B]">
                              {item.productName}
                            </div>
                            <div className="font-mono text-[11px] text-[#64748B]">
                              {item.sku} • {item.size} / {item.colour}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {item.quantity}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-emerald-700">
                            {item.dispatchedQty}
                          </td>
                          <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-[#4355DB]">
                            {item.reservedQty}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <Input
                              type="number"
                              min={0}
                              max={item.reservedQty}
                              step={1}
                              disabled={item.reservedQty === 0}
                              aria-label={`Dispatch qty for ${item.sku}`}
                              value={lineQtys[item.id] ?? 0}
                              onChange={(e) =>
                                setLineQtys((prev) => ({
                                  ...prev,
                                  [item.id]: Number(e.target.value) || 0,
                                }))
                              }
                              className="ml-auto w-24 text-right"
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FormField label="Initial Shipment Status">
                  <Select
                    aria-label="Initial shipment status"
                    value={initialStatus}
                    onChange={(e) =>
                      setInitialStatus(e.target.value as 'Dispatched' | 'Shipped')
                    }
                    options={[
                      { label: 'Dispatched', value: 'Dispatched' },
                      { label: 'Shipped', value: 'Shipped' },
                    ]}
                  />
                </FormField>
                <FormField label="Dispatch Notes">
                  <Input
                    value={dispatchNotes}
                    onChange={(e) => setDispatchNotes(e.target.value)}
                    placeholder="e.g. Partial batch 1 of 2"
                  />
                </FormField>
              </div>
            </>
          )}
        </div>
      </Modal>

      {/* Shipment Details & Tracking Modal */}
      <Modal
        open={Boolean(detailShipment)}
        onClose={() => setDetailShipmentId(null)}
        title={detailShipment ? `Shipment ${detailShipment.id}` : 'Shipment Details'}
        subtitle={
          detailShipment
            ? `${detailShipment.courierPartner} • Tracking ${detailShipment.trackingNumber}`
            : undefined
        }
        size="lg"
        footer={
          <Button variant="outline" onClick={() => setDetailShipmentId(null)}>
            Close
          </Button>
        }
      >
        {detailShipment ? (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs sm:grid-cols-4">
              <div>
                <span className="text-[#64748B]">Order ID</span>
                <p className="mt-0.5 font-mono font-semibold text-[#1E293B]">
                  {detailShipment.orderId}
                </p>
              </div>
              <div>
                <span className="text-[#64748B]">Warehouse</span>
                <p className="mt-0.5 font-medium text-[#1E293B]">
                  {warehouseMap.get(detailShipment.warehouseId)?.name ??
                    detailShipment.warehouseId}
                </p>
              </div>
              <div>
                <span className="text-[#64748B]">Current Status</span>
                <div className="mt-1">
                  <StatusBadge status={detailShipment.status} />
                </div>
              </div>
              <div>
                <span className="text-[#64748B]">Expected Delivery</span>
                <p className="mt-0.5 font-medium text-[#1E293B]">
                  {formatDate(detailShipment.expectedDelivery)}
                </p>
              </div>
            </div>

            {/* Dispatched Items */}
            <div className="overflow-x-auto rounded-lg border border-[#E2E8F0]">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]">
                    <th className="px-3 py-2 font-semibold">Order Line ID</th>
                    <th className="px-3 py-2 font-semibold">SKU</th>
                    <th className="px-3 py-2 text-right font-semibold">Dispatched Qty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {detailShipment.items.map((it) => (
                    <tr key={`${it.orderItemId}-${it.variantId}`}>
                      <td className="px-3 py-2 font-mono text-[11px] text-[#64748B]">
                        {it.orderItemId}
                      </td>
                      <td className="px-3 py-2 font-mono font-medium text-[#1E293B]">
                        {it.sku}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums">
                        {it.quantity}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Status Update Section */}
            {(ALLOWED_SHIPMENT_TRANSITIONS[detailShipment.status] ?? []).length > 0 ? (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5">
                <h4 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-[#4355DB]">
                  Update Simulated Tracking Status
                </h4>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <Select
                    aria-label="Next shipment status"
                    value={nextStatusChoice}
                    onChange={(e) =>
                      setNextStatusChoice(e.target.value as ShipmentStatus)
                    }
                    options={(
                      ALLOWED_SHIPMENT_TRANSITIONS[detailShipment.status] ?? []
                    ).map((st) => ({ label: st, value: st }))}
                  />
                  <Input
                    aria-label="Tracking event location"
                    value={eventLocation}
                    onChange={(e) => setEventLocation(e.target.value)}
                    placeholder="Location / Hub"
                  />
                  <Button onClick={handleUpdateShipmentStatus}>
                    Apply Tracking Update
                  </Button>
                </div>
                <Input
                  className="mt-2.5"
                  aria-label="Tracking event description"
                  value={eventDescription}
                  onChange={(e) => setEventDescription(e.target.value)}
                  placeholder="Optional checkpoint note (e.g. Delivered to security desk)"
                />
              </div>
            ) : null}

            {/* Timeline */}
            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#475569]">
                Simulated Tracking Timeline
              </h4>
              <div className="space-y-2">
                {detailShipment.timeline.map((evt) => (
                  <div
                    key={evt.id}
                    className="flex items-start justify-between gap-3 rounded-lg border border-[#E2E8F0] p-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <StatusBadge status={evt.status} />
                        <span className="font-medium text-[#1E293B]">
                          {evt.location}
                        </span>
                      </div>
                      <p className="mt-1 text-[#475569]">{evt.description}</p>
                    </div>
                    <span className="shrink-0 text-[11px] text-[#64748B]">
                      {formatDateTime(evt.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </PageContainer>
  );
}
