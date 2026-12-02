import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Boxes,
  Building2,
  Edit2,
  Eye,
  History,
  Lock,
  Plus,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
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
import { useErp, type WarehouseInput } from '@/context/ErpContext';
import { useToast } from '@/context/ToastContext';
import type {
  RejectedStockRecord,
  StockMovement,
  Warehouse,
  WarehouseStock,
} from '@/types';
import { formatDateTime } from '@/utils/formatters';
import {
  getAvailableStock,
  getWarehouseStockMap,
  resolveWarehouseStock,
} from '@/utils/inventoryHelpers';
import type {
  BatchStockOperationKind,
  StockOperationLineInput,
} from '@/utils/inventoryValidators';

type InventoryTab = 'stock' | 'warehouses' | 'movements' | 'rejected';

interface EnrichedStockRow {
  key: string;
  stock: WarehouseStock;
  available: number;
  warehouseName: string;
  warehouseCode: string;
  productName: string;
  sizeColour: string;
  costPrice: number;
}

const emptyWarehouseForm = (): WarehouseInput => ({
  name: '',
  code: '',
  address: '',
  city: '',
  state: '',
  storageLocation: '',
  contactPerson: '',
  phone: '',
  email: '',
  status: 'Active',
  isDefault: false,
});

export function InventoryPage() {
  const { state, actions } = useErp();
  const { session } = useAuth();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<InventoryTab>('stock');
  const [search, setSearch] = useState('');
  const [warehouseFilter, setWarehouseFilter] = useState('ALL');
  const [healthFilter, setHealthFilter] = useState<
    'ALL' | 'LOW' | 'OUT' | 'RESERVED' | 'DAMAGED'
  >('ALL');
  const [movementTypeFilter, setMovementTypeFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Stock Operation Modal
  const [opOpen, setOpOpen] = useState(false);
  const [opKind, setOpKind] = useState<BatchStockOperationKind>('stock-in');
  const [opWarehouseId, setOpWarehouseId] = useState(
    () => state.warehouses[0]?.id ?? ''
  );
  const [opTargetWarehouseId, setOpTargetWarehouseId] = useState(
    () => state.warehouses[1]?.id ?? ''
  );
  const [opRefId, setOpRefId] = useState('');
  const [opNotes, setOpNotes] = useState('');
  const [opLines, setOpLines] = useState<StockOperationLineInput[]>([]);
  const [opError, setOpError] = useState('');

  // Warehouse Add/Edit/View Modals
  const [whFormOpen, setWhFormOpen] = useState(false);
  const [editingWhId, setEditingWhId] = useState<string | null>(null);
  const [whForm, setWhForm] = useState<WarehouseInput>(emptyWarehouseForm);
  const [whError, setWhError] = useState('');
  const [viewWarehouse, setViewWarehouse] = useState<Warehouse | null>(null);

  // Threshold Modal
  const [thresholdTarget, setThresholdTarget] = useState<EnrichedStockRow | null>(
    null
  );
  const [thresholdValue, setThresholdValue] = useState(10);
  const [thresholdError, setThresholdError] = useState('');

  const allVariantOptions = useMemo(
    () =>
      state.products.flatMap((p) =>
        p.variants.map((v) => ({
          variantId: v.id,
          productId: p.id,
          sku: v.sku,
          label: `${v.sku} — ${p.name} (${v.size} / ${v.colour})`,
          sizeColour: `${v.size} / ${v.colour}`,
          productName: p.name,
          costPrice: v.costPrice,
        }))
      ),
    [state.products]
  );

  const variantMetaMap = useMemo(
    () => new Map(allVariantOptions.map((v) => [v.variantId, v])),
    [allVariantOptions]
  );

  // Resolve complete Variant x Warehouse inventory rows (missing records cleanly resolve to 0)
  const allEnrichedStockRows = useMemo<EnrichedStockRow[]>(() => {
    const rows: EnrichedStockRow[] = [];
    for (const wh of state.warehouses) {
      for (const v of allVariantOptions) {
        const stock = resolveWarehouseStock(state.warehouseStocks, wh.id, v.variantId, {
          productId: v.productId,
          sku: v.sku,
          defaultThreshold: state.settings.inventory.defaultLowStockThreshold,
        });
        rows.push({
          key: `${wh.id}::${v.variantId}`,
          stock,
          available: getAvailableStock(stock),
          warehouseName: wh.name,
          warehouseCode: wh.code,
          productName: v.productName,
          sizeColour: v.sizeColour,
          costPrice: v.costPrice,
        });
      }
    }
    return rows;
  }, [
    state.warehouses,
    state.warehouseStocks,
    state.settings.inventory.defaultLowStockThreshold,
    allVariantOptions,
  ]);

  const inventoryKpis = useMemo(() => {
    let total = 0;
    let available = 0;
    let reserved = 0;
    let damaged = 0;
    let lowCount = 0;
    let outCount = 0;
    let value = 0;

    for (const row of allEnrichedStockRows) {
      total += row.stock.totalStock;
      available += row.available;
      reserved += row.stock.reservedStock;
      damaged += row.stock.damagedStock;
      value += row.stock.totalStock * row.costPrice;
      if (row.available === 0) outCount += 1;
      if (row.available <= row.stock.minThreshold) lowCount += 1;
    }

    return { total, available, reserved, damaged, lowCount, outCount, value };
  }, [allEnrichedStockRows]);

  const warehouseMapStats = useMemo(
    () => getWarehouseStockMap(state.warehouseStocks, state.warehouses),
    [state.warehouseStocks, state.warehouses]
  );

  const filteredStockRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allEnrichedStockRows.filter((row) => {
      if (warehouseFilter !== 'ALL' && row.stock.warehouseId !== warehouseFilter) {
        return false;
      }
      if (healthFilter === 'LOW' && row.available > row.stock.minThreshold) return false;
      if (healthFilter === 'OUT' && row.available !== 0) return false;
      if (healthFilter === 'RESERVED' && row.stock.reservedStock === 0) return false;
      if (healthFilter === 'DAMAGED' && row.stock.damagedStock === 0) return false;
      if (!q) return true;
      return (
        row.stock.sku.toLowerCase().includes(q) ||
        row.productName.toLowerCase().includes(q) ||
        row.warehouseCode.toLowerCase().includes(q)
      );
    });
  }, [allEnrichedStockRows, search, warehouseFilter, healthFilter]);

  const filteredMovements = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.stockMovements.filter((m) => {
      if (warehouseFilter !== 'ALL' && m.warehouseId !== warehouseFilter) return false;
      if (movementTypeFilter !== 'ALL' && m.type !== movementTypeFilter) return false;
      if (!q) return true;
      return (
        m.sku.toLowerCase().includes(q) ||
        (m.referenceId ?? '').toLowerCase().includes(q) ||
        m.notes.toLowerCase().includes(q)
      );
    });
  }, [state.stockMovements, search, warehouseFilter, movementTypeFilter]);

  const pagedStockRows = filteredStockRows.slice(
    (page - 1) * pageSize,
    page * pageSize
  );
  const pagedMovements = filteredMovements.slice(
    (page - 1) * pageSize,
    page * pageSize
  );

  const openStockOperationModal = (
    kind: BatchStockOperationKind,
    presetRow?: EnrichedStockRow
  ) => {
    const defaultWh =
      presetRow?.stock.warehouseId ??
      state.warehouses.find((w) => w.isDefault)?.id ??
      state.warehouses[0]?.id ??
      '';
    const altWh =
      state.warehouses.find((w) => w.id !== defaultWh)?.id ?? defaultWh;
    const defaultVariant =
      presetRow?.stock.variantId ?? allVariantOptions[0]?.variantId ?? '';

    setOpKind(kind);
    setOpWarehouseId(defaultWh);
    setOpTargetWarehouseId(altWh);
    setOpRefId('');
    setOpNotes('');
    setOpLines(defaultVariant ? [{ variantId: defaultVariant, quantity: 1 }] : []);
    setOpError('');
    setOpOpen(true);
  };

  const handleAddOpLine = () => {
    const used = new Set(opLines.map((l) => l.variantId));
    const unused = allVariantOptions.find((v) => !used.has(v.variantId));
    const fallback = unused ?? allVariantOptions[0];
    if (!fallback) return;
    setOpLines((prev) => [...prev, { variantId: fallback.variantId, quantity: 1 }]);
  };

  const handleExecuteOperation = () => {
    setOpError('');
    const result = actions.executeStockOperation({
      kind: opKind,
      warehouseId: opWarehouseId,
      targetWarehouseId: opKind === 'transfer' ? opTargetWarehouseId : undefined,
      referenceId: opRefId,
      notes: opNotes,
      performedBy: session?.username ?? 'admin',
      lines: opLines,
    });

    if (!result.ok) {
      setOpError(result.error ?? 'Operation rejected.');
      return;
    }

    showToast({
      type: 'success',
      title: 'Inventory Updated',
      description: `Executed ${opKind} across ${opLines.length} variant line(s).`,
    });
    setOpOpen(false);
  };

  const openCreateWarehouse = () => {
    setEditingWhId(null);
    setWhForm(emptyWarehouseForm());
    setWhError('');
    setWhFormOpen(true);
  };

  const openEditWarehouse = (wh: Warehouse) => {
    setEditingWhId(wh.id);
    setWhForm({
      name: wh.name,
      code: wh.code,
      address: wh.address,
      city: wh.city,
      state: wh.state,
      storageLocation: wh.storageLocation,
      contactPerson: wh.contactPerson ?? '',
      phone: wh.phone ?? '',
      email: wh.email ?? '',
      status: wh.status,
      isDefault: wh.isDefault,
    });
    setWhError('');
    setWhFormOpen(true);
  };

  const handleSaveWarehouse = () => {
    setWhError('');
    const adminName = session?.username ?? 'admin';
    const result = editingWhId
      ? actions.updateWarehouse(editingWhId, whForm, adminName)
      : actions.createWarehouse(whForm, adminName);

    if (!result.ok) {
      setWhError(result.error ?? 'Unable to save warehouse.');
      return;
    }

    showToast({
      type: 'success',
      title: editingWhId ? 'Warehouse Updated' : 'Warehouse Added',
      description: `"${result.data?.name}" (${result.data?.code}) saved.`,
    });
    setWhFormOpen(false);
  };

  const handleSaveThreshold = () => {
    if (!thresholdTarget) return;
    setThresholdError('');
    const result = actions.updateStockThreshold(
      thresholdTarget.stock.warehouseId,
      thresholdTarget.stock.variantId,
      thresholdValue,
      session?.username ?? 'admin'
    );
    if (!result.ok) {
      setThresholdError(result.error ?? 'Invalid threshold.');
      return;
    }
    showToast({
      type: 'success',
      title: 'Threshold Updated',
      description: `${thresholdTarget.stock.sku} threshold set to ${thresholdValue}.`,
    });
    setThresholdTarget(null);
  };

  const stockColumns: DataColumn<EnrichedStockRow>[] = [
    {
      key: 'sku',
      header: 'Variant & SKU',
      sortable: true,
      sortValue: (r) => r.stock.sku,
      render: (r) => (
        <div>
          <p className="font-mono text-xs font-semibold text-[#172554]">{r.stock.sku}</p>
          <p className="text-xs font-medium text-[#1E293B]">{r.productName}</p>
          <p className="text-[11px] text-[#64748B]">{r.sizeColour}</p>
        </div>
      ),
    },
    {
      key: 'warehouse',
      header: 'Warehouse',
      sortable: true,
      sortValue: (r) => r.warehouseCode,
      render: (r) => (
        <div>
          <p className="font-semibold text-[#1E293B]">{r.warehouseCode}</p>
          <p className="text-xs text-[#64748B]">{r.warehouseName}</p>
        </div>
      ),
    },
    {
      key: 'total',
      header: 'Total',
      align: 'center',
      sortable: true,
      sortValue: (r) => r.stock.totalStock,
      render: (r) => <span className="font-semibold">{r.stock.totalStock}</span>,
    },
    {
      key: 'reserved',
      header: 'Reserved',
      align: 'center',
      sortable: true,
      sortValue: (r) => r.stock.reservedStock,
      render: (r) => <span className="text-[#4355DB]">{r.stock.reservedStock}</span>,
    },
    {
      key: 'damaged',
      header: 'Damaged',
      align: 'center',
      sortable: true,
      sortValue: (r) => r.stock.damagedStock,
      render: (r) => (
        <span className={r.stock.damagedStock > 0 ? 'font-semibold text-rose-600' : 'text-[#64748B]'}>
          {r.stock.damagedStock}
        </span>
      ),
    },
    {
      key: 'available',
      header: 'Available',
      align: 'center',
      sortable: true,
      sortValue: (r) => r.available,
      render: (r) => (
        <span className="font-bold text-[#172554]">{r.available}</span>
      ),
    },
    {
      key: 'threshold',
      header: 'Threshold',
      align: 'center',
      render: (r) => (
        <button
          type="button"
          onClick={() => {
            setThresholdTarget(r);
            setThresholdValue(r.stock.minThreshold);
            setThresholdError('');
          }}
          className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] px-2 py-0.5 text-xs text-[#475569] hover:border-[#4355DB]"
        >
          {r.stock.minThreshold}
          <SlidersHorizontal className="h-3 w-3" />
        </button>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      align: 'center',
      render: (r) => (
        <StatusBadge
          status={
            r.available === 0
              ? 'Out of Stock'
              : r.available <= r.stock.minThreshold
              ? 'Low Stock'
              : 'Active'
          }
        />
      ),
    },
    {
      key: 'actions',
      header: 'Quick Action',
      align: 'right',
      render: (r) => (
        <Button
          variant="outline"
          size="sm"
          onClick={() => openStockOperationModal('stock-in', r)}
        >
          Operate
        </Button>
      ),
    },
  ];

  const movementColumns: DataColumn<StockMovement>[] = [
    {
      key: 'time',
      header: 'Timestamp',
      sortable: true,
      sortValue: (m) => m.timestamp,
      render: (m) => (
        <span className="text-xs text-[#475569]">{formatDateTime(m.timestamp)}</span>
      ),
    },
    {
      key: 'type',
      header: 'Operation',
      render: (m) => <StatusBadge status={m.type} />,
    },
    {
      key: 'sku',
      header: 'SKU',
      render: (m) => (
        <span className="font-mono text-xs font-semibold text-[#172554]">{m.sku}</span>
      ),
    },
    {
      key: 'warehouse',
      header: 'Warehouse',
      render: (m) => (
        <span className="text-xs">
          {m.warehouseId}
          {m.targetWarehouseId ? ` ↔ ${m.targetWarehouseId}` : ''}
        </span>
      ),
    },
    {
      key: 'qty',
      header: 'Qty',
      align: 'center',
      render: (m) => <span className="font-semibold">{m.quantity}</span>,
    },
    {
      key: 'snapshot',
      header: 'Total (Before → After)',
      align: 'center',
      render: (m) => (
        <span className="text-xs text-[#475569]">
          {m.beforeTotal} → <strong>{m.afterTotal}</strong>
          <span className="ml-1 text-[#64748B]">
            (Res {m.beforeReserved}→{m.afterReserved}, Dmg {m.beforeDamaged}→{m.afterDamaged})
          </span>
        </span>
      ),
    },
    {
      key: 'notes',
      header: 'Reference / Notes',
      render: (m) => (
        <div className="max-w-xs text-xs">
          {m.referenceId && (
            <p className="font-mono font-semibold text-[#4355DB]">{m.referenceId}</p>
          )}
          <p className="truncate text-[#64748B]">{m.notes}</p>
        </div>
      ),
    },
  ];

  const rejectedColumns: DataColumn<RejectedStockRecord>[] = [
    {
      key: 'id',
      header: 'Record ID',
      render: (r) => <span className="font-mono text-xs font-semibold">{r.id}</span>,
    },
    {
      key: 'sku',
      header: 'SKU / Warehouse',
      render: (r) => (
        <div className="text-xs">
          <p className="font-mono font-semibold text-[#172554]">{r.sku}</p>
          <p className="text-[#64748B]">
            {r.warehouseId} • Return {r.returnId}
          </p>
        </div>
      ),
    },
    {
      key: 'qty',
      header: 'Rejected Qty',
      align: 'center',
      render: (r) => <span className="font-bold text-rose-700">{r.quantity}</span>,
    },
    {
      key: 'disposition',
      header: 'Disposition',
      align: 'center',
      render: (r) => <StatusBadge status={r.disposition} />,
    },
    {
      key: 'reason',
      header: 'Reason & Notes',
      render: (r) => (
        <div className="max-w-sm text-xs">
          <p className="font-medium text-[#1E293B]">{r.reason}</p>
          <p className="text-[#64748B]">{r.inspectionNotes}</p>
        </div>
      ),
    },
  ];

  return (
    <PageContainer>
      <PageHeader
        title="Inventory & Warehouse"
        subtitle="Track variant-wise and warehouse-wise stock with atomic validation. Available = Total − Reserved − Damaged."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              leftIcon={<Building2 className="h-4 w-4" />}
              onClick={openCreateWarehouse}
            >
              Add Warehouse
            </Button>
            <Button
              leftIcon={<ArrowLeftRight className="h-4 w-4" />}
              onClick={() => openStockOperationModal('stock-in')}
            >
              Stock Operation
            </Button>
          </div>
        }
      />

      {/* 7 Inventory KPIs */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        <StatCard
          label="Total Stock"
          value={inventoryKpis.total}
          icon={<Boxes className="h-4 w-4" />}
          accent="navy"
          highlight
        />
        <StatCard
          label="Available"
          value={inventoryKpis.available}
          icon={<Boxes className="h-4 w-4" />}
          accent="emerald"
        />
        <StatCard
          label="Reserved"
          value={inventoryKpis.reserved}
          icon={<Lock className="h-4 w-4" />}
          accent="blue"
        />
        <StatCard
          label="Damaged"
          value={inventoryKpis.damaged}
          icon={<ShieldAlert className="h-4 w-4" />}
          accent="amber"
        />
        <StatCard
          label="Low Stock"
          value={inventoryKpis.lowCount}
          icon={<AlertTriangle className="h-4 w-4" />}
          accent="amber"
        />
        <StatCard
          label="Out of Stock"
          value={inventoryKpis.outCount}
          icon={<AlertTriangle className="h-4 w-4" />}
          accent="purple"
        />
        <StatCard
          label="Stock Value"
          value={inventoryKpis.value}
          prefix="₹"
          icon={<Boxes className="h-4 w-4" />}
          accent="navy"
        />
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#E2E8F0] pb-3">
        {(
          [
            { id: 'stock', label: `Stock Levels (${allEnrichedStockRows.length})`, icon: Boxes },
            { id: 'warehouses', label: `Warehouses (${state.warehouses.length})`, icon: Building2 },
            { id: 'movements', label: `Movement History (${state.stockMovements.length})`, icon: History },
            { id: 'rejected', label: `Rejected Stock (${state.rejectedStocks.length})`, icon: ShieldAlert },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id);
                setPage(1);
              }}
              className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
                active
                  ? 'border-[#4355DB] bg-[#4355DB] text-white'
                  : 'border-[#E2E8F0] bg-white text-[#475569] hover:border-[#CBD5E1]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'stock' && (
        <>
          <SearchFilterBar
            searchValue={search}
            onSearchChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            searchPlaceholder="Search by SKU, product, or warehouse..."
            filters={
              <>
                <div className="w-44">
                  <Select
                    aria-label="Filter by warehouse"
                    value={warehouseFilter}
                    onChange={(e) => {
                      setWarehouseFilter(e.target.value);
                      setPage(1);
                    }}
                    options={[
                      { label: 'All Warehouses', value: 'ALL' },
                      ...state.warehouses.map((w) => ({
                        label: `${w.code} — ${w.city}`,
                        value: w.id,
                      })),
                    ]}
                  />
                </div>
                <div className="w-40">
                  <Select
                    aria-label="Filter by stock health"
                    value={healthFilter}
                    onChange={(e) => {
                      setHealthFilter(
                        e.target.value as 'ALL' | 'LOW' | 'OUT' | 'RESERVED' | 'DAMAGED'
                      );
                      setPage(1);
                    }}
                    options={[
                      { label: 'All Levels', value: 'ALL' },
                      { label: 'Low Stock', value: 'LOW' },
                      { label: 'Out of Stock', value: 'OUT' },
                      { label: 'Has Reserved', value: 'RESERVED' },
                      { label: 'Has Damaged', value: 'DAMAGED' },
                    ]}
                  />
                </div>
              </>
            }
            showReset={
              search.length > 0 || warehouseFilter !== 'ALL' || healthFilter !== 'ALL'
            }
            onReset={() => {
              setSearch('');
              setWarehouseFilter('ALL');
              setHealthFilter('ALL');
              setPage(1);
            }}
          />

          <DataTable
            data={pagedStockRows}
            columns={stockColumns}
            rowKey={(r) => r.key}
            emptyTitle="No inventory records match"
            emptyDescription="Clear filters or add a product/warehouse."
          />

          <Pagination
            page={page}
            pageSize={pageSize}
            totalItems={filteredStockRows.length}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </>
      )}

      {activeTab === 'warehouses' && (
        <div className="grid gap-4 md:grid-cols-2">
          {state.warehouses.map((wh) => {
            const stats = warehouseMapStats[wh.id] ?? {
              total: 0,
              available: 0,
              reserved: 0,
              damaged: 0,
            };
            return (
              <div
                key={wh.id}
                className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-[#172554] px-2 py-0.5 font-mono text-xs font-bold text-white">
                        {wh.code}
                      </span>
                      <h3 className="text-base font-semibold text-[#1E293B]">
                        {wh.name}
                      </h3>
                      {wh.isDefault && (
                        <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-[#4355DB]">
                          Default
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-[#64748B]">
                      {wh.address}, {wh.city}, {wh.state} • {wh.storageLocation}
                    </p>
                    {(wh.contactPerson || wh.phone || wh.email) && (
                      <p className="mt-1 text-xs text-[#475569]">
                        Contact: {wh.contactPerson ?? 'N/A'} • {wh.phone ?? ''} •{' '}
                        {wh.email ?? ''}
                      </p>
                    )}
                  </div>
                  <StatusBadge status={wh.status} />
                </div>

                <div className="mt-4 grid grid-cols-4 gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-center text-xs">
                  <div>
                    <p className="text-[#64748B]">Total</p>
                    <p className="mt-0.5 font-bold text-[#172554]">{stats.total}</p>
                  </div>
                  <div>
                    <p className="text-[#64748B]">Available</p>
                    <p className="mt-0.5 font-bold text-emerald-700">{stats.available}</p>
                  </div>
                  <div>
                    <p className="text-[#64748B]">Reserved</p>
                    <p className="mt-0.5 font-bold text-[#4355DB]">{stats.reserved}</p>
                  </div>
                  <div>
                    <p className="text-[#64748B]">Damaged</p>
                    <p className="mt-0.5 font-bold text-rose-600">{stats.damaged}</p>
                  </div>
                </div>

                <div className="mt-4 flex justify-end gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<Eye className="h-3.5 w-3.5" />}
                    onClick={() => setViewWarehouse(wh)}
                  >
                    View Details
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<Edit2 className="h-3.5 w-3.5" />}
                    onClick={() => openEditWarehouse(wh)}
                  >
                    Edit
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {activeTab === 'movements' && (
        <>
          <SearchFilterBar
            searchValue={search}
            onSearchChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            searchPlaceholder="Search movements by SKU, reference, or notes..."
            filters={
              <>
                <div className="w-40">
                  <Select
                    aria-label="Filter movement warehouse"
                    value={warehouseFilter}
                    onChange={(e) => {
                      setWarehouseFilter(e.target.value);
                      setPage(1);
                    }}
                    options={[
                      { label: 'All Warehouses', value: 'ALL' },
                      ...state.warehouses.map((w) => ({ label: w.code, value: w.id })),
                    ]}
                  />
                </div>
                <div className="w-44">
                  <Select
                    aria-label="Filter movement type"
                    value={movementTypeFilter}
                    onChange={(e) => {
                      setMovementTypeFilter(e.target.value);
                      setPage(1);
                    }}
                    options={[
                      { label: 'All Operations', value: 'ALL' },
                      { label: 'Stock In', value: 'stock-in' },
                      { label: 'Stock Out', value: 'stock-out' },
                      { label: 'Adjustment', value: 'adjustment' },
                      { label: 'Reservation', value: 'reservation' },
                      { label: 'Release', value: 'release' },
                      { label: 'Transfer Out', value: 'transfer-out' },
                      { label: 'Transfer In', value: 'transfer-in' },
                      { label: 'Damaged', value: 'damaged' },
                      { label: 'Dispatch', value: 'dispatch' },
                      { label: 'Purchase Receipt', value: 'purchase-receipt' },
                    ]}
                  />
                </div>
              </>
            }
            showReset={
              search.length > 0 ||
              warehouseFilter !== 'ALL' ||
              movementTypeFilter !== 'ALL'
            }
            onReset={() => {
              setSearch('');
              setWarehouseFilter('ALL');
              setMovementTypeFilter('ALL');
              setPage(1);
            }}
          />

          <DataTable
            data={pagedMovements}
            columns={movementColumns}
            rowKey={(m) => m.id}
            emptyTitle="No stock movements recorded"
            emptyDescription="Perform a stock operation to view movement history."
          />

          <Pagination
            page={page}
            pageSize={pageSize}
            totalItems={filteredMovements.length}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </>
      )}

      {activeTab === 'rejected' && (
        <div className="space-y-3">
          <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-4 py-3 text-xs text-rose-800">
            <strong>Rejected Inventory Isolation:</strong> Rejected returned goods are tracked
            strictly separately and are never included in Total Stock, Reserved Stock, or Available Stock.
          </div>
          <DataTable
            data={state.rejectedStocks}
            columns={rejectedColumns}
            rowKey={(r) => r.id}
            emptyTitle="No rejected stock records"
            emptyDescription="Rejected items from return inspections will appear here."
          />
        </div>
      )}

      {/* Atomic Stock Operation Modal */}
      <Modal
        open={opOpen}
        onClose={() => setOpOpen(false)}
        title="Execute Warehouse Stock Operation"
        subtitle="Atomic validation: if any line fails safety checks, zero stock rows are modified."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setOpOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleExecuteOperation}>Apply Stock Operation</Button>
          </>
        }
      >
        <div className="space-y-4">
          {opError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
            >
              {opError}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Operation Type" htmlFor="op-kind" required>
              <Select
                id="op-kind"
                value={opKind}
                onChange={(e) => {
                  setOpKind(e.target.value as BatchStockOperationKind);
                  setOpError('');
                }}
                options={[
                  { label: 'Stock In (+)', value: 'stock-in' },
                  { label: 'Stock Out (-)', value: 'stock-out' },
                  { label: 'Stock Adjustment (+/-)', value: 'adjustment' },
                  { label: 'Stock Reservation', value: 'reservation' },
                  { label: 'Reservation Release', value: 'release' },
                  { label: 'Warehouse Transfer', value: 'transfer' },
                  { label: 'Mark Damaged', value: 'damaged' },
                ]}
              />
            </FormField>

            <FormField
              label={opKind === 'transfer' ? 'Source Warehouse' : 'Warehouse'}
              htmlFor="op-wh"
              required
            >
              <Select
                id="op-wh"
                value={opWarehouseId}
                onChange={(e) => setOpWarehouseId(e.target.value)}
                options={state.warehouses.map((w) => ({
                  label: `${w.code} — ${w.name}`,
                  value: w.id,
                }))}
              />
            </FormField>

            {opKind === 'transfer' && (
              <FormField label="Destination Warehouse" htmlFor="op-target-wh" required>
                <Select
                  id="op-target-wh"
                  value={opTargetWarehouseId}
                  onChange={(e) => setOpTargetWarehouseId(e.target.value)}
                  options={state.warehouses.map((w) => ({
                    label: `${w.code} — ${w.name}`,
                    value: w.id,
                  }))}
                />
              </FormField>
            )}

            <FormField label="Reference ID (Optional)" htmlFor="op-ref">
              <Input
                id="op-ref"
                value={opRefId}
                onChange={(e) => setOpRefId(e.target.value)}
                placeholder="e.g. BATCH-01 or RES-901"
              />
            </FormField>
          </div>

          <FormField label="Operation Notes" htmlFor="op-notes">
            <Input
              id="op-notes"
              value={opNotes}
              onChange={(e) => setOpNotes(e.target.value)}
              placeholder="Reason or rack bin details..."
            />
          </FormField>

          <div className="space-y-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-[#172554]">
                Variant Lines (All Validated Atomically)
              </span>
              <Button
                variant="outline"
                size="sm"
                leftIcon={<Plus className="h-3.5 w-3.5" />}
                onClick={handleAddOpLine}
              >
                Add Line
              </Button>
            </div>

            {opLines.map((line, idx) => {
              const stk = resolveWarehouseStock(
                state.warehouseStocks,
                opWarehouseId,
                line.variantId
              );
              const meta = variantMetaMap.get(line.variantId);
              return (
                <div
                  key={`${line.variantId}-${idx}`}
                  className="grid items-end gap-2 rounded-lg border border-[#E2E8F0] bg-white p-2.5 sm:grid-cols-12"
                >
                  <div className="sm:col-span-7">
                    <FormField
                      label={`Variant (Avail: ${getAvailableStock(stk)}, Res: ${stk.reservedStock})`}
                    >
                      <Select
                        aria-label={`Operation variant ${idx + 1}`}
                        value={line.variantId}
                        onChange={(e) =>
                          setOpLines((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, variantId: e.target.value } : item
                            )
                          )
                        }
                        options={allVariantOptions.map((v) => ({
                          label: v.label,
                          value: v.variantId,
                        }))}
                      />
                    </FormField>
                  </div>
                  <div className="sm:col-span-4">
                    <FormField
                      label={opKind === 'adjustment' ? 'Delta (+/-)' : 'Quantity'}
                    >
                      <Input
                        aria-label={`Operation quantity ${idx + 1}`}
                        type="number"
                        value={line.quantity}
                        onChange={(e) =>
                          setOpLines((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, quantity: Number(e.target.value) }
                                : item
                            )
                          )
                        }
                      />
                    </FormField>
                  </div>
                  <div className="flex justify-end sm:col-span-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={opLines.length <= 1}
                      aria-label={`Remove line ${meta?.sku ?? idx + 1}`}
                      className="text-rose-600"
                      onClick={() =>
                        setOpLines((prev) => prev.filter((_, i) => i !== idx))
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </Modal>

      {/* Add/Edit Warehouse Modal */}
      <Modal
        open={whFormOpen}
        onClose={() => setWhFormOpen(false)}
        title={editingWhId ? 'Edit Warehouse' : 'Add Warehouse'}
        subtitle="New warehouses initialize all existing product variants at 0 stock."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setWhFormOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSaveWarehouse}>
              {editingWhId ? 'Save Warehouse' : 'Create Warehouse'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {whError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
            >
              {whError}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Warehouse Name" htmlFor="wh-name" required>
              <Input
                id="wh-name"
                value={whForm.name}
                onChange={(e) =>
                  setWhForm((prev) => ({ ...prev, name: e.target.value }))
                }
                placeholder="e.g. Mumbai West Fulfilment Hub"
              />
            </FormField>

            <FormField label="Warehouse Code" htmlFor="wh-code" required>
              <Input
                id="wh-code"
                value={whForm.code}
                onChange={(e) =>
                  setWhForm((prev) => ({ ...prev, code: e.target.value }))
                }
                placeholder="e.g. BOM-03"
              />
            </FormField>

            <FormField label="Address" htmlFor="wh-addr">
              <Input
                id="wh-addr"
                value={whForm.address}
                onChange={(e) =>
                  setWhForm((prev) => ({ ...prev, address: e.target.value }))
                }
                placeholder="Industrial plot / street"
              />
            </FormField>

            <FormField label="Storage Location / Bays" htmlFor="wh-loc">
              <Input
                id="wh-loc"
                value={whForm.storageLocation}
                onChange={(e) =>
                  setWhForm((prev) => ({
                    ...prev,
                    storageLocation: e.target.value,
                  }))
                }
                placeholder="e.g. Aisles M1–M4"
              />
            </FormField>

            <FormField label="City" htmlFor="wh-city">
              <Input
                id="wh-city"
                value={whForm.city}
                onChange={(e) =>
                  setWhForm((prev) => ({ ...prev, city: e.target.value }))
                }
              />
            </FormField>

            <FormField label="State" htmlFor="wh-state">
              <Input
                id="wh-state"
                value={whForm.state}
                onChange={(e) =>
                  setWhForm((prev) => ({ ...prev, state: e.target.value }))
                }
              />
            </FormField>

            <FormField label="Contact Person" htmlFor="wh-contact">
              <Input
                id="wh-contact"
                value={whForm.contactPerson ?? ''}
                onChange={(e) =>
                  setWhForm((prev) => ({
                    ...prev,
                    contactPerson: e.target.value,
                  }))
                }
              />
            </FormField>

            <FormField label="Contact Phone" htmlFor="wh-phone">
              <Input
                id="wh-phone"
                value={whForm.phone ?? ''}
                onChange={(e) =>
                  setWhForm((prev) => ({ ...prev, phone: e.target.value }))
                }
              />
            </FormField>

            <FormField label="Contact Email" htmlFor="wh-email">
              <Input
                id="wh-email"
                value={whForm.email ?? ''}
                onChange={(e) =>
                  setWhForm((prev) => ({ ...prev, email: e.target.value }))
                }
              />
            </FormField>

            <FormField label="Status" htmlFor="wh-status">
              <Select
                id="wh-status"
                value={whForm.status}
                onChange={(e) =>
                  setWhForm((prev) => ({
                    ...prev,
                    status: e.target.value as 'Active' | 'Inactive',
                  }))
                }
                options={[
                  { label: 'Active', value: 'Active' },
                  { label: 'Inactive', value: 'Inactive' },
                ]}
              />
            </FormField>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#475569]">
            <input
              type="checkbox"
              checked={whForm.isDefault}
              onChange={(e) =>
                setWhForm((prev) => ({ ...prev, isDefault: e.target.checked }))
              }
              className="h-4 w-4 rounded border-[#CBD5E1] text-[#4355DB]"
            />
            <span>Set as default fulfilment warehouse</span>
          </label>
        </div>
      </Modal>

      {/* Warehouse Details Modal */}
      <Modal
        open={Boolean(viewWarehouse)}
        onClose={() => setViewWarehouse(null)}
        title={viewWarehouse?.name ?? 'Warehouse Details'}
        subtitle={viewWarehouse ? `Code: ${viewWarehouse.code}` : ''}
        size="md"
        footer={
          <Button variant="outline" onClick={() => setViewWarehouse(null)}>
            Close
          </Button>
        }
      >
        {viewWarehouse && (
          <div className="space-y-3 text-sm text-[#475569]">
            <p>
              <strong>Address:</strong> {viewWarehouse.address}, {viewWarehouse.city},{' '}
              {viewWarehouse.state}
            </p>
            <p>
              <strong>Storage Bays:</strong> {viewWarehouse.storageLocation}
            </p>
            <p>
              <strong>Contact:</strong> {viewWarehouse.contactPerson ?? 'N/A'} •{' '}
              {viewWarehouse.phone ?? 'N/A'} • {viewWarehouse.email ?? 'N/A'}
            </p>
            <div className="pt-1">
              <StatusBadge status={viewWarehouse.status} />
            </div>
          </div>
        )}
      </Modal>

      {/* Threshold Modal */}
      <Modal
        open={Boolean(thresholdTarget)}
        onClose={() => setThresholdTarget(null)}
        title="Update Low Stock Threshold"
        subtitle={
          thresholdTarget
            ? `${thresholdTarget.stock.sku} at ${thresholdTarget.warehouseCode}`
            : ''
        }
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setThresholdTarget(null)}>
              Cancel
            </Button>
            <Button onClick={handleSaveThreshold}>Save Threshold</Button>
          </>
        }
      >
        <div className="space-y-3">
          {thresholdError && (
            <p className="text-xs font-medium text-rose-600">{thresholdError}</p>
          )}
          <FormField label="Minimum Available Stock Threshold" htmlFor="thr-val" required>
            <Input
              id="thr-val"
              type="number"
              min={0}
              value={thresholdValue}
              onChange={(e) => setThresholdValue(Number(e.target.value))}
            />
          </FormField>
        </div>
      </Modal>
    </PageContainer>
  );
}
