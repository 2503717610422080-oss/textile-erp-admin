import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  PackageCheck,
  Plus,
  Printer,
  ShoppingBag,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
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
import type { Order, OrderStatus, PaymentMethod, ShipmentStatus } from '@/types';
import { downloadCsv } from '@/utils/csvExport';
import { formatDate, formatDateTime, formatINR } from '@/utils/formatters';
import { getVariantTotalAvailable } from '@/utils/inventoryHelpers';
import { deriveOrderPaymentStatus } from '@/utils/paymentStatus';
import { ALLOWED_ORDER_TRANSITIONS } from '@/utils/phase4Validators';

const ORDER_STATUS_OPTIONS: OrderStatus[] = [
  'Pending',
  'Confirmed',
  'Processing',
  'Packed',
  'Shipped',
  'Delivered',
  'Cancelled',
  'Returned',
];

const PAYMENT_METHOD_OPTIONS: PaymentMethod[] = [
  'UPI',
  'Credit Card',
  'Debit Card',
  'Net Banking',
  'COD',
];

interface DraftOrderLine {
  variantId: string;
  quantity: number;
}

export function OrdersPage() {
  const { state, actions } = useErp();
  const { session } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | OrderStatus>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState<
    'date-desc' | 'date-asc' | 'amount-desc' | 'amount-asc'
  >('date-desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Create order modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [createError, setCreateError] = useState('');
  const [customerId, setCustomerId] = useState(state.customers[0]?.id ?? '');
  const [orderDate, setOrderDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [shippingFee, setShippingFee] = useState('0');
  const [discountAmount, setDiscountAmount] = useState('0');
  const [couponCode, setCouponCode] = useState('');
  const [createNotes, setCreateNotes] = useState('');
  const [draftLines, setDraftLines] = useState<DraftOrderLine[]>([]);

  // Order detail modal state
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [reserveWarehouseId, setReserveWarehouseId] = useState(
    state.settings.inventory.defaultWarehouseId ||
      state.warehouses.find((w) => w.isDefault)?.id ||
      state.warehouses[0]?.id ||
      ''
  );
  const [cancelModalOrderId, setCancelModalOrderId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState('');
  const [notesDraft, setNotesDraft] = useState('');

  const allVariantOptions = useMemo(() => {
    const list: Array<{
      variantId: string;
      productId: string;
      productName: string;
      sku: string;
      size: string;
      colour: string;
      price: number;
      available: number;
    }> = [];
    for (const prod of state.products) {
      if (prod.status !== 'Active') continue;
      for (const v of prod.variants) {
        list.push({
          variantId: v.id,
          productId: prod.id,
          productName: prod.name,
          sku: v.sku,
          size: v.size,
          colour: v.colour,
          price: v.discountPrice ?? v.sellingPrice,
          available: getVariantTotalAvailable(state.warehouseStocks, v.id),
        });
      }
    }
    return list;
  }, [state.products, state.warehouseStocks]);

  const customerMap = useMemo(
    () => new Map(state.customers.map((c) => [c.id, c])),
    [state.customers]
  );

  const getOrderShipmentDisplayStatus = (
    order: Order
  ): ShipmentStatus | 'Not Dispatched' => {
    const orderShipments = state.shipments.filter((s) => s.orderId === order.id);
    if (orderShipments.length === 0) return 'Not Dispatched';
    if (orderShipments.every((s) => s.status === 'Delivered')) return 'Delivered';
    return orderShipments[0].status;
  };

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = state.orders.filter((order) => {
      if (statusFilter !== 'ALL' && order.orderStatus !== statusFilter) return false;
      if (dateFrom && order.orderDate < dateFrom) return false;
      if (dateTo && order.orderDate > dateTo) return false;
      if (!q) return true;
      const customer = customerMap.get(order.customerId);
      return (
        order.id.toLowerCase().includes(q) ||
        (customer?.name.toLowerCase().includes(q) ?? false) ||
        (customer?.email.toLowerCase().includes(q) ?? false) ||
        order.items.some(
          (it) =>
            it.sku.toLowerCase().includes(q) ||
            it.productName.toLowerCase().includes(q)
        )
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'date-asc') return a.orderDate.localeCompare(b.orderDate);
      if (sortBy === 'amount-desc') return b.totalAmount - a.totalAmount;
      if (sortBy === 'amount-asc') return a.totalAmount - b.totalAmount;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [state.orders, customerMap, search, statusFilter, dateFrom, dateTo, sortBy]);

  const pagedOrders = filteredOrders.slice((page - 1) * pageSize, page * pageSize);

  const selectedOrder = useMemo(
    () => state.orders.find((o) => o.id === selectedOrderId) ?? null,
    [state.orders, selectedOrderId]
  );

  const activeWarehouses = useMemo(
    () => state.warehouses.filter((w) => w.status === 'Active'),
    [state.warehouses]
  );

  const openCreateModal = () => {
    const firstCustomer =
      state.customers.find((c) => c.status === 'Active')?.id ??
      state.customers[0]?.id ??
      '';
    const firstVariant = allVariantOptions[0]?.variantId ?? '';
    setCustomerId(firstCustomer);
    setOrderDate(new Date().toISOString().slice(0, 10));
    setPaymentMethod('UPI');
    setShippingFee('0');
    setDiscountAmount('0');
    setCouponCode('');
    setCreateNotes('');
    setDraftLines(firstVariant ? [{ variantId: firstVariant, quantity: 1 }] : []);
    setCreateError('');
    setCreateOpen(true);
  };

  const draftSubtotal = useMemo(() => {
    return draftLines.reduce((sum, line) => {
      const meta = allVariantOptions.find((v) => v.variantId === line.variantId);
      return sum + (meta?.price ?? 0) * Math.max(0, line.quantity);
    }, 0);
  }, [draftLines, allVariantOptions]);

  const draftTotal = Math.max(
    0,
    draftSubtotal - (Number(discountAmount) || 0) + (Number(shippingFee) || 0)
  );

  const handleCreateOrder = () => {
    setCreateError('');
    const result = actions.createOrder(
      {
        customerId,
        orderDate,
        preferredPaymentMethod: paymentMethod,
        shippingFee: Number(shippingFee) || 0,
        discountAmount: Number(discountAmount) || 0,
        couponCode,
        internalNotes: createNotes,
        items: draftLines,
      },
      session?.username ?? 'admin'
    );
    if (!result.ok || !result.data) {
      setCreateError(result.error ?? 'Unable to create demo order.');
      return;
    }
    showToast({
      type: 'success',
      title: 'Demo order created',
      description: `${result.data.id} created in Pending status (stock unreserved, no auto-payment).`,
    });
    setCreateOpen(false);
    setSelectedOrderId(result.data.id);
    setNotesDraft(result.data.internalNotes ?? '');
  };

  const handleReserveStock = (order: Order) => {
    const targetWh =
      reserveWarehouseId ||
      activeWarehouses.find((w) => w.isDefault)?.id ||
      activeWarehouses[0]?.id ||
      '';
    const result = actions.reserveOrderStock(
      order.id,
      targetWh,
      session?.username ?? 'admin'
    );
    if (!result.ok) {
      showToast({
        type: 'error',
        title: 'Reservation rejected',
        description: result.error,
      });
      return;
    }
    showToast({
      type: 'success',
      title: 'Stock reserved atomically',
      description: `Inventory reserved for ${order.id} across all line items.`,
    });
  };

  const handleStatusTransition = (order: Order, nextStatus: OrderStatus) => {
    if (nextStatus === 'Cancelled') {
      setCancelModalOrderId(order.id);
      setCancelReason('');
      setCancelError('');
      return;
    }
    const result = actions.updateOrderStatus(
      order.id,
      nextStatus,
      session?.username ?? 'admin'
    );
    if (!result.ok) {
      showToast({
        type: 'error',
        title: 'Invalid status transition',
        description: result.error,
      });
      return;
    }
    showToast({
      type: 'success',
      title: 'Order status updated',
      description: `${order.id} moved to ${nextStatus}.`,
    });
  };

  const handleConfirmCancelOrder = () => {
    if (!cancelModalOrderId) return;
    setCancelError('');
    const result = actions.cancelOrder(
      cancelModalOrderId,
      cancelReason,
      session?.username ?? 'admin'
    );
    if (!result.ok) {
      setCancelError(result.error ?? 'Failed to cancel order.');
      return;
    }
    showToast({
      type: 'success',
      title: 'Order cancelled',
      description: `${cancelModalOrderId} cancelled and remaining reserved stock released.`,
    });
    setCancelModalOrderId(null);
  };

  const handleExportCsv = () => {
    downloadCsv(
      `orders-export-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Order ID',
        'Order Date',
        'Customer',
        'Total Items Qty',
        'Total Amount (INR)',
        'Order Status',
        'Reservation Status',
        'Payment Status',
        'Shipment Status',
      ],
      filteredOrders.map((o) => {
        const customer = customerMap.get(o.customerId);
        const totalQty = o.items.reduce((s, it) => s + it.quantity, 0);
        const payStatus = deriveOrderPaymentStatus(o.id, state.payments);
        const shipStatus = getOrderShipmentDisplayStatus(o);
        return [
          o.id,
          o.orderDate,
          customer?.name ?? o.customerId,
          totalQty,
          o.totalAmount,
          o.orderStatus,
          o.stockReservationStatus,
          payStatus,
          shipStatus,
        ];
      })
    );
    showToast({
      type: 'info',
      title: 'Orders CSV exported',
      description: `Exported ${filteredOrders.length} order record(s).`,
    });
  };

  const openDetailModal = (order: Order) => {
    setSelectedOrderId(order.id);
    setNotesDraft(order.internalNotes ?? '');
    if (order.reservedWarehouseId) {
      setReserveWarehouseId(order.reservedWarehouseId);
    }
  };

  const kpis = useMemo(() => {
    const total = state.orders.length;
    const pendingOrActive = state.orders.filter((o) =>
      ['Pending', 'Confirmed', 'Processing', 'Packed', 'Shipped'].includes(o.orderStatus)
    ).length;
    const delivered = state.orders.filter((o) => o.orderStatus === 'Delivered').length;
    const nonCancelledValue = state.orders
      .filter((o) => o.orderStatus !== 'Cancelled')
      .reduce((sum, o) => sum + o.totalAmount, 0);
    return { total, pendingOrActive, delivered, nonCancelledValue };
  }, [state.orders]);

  const columns: DataColumn<Order>[] = [
    {
      key: 'id',
      header: 'Order ID',
      sortable: true,
      sortValue: (o) => o.id,
      render: (o) => (
        <div>
          <span className="font-mono text-xs font-semibold text-[#1E293B]">{o.id}</span>
          <div className="text-[11px] text-[#64748B]">Res: {o.stockReservationStatus}</div>
        </div>
      ),
    },
    {
      key: 'orderDate',
      header: 'Order Date',
      sortable: true,
      sortValue: (o) => o.orderDate,
      render: (o) => (
        <span className="text-xs text-[#334155]">{formatDate(o.orderDate)}</span>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      sortable: true,
      sortValue: (o) => customerMap.get(o.customerId)?.name ?? '',
      render: (o) => {
        const cust = customerMap.get(o.customerId);
        return (
          <div>
            <div className="font-medium text-[#1E293B]">
              {cust?.name ?? o.customerId}
            </div>
            <div className="text-xs text-[#64748B]">{o.shippingAddress.city}</div>
          </div>
        );
      },
    },
    {
      key: 'items',
      header: 'Items',
      render: (o) => {
        const totalQty = o.items.reduce((s, it) => s + it.quantity, 0);
        return (
          <div>
            <div className="text-xs font-medium text-[#1E293B]">
              {o.items.length} line(s) • {totalQty} unit(s)
            </div>
            <div className="max-w-[180px] truncate text-[11px] text-[#64748B]">
              {o.items.map((it) => it.sku).join(', ')}
            </div>
          </div>
        );
      },
    },
    {
      key: 'totalAmount',
      header: 'Total Amount',
      align: 'right',
      sortable: true,
      sortValue: (o) => o.totalAmount,
      render: (o) => (
        <span className="font-semibold tabular-nums text-[#1E293B]">
          {formatINR(o.totalAmount)}
        </span>
      ),
    },
    {
      key: 'orderStatus',
      header: 'Order Status',
      render: (o) => <StatusBadge status={o.orderStatus} />,
    },
    {
      key: 'paymentStatus',
      header: 'Payment Status',
      render: (o) => (
        <StatusBadge status={deriveOrderPaymentStatus(o.id, state.payments)} />
      ),
    },
    {
      key: 'shipmentStatus',
      header: 'Shipment Status',
      render: (o) => {
        const shipStatus = getOrderShipmentDisplayStatus(o);
        return shipStatus === 'Not Dispatched' ? (
          <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-600">
            Not Dispatched
          </span>
        ) : (
          <StatusBadge status={shipStatus} />
        );
      },
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (o) => (
        <div className="flex items-center justify-end gap-1.5">
          {o.stockReservationStatus === 'none' &&
          !['Cancelled', 'Returned', 'Shipped', 'Delivered'].includes(o.orderStatus) ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => openDetailModal(o)}
              title="Inspect & reserve stock"
            >
              Reserve
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            leftIcon={<Eye className="h-3.5 w-3.5" />}
            onClick={() => openDetailModal(o)}
          >
            View
          </Button>
        </div>
      ),
    },
  ];

  const selectedCustomer = selectedOrder
    ? customerMap.get(selectedOrder.customerId)
    : undefined;
  const selectedOrderPayments = useMemo(
    () => (selectedOrder ? state.payments.filter((p) => p.orderId === selectedOrder.id) : []),
    [selectedOrder, state.payments]
  );
  const selectedOrderShipments = useMemo(
    () => (selectedOrder ? state.shipments.filter((s) => s.orderId === selectedOrder.id) : []),
    [selectedOrder, state.shipments]
  );
  const selectedOrderInvoice = useMemo(
    () =>
      selectedOrder
        ? state.invoices.find(
            (inv) => inv.orderId === selectedOrder.id && inv.status !== 'Cancelled'
          ) ?? state.invoices.find((inv) => inv.orderId === selectedOrder.id)
        : undefined,
    [selectedOrder, state.invoices]
  );

  return (
    <PageContainer>
      <PageHeader
        title="Orders"
        subtitle="Online textile order lifecycle with explicit atomic stock reservation, pre-dispatch cancellation release, and commercial tracking."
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
              Create Demo Order
            </Button>
          </div>
        }
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Orders"
          value={kpis.total}
          subtitle="Simulated online orders"
          icon={<ShoppingBag className="h-5 w-5" />}
          accent="blue"
        />
        <StatCard
          label="Active Pipeline"
          value={kpis.pendingOrActive}
          subtitle="Pending through Shipped"
          icon={<PackageCheck className="h-5 w-5" />}
          accent="amber"
        />
        <StatCard
          label="Delivered Orders"
          value={kpis.delivered}
          subtitle="Completed deliveries"
          icon={<CheckCircle2 className="h-5 w-5" />}
          accent="emerald"
        />
        <StatCard
          label="Order Book Value"
          value={kpis.nonCancelledValue}
          prefix="₹"
          subtitle="Excludes cancelled orders"
          icon={<ShoppingBag className="h-5 w-5" />}
          accent="navy"
          highlight
        />
      </div>

      {/* Filters */}
      <SearchFilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search order ID, customer, or SKU..."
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
                aria-label="Filter by order status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as 'ALL' | OrderStatus);
                  setPage(1);
                }}
                options={[
                  { label: 'All Statuses', value: 'ALL' },
                  ...ORDER_STATUS_OPTIONS.map((st) => ({ label: st, value: st })),
                ]}
              />
            </div>
            <Input
              type="date"
              aria-label="Orders from date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              className="w-36"
            />
            <Input
              type="date"
              aria-label="Orders to date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              className="w-36"
            />
            <div className="w-44">
              <Select
                aria-label="Sort orders"
                value={sortBy}
                onChange={(e) =>
                  setSortBy(
                    e.target.value as 'date-desc' | 'date-asc' | 'amount-desc' | 'amount-asc'
                  )
                }
                options={[
                  { label: 'Newest First', value: 'date-desc' },
                  { label: 'Oldest First', value: 'date-asc' },
                  { label: 'Amount: High to Low', value: 'amount-desc' },
                  { label: 'Amount: Low to High', value: 'amount-asc' },
                ]}
              />
            </div>
          </div>
        }
      />

      <DataTable
        data={pagedOrders}
        columns={columns}
        rowKey={(row) => row.id}
        emptyTitle="No matching orders"
        emptyDescription="Create a demo order or clear filters to see existing orders."
      />

      <Pagination
        page={page}
        pageSize={pageSize}
        totalItems={filteredOrders.length}
        onPageChange={setPage}
        onPageSizeChange={(sz) => {
          setPageSize(sz);
          setPage(1);
        }}
      />

      {/* Create Demo Order Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Demo Online Order"
        subtitle="Starts as Pending with zero stock reservation, zero payment, and zero invoice."
        size="xl"
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreateOrder}>Create Pending Order</Button>
          </>
        }
      >
        <div className="space-y-4">
          {createError ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              {createError}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <FormField label="Customer" required>
              <Select
                aria-label="Order customer"
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                options={state.customers.map((c) => ({
                  label: `${c.name} (${c.status})`,
                  value: c.id,
                }))}
              />
            </FormField>

            <FormField label="Order Date" required>
              <Input
                type="date"
                aria-label="Order date"
                value={orderDate}
                onChange={(e) => setOrderDate(e.target.value)}
              />
            </FormField>

            <FormField label="Preferred Payment Method" required>
              <Select
                aria-label="Preferred payment method"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                options={PAYMENT_METHOD_OPTIONS.map((m) => ({ label: m, value: m }))}
              />
            </FormField>
          </div>

          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[#475569]">
                Order Line Items
              </h3>
              <Button
                size="sm"
                variant="outline"
                leftIcon={<Plus className="h-3.5 w-3.5" />}
                onClick={() => {
                  const first = allVariantOptions[0]?.variantId ?? '';
                  if (first) {
                    setDraftLines((prev) => [...prev, { variantId: first, quantity: 1 }]);
                  }
                }}
              >
                Add Line
              </Button>
            </div>

            <div className="space-y-2.5">
              {draftLines.map((line, index) => {
                const meta = allVariantOptions.find((v) => v.variantId === line.variantId);
                return (
                  <div
                    key={`${index}-${line.variantId}`}
                    className="grid grid-cols-1 gap-2 rounded-lg border border-[#E2E8F0] bg-white p-2.5 sm:grid-cols-12 sm:items-center"
                  >
                    <div className="sm:col-span-7">
                      <Select
                        aria-label={`Order item ${index + 1}`}
                        value={line.variantId}
                        onChange={(e) =>
                          setDraftLines((prev) =>
                            prev.map((row, idx) =>
                              idx === index ? { ...row, variantId: e.target.value } : row
                            )
                          )
                        }
                        options={allVariantOptions.map((opt) => ({
                          label: `${opt.productName} — ${opt.sku} (${opt.size}/${opt.colour}) • ${formatINR(opt.price)} [Avail: ${opt.available}]`,
                          value: opt.variantId,
                        }))}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Input
                        type="number"
                        min={1}
                        step={1}
                        aria-label={`Item quantity ${index + 1}`}
                        value={line.quantity}
                        onChange={(e) =>
                          setDraftLines((prev) =>
                            prev.map((row, idx) =>
                              idx === index
                                ? { ...row, quantity: Number(e.target.value) || 0 }
                                : row
                            )
                          )
                        }
                      />
                    </div>
                    <div className="text-right text-xs font-semibold tabular-nums text-[#1E293B] sm:col-span-2">
                      {formatINR((meta?.price ?? 0) * Math.max(0, line.quantity))}
                    </div>
                    <div className="flex justify-end sm:col-span-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={draftLines.length <= 1}
                        onClick={() =>
                          setDraftLines((prev) => prev.filter((_, idx) => idx !== index))
                        }
                        title="Remove line"
                      >
                        <Trash2 className="h-4 w-4 text-red-500" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <FormField label="Coupon Code (Optional)">
              <Input
                value={couponCode}
                onChange={(e) => setCouponCode(e.target.value)}
                placeholder="e.g. FESTIVE200"
              />
            </FormField>
            <FormField label="Discount Amount (₹)">
              <Input
                type="number"
                min={0}
                value={discountAmount}
                onChange={(e) => setDiscountAmount(e.target.value)}
              />
            </FormField>
            <FormField label="Shipping Fee (₹)">
              <Input
                type="number"
                min={0}
                value={shippingFee}
                onChange={(e) => setShippingFee(e.target.value)}
              />
            </FormField>
          </div>

          <FormField label="Internal Notes">
            <Input
              value={createNotes}
              onChange={(e) => setCreateNotes(e.target.value)}
              placeholder="Optional order coordination note..."
            />
          </FormField>

          <div className="flex items-center justify-between rounded-lg border border-indigo-100 bg-indigo-50/60 px-4 py-3 text-xs">
            <span className="text-[#475569]">
              No stock is reserved on creation. Reserve explicitly after verification.
            </span>
            <span className="text-sm font-bold text-[#4355DB]">
              Estimated Total: {formatINR(draftTotal)}
            </span>
          </div>
        </div>
      </Modal>

      {/* Order Details Modal */}
      <Modal
        open={Boolean(selectedOrder)}
        onClose={() => setSelectedOrderId(null)}
        title={selectedOrder ? `Order Details — ${selectedOrder.id}` : 'Order Details'}
        subtitle={
          selectedOrder
            ? `Placed on ${formatDate(selectedOrder.orderDate)} • ${selectedCustomer?.name ?? selectedOrder.customerId}`
            : undefined
        }
        size="xl"
        footer={
          selectedOrder ? (
            <>
              <Button
                variant="outline"
                leftIcon={<Printer className="h-4 w-4" />}
                onClick={() => window.print()}
              >
                Print Summary
              </Button>
              <Button variant="outline" onClick={() => setSelectedOrderId(null)}>
                Close
              </Button>
            </>
          ) : null
        }
      >
        {selectedOrder ? (
          <div className="space-y-5">
            {/* Top summary */}
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 sm:grid-cols-4">
              <div>
                <p className="text-[11px] font-semibold uppercase text-[#64748B]">
                  Order Status
                </p>
                <div className="mt-1">
                  <StatusBadge status={selectedOrder.orderStatus} />
                </div>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase text-[#64748B]">
                  Stock Reservation
                </p>
                <div className="mt-1">
                  <StatusBadge status={selectedOrder.stockReservationStatus} />
                </div>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase text-[#64748B]">
                  Payment Status
                </p>
                <div className="mt-1">
                  <StatusBadge
                    status={deriveOrderPaymentStatus(selectedOrder.id, state.payments)}
                  />
                </div>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase text-[#64748B]">
                  Order Total
                </p>
                <p className="mt-1 text-base font-bold text-[#1E293B]">
                  {formatINR(selectedOrder.totalAmount)}
                </p>
              </div>
            </div>

            {/* Customer & Shipping Address */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-[#E2E8F0] p-3.5 text-xs">
                <p className="font-semibold text-[#1E293B]">Customer Information</p>
                <p className="mt-1 text-[#334155]">
                  {selectedCustomer?.name ?? selectedOrder.customerId}
                </p>
                <p className="text-[#64748B]">{selectedCustomer?.email}</p>
                <p className="text-[#64748B]">{selectedCustomer?.phone}</p>
              </div>
              <div className="rounded-lg border border-[#E2E8F0] p-3.5 text-xs">
                <p className="font-semibold text-[#1E293B]">Shipping Address</p>
                <p className="mt-1 text-[#334155]">
                  {selectedOrder.shippingAddress.recipientName} (
                  {selectedOrder.shippingAddress.phone})
                </p>
                <p className="text-[#64748B]">
                  {selectedOrder.shippingAddress.line1}
                  {selectedOrder.shippingAddress.line2
                    ? `, ${selectedOrder.shippingAddress.line2}`
                    : ''}
                </p>
                <p className="text-[#64748B]">
                  {selectedOrder.shippingAddress.city},{' '}
                  {selectedOrder.shippingAddress.state}{' '}
                  {selectedOrder.shippingAddress.pincode}
                </p>
              </div>
            </div>

            {/* Atomic Reservation Control */}
            {selectedOrder.stockReservationStatus === 'none' &&
            !['Cancelled', 'Returned', 'Shipped', 'Delivered'].includes(
              selectedOrder.orderStatus
            ) ? (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <h4 className="text-sm font-semibold text-[#1E293B]">
                      Explicit Atomic Stock Reservation
                    </h4>
                    <p className="mt-0.5 text-xs text-[#475569]">
                      Validates Available Stock across every order item in the selected
                      warehouse. Rejects whole reservation if any item is short.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="w-56">
                      <Select
                        aria-label="Reservation warehouse"
                        value={reserveWarehouseId}
                        onChange={(e) => setReserveWarehouseId(e.target.value)}
                        options={activeWarehouses.map((wh) => ({
                          label: `${wh.name} (${wh.code})`,
                          value: wh.id,
                        }))}
                      />
                    </div>
                    <Button onClick={() => handleReserveStock(selectedOrder)}>
                      Reserve Stock
                    </Button>
                  </div>
                </div>
              </div>
            ) : null}

            {/* Order Items Table */}
            <div className="overflow-x-auto rounded-lg border border-[#E2E8F0]">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]">
                    <th className="px-3 py-2 font-semibold">Item &amp; SKU</th>
                    <th className="px-3 py-2 text-right font-semibold">Ordered</th>
                    <th className="px-3 py-2 text-right font-semibold">Reserved</th>
                    <th className="px-3 py-2 text-right font-semibold">Dispatched</th>
                    <th className="px-3 py-2 text-right font-semibold">Released</th>
                    <th className="px-3 py-2 text-right font-semibold">Unit Price</th>
                    <th className="px-3 py-2 text-right font-semibold">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {selectedOrder.items.map((item) => (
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
                      <td className="px-3 py-2.5 text-right tabular-nums text-[#4355DB]">
                        {item.reservedQty}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-emerald-700">
                        {item.dispatchedQty}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-[#64748B]">
                        {item.releasedQty}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {formatINR(item.unitPrice)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                        {formatINR(item.lineTotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Workflow Status Transitions & Linked Module Shortcuts */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E2E8F0] p-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-[#475569]">
                  Status Actions:
                </span>
                {(ALLOWED_ORDER_TRANSITIONS[selectedOrder.orderStatus] ?? []).length ===
                0 ? (
                  <span className="text-xs text-[#64748B]">
                    Terminal status ({selectedOrder.orderStatus})
                  </span>
                ) : (
                  ALLOWED_ORDER_TRANSITIONS[selectedOrder.orderStatus].map((nextSt) =>
                    nextSt === 'Cancelled' ? (
                      <Button
                        key={nextSt}
                        size="sm"
                        variant="danger"
                        leftIcon={<XCircle className="h-3.5 w-3.5" />}
                        onClick={() => handleStatusTransition(selectedOrder, nextSt)}
                      >
                        Cancel Order
                      </Button>
                    ) : (
                      <Button
                        key={nextSt}
                        size="sm"
                        variant="outline"
                        onClick={() => handleStatusTransition(selectedOrder, nextSt)}
                      >
                        Mark {nextSt}
                      </Button>
                    )
                  )
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  rightIcon={<ExternalLink className="h-3.5 w-3.5" />}
                  onClick={() => {
                    setSelectedOrderId(null);
                    navigate('/payments');
                  }}
                >
                  Payments ({selectedOrderPayments.length})
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  rightIcon={<ExternalLink className="h-3.5 w-3.5" />}
                  onClick={() => {
                    setSelectedOrderId(null);
                    navigate('/invoices');
                  }}
                >
                  {selectedOrderInvoice
                    ? selectedOrderInvoice.invoiceNumber
                    : 'Generate Invoice'}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  rightIcon={<ExternalLink className="h-3.5 w-3.5" />}
                  onClick={() => {
                    setSelectedOrderId(null);
                    navigate('/shipping');
                  }}
                >
                  Shipments ({selectedOrderShipments.length})
                </Button>
              </div>
            </div>

            {selectedOrder.cancellationReason ? (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                <span className="font-semibold">Cancellation Reason: </span>
                {selectedOrder.cancellationReason}
              </div>
            ) : null}

            {/* Internal Notes */}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="flex-1">
                <FormField label="Internal Admin Notes">
                  <Input
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    placeholder="Internal notes..."
                  />
                </FormField>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  actions.updateOrderNotes(
                    selectedOrder.id,
                    notesDraft,
                    session?.username ?? 'admin'
                  );
                  showToast({
                    type: 'success',
                    title: 'Notes saved',
                    description: `Updated notes for ${selectedOrder.id}.`,
                  });
                }}
              >
                Save Notes
              </Button>
            </div>

            <div className="text-[11px] text-[#64748B]">
              Last updated: {formatDateTime(selectedOrder.updatedAt)}
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Pre-dispatch Order Cancellation Reason Modal */}
      <Modal
        open={Boolean(cancelModalOrderId)}
        onClose={() => setCancelModalOrderId(null)}
        title={`Cancel Order ${cancelModalOrderId ?? ''}`}
        subtitle="Releases only remaining reserved stock while preserving any dispatched quantities."
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setCancelModalOrderId(null)}>
              Keep Order
            </Button>
            <Button variant="danger" onClick={handleConfirmCancelOrder}>
              Confirm Cancellation
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {cancelError ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {cancelError}
            </div>
          ) : null}
          <FormField label="Cancellation Reason" required>
            <Input
              aria-label="Cancellation reason"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g. Customer requested cancellation before dispatch"
            />
          </FormField>
        </div>
      </Modal>
    </PageContainer>
  );
}
