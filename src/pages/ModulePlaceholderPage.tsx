import { useState } from 'react';
import {
  CheckCircle2,
  Database,
  Layers,
  Package,
  RotateCcw,
  ShoppingCart,
} from 'lucide-react';
import {
  Button,
  ConfirmDialog,
  DataTable,
  DemoBanner,
  PageContainer,
  PageHeader,
  Pagination,
  SearchFilterBar,
  StatCard,
  StatusBadge,
  type DataColumn,
} from '@/components/common';
import { SIDEBAR_NAV_ITEMS } from '@/components/layout/navConfig';
import { useErp, ERP_STORAGE_KEY } from '@/context/ErpContext';
import { useToast } from '@/context/ToastContext';
import type { ErpModuleKey } from '@/types';
import { formatINR } from '@/utils/formatters';
import { getAvailableStock } from '@/utils/inventoryHelpers';
import { deriveOrderPaymentStatus } from '@/utils/paymentStatus';

interface PreviewRow {
  id: string;
  title: string;
  meta: string;
  amountOrCount: string;
  status: string;
}

export function ModulePlaceholderPage({ moduleKey }: { moduleKey: ErpModuleKey }) {
  const { state, storageStatus, actions } = useErp();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [resetOpen, setResetOpen] = useState(false);

  const navConfig =
    SIDEBAR_NAV_ITEMS.find((item) => item.key === moduleKey) ?? SIDEBAR_NAV_ITEMS[0];

  const totalAvailableUnits = state.warehouseStocks.reduce(
    (sum, stock) => sum + getAvailableStock(stock),
    0
  );
  const totalRevenue = state.orders.reduce((sum, ord) => sum + ord.totalAmount, 0);

  // Read-only snapshot rows drawn directly from unified ErpState to verify shared wiring
  const previewRows: PreviewRow[] = (() => {
    switch (moduleKey) {
      case 'products':
        return state.products.map((p) => ({
          id: p.id,
          title: p.name,
          meta: `${p.brand} • ${p.variants.length} variant(s)`,
          amountOrCount: formatINR(p.discountPrice ?? p.sellingPrice),
          status: p.status,
        }));
      case 'categories':
        return state.categories.map((c) => ({
          id: c.id,
          title: c.name,
          meta: `${c.subcategories.length} subcategories`,
          amountOrCount: `${
            state.products.filter((p) => p.categoryId === c.id).length
          } products`,
          status: c.status,
        }));
      case 'inventory':
        return state.warehouseStocks.map((s) => ({
          id: s.sku,
          title: `Warehouse ${s.warehouseId}`,
          meta: `Total ${s.totalStock} • Reserved ${s.reservedStock} • Damaged ${s.damagedStock}`,
          amountOrCount: `${getAvailableStock(s)} avail`,
          status: getAvailableStock(s) <= s.minThreshold ? 'Low Stock' : 'Active',
        }));
      case 'customers':
        return state.customers.map((c) => ({
          id: c.id,
          title: c.name,
          meta: `${c.email} • ${c.phone}`,
          amountOrCount: `${state.orders.filter((o) => o.customerId === c.id).length} orders`,
          status: c.status,
        }));
      case 'payments':
        return state.payments.map((p) => ({
          id: p.id,
          title: `${p.orderId} (${p.method})`,
          meta: p.transactionRef,
          amountOrCount: formatINR(p.amount),
          status: p.status,
        }));
      case 'invoices':
        return state.invoices.map((inv) => ({
          id: inv.invoiceNumber,
          title: inv.buyerInfo.name,
          meta: `Order ${inv.orderId} • ${inv.invoiceDate}`,
          amountOrCount: formatINR(inv.totalAmount),
          status: inv.status,
        }));
      case 'shipping':
        return state.shipments.map((s) => ({
          id: s.id,
          title: `${s.courierPartner} (${s.trackingNumber})`,
          meta: `Order ${s.orderId}`,
          amountOrCount: `${s.items.reduce((sum, i) => sum + i.quantity, 0)} units`,
          status: s.status,
        }));
      case 'returns':
        return state.returns.map((r) => ({
          id: r.id,
          title: `${r.requestType} • ${r.sku}`,
          meta: `Order ${r.orderId} • Item ${r.orderItemId}`,
          amountOrCount: `${r.quantity} unit(s)`,
          status: r.returnStatus,
        }));
      case 'offers':
        return state.coupons.map((cp) => ({
          id: cp.code,
          title: cp.description,
          meta: `Min ${formatINR(cp.minPurchase)} • Used ${cp.usedCount}/${cp.usageLimit}`,
          amountOrCount:
            cp.discountType === 'Percentage'
              ? `${cp.discountValue}%`
              : formatINR(cp.discountValue),
          status: cp.status,
        }));
      case 'suppliers':
        return state.suppliers.map((sup) => ({
          id: sup.id,
          title: sup.companyName,
          meta: `${sup.contactPerson} • ${sup.city}, ${sup.state}`,
          amountOrCount: `${sup.suppliedProductIds.length} products`,
          status: sup.status,
        }));
      case 'purchases':
        return state.purchaseOrders.map((po) => ({
          id: po.id,
          title: `Supplier ${po.supplierId} → ${po.warehouseId}`,
          meta: `${po.items.length} line item(s) • ETA ${po.expectedDelivery}`,
          amountOrCount: formatINR(po.totalAmount),
          status: po.status,
        }));
      case 'staff':
        return state.staff.map((st) => ({
          id: st.id,
          title: st.name,
          meta: `${st.role} • ${st.department}`,
          amountOrCount: st.email,
          status: st.status,
        }));
      case 'auditLogs':
        return state.auditLogs.map((log) => ({
          id: log.id,
          title: `${log.action} (${log.module})`,
          meta: log.description,
          amountOrCount: `${log.date} ${log.time}`,
          status: 'Completed',
        }));
      case 'notifications':
        return state.notifications.map((n) => ({
          id: n.id,
          title: n.title,
          meta: n.message,
          amountOrCount: n.category,
          status: n.isRead ? 'Completed' : 'Pending',
        }));
      default:
        return state.orders.map((ord) => ({
          id: ord.id,
          title: `${ord.items.length} item(s) • ${ord.preferredPaymentMethod}`,
          meta: `Payment: ${deriveOrderPaymentStatus(ord.id, state.payments)} • Reservation: ${ord.stockReservationStatus}`,
          amountOrCount: formatINR(ord.totalAmount),
          status: ord.orderStatus,
        }));
    }
  })();

  const filteredRows = previewRows.filter((row) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      row.id.toLowerCase().includes(q) ||
      row.title.toLowerCase().includes(q) ||
      row.meta.toLowerCase().includes(q)
    );
  });

  const pagedRows = filteredRows.slice((page - 1) * pageSize, page * pageSize);

  const columns: DataColumn<PreviewRow>[] = [
    {
      key: 'id',
      header: 'Record ID',
      sortable: true,
      sortValue: (r) => r.id,
      render: (r) => <span className="font-mono text-xs font-semibold text-[#172554]">{r.id}</span>,
    },
    {
      key: 'title',
      header: 'Summary',
      sortable: true,
      sortValue: (r) => r.title,
      render: (r) => (
        <div>
          <p className="font-medium text-[#1E293B]">{r.title}</p>
          <p className="text-xs text-[#64748B]">{r.meta}</p>
        </div>
      ),
    },
    {
      key: 'value',
      header: 'Metric / Value',
      align: 'right',
      render: (r) => <span className="font-medium text-[#1E293B]">{r.amountOrCount}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      align: 'center',
      render: (r) => <StatusBadge status={r.status} />,
    },
  ];

  const handleResetDemo = () => {
    actions.resetDemoData();
    setResetOpen(false);
    showToast({
      type: 'success',
      title: 'Demo Dataset Restored',
      description: `Reset ${ERP_STORAGE_KEY} to initial seed state.`,
    });
  };

  return (
    <PageContainer>
      <PageHeader
        title={navConfig.label}
        subtitle={navConfig.summary}
        badge={`${navConfig.phase} Module`}
        actions={
          moduleKey === 'settings' ? (
            <Button
              variant="outline"
              size="sm"
              leftIcon={<RotateCcw className="h-4 w-4" />}
              onClick={() => setResetOpen(true)}
            >
              Reset Demo Data
            </Button>
          ) : undefined
        }
      />

      <DemoBanner
        message={`Phase 2 Shared Architecture Shell — This "${navConfig.label}" route is connected to unified ErpContext (${ERP_STORAGE_KEY}). Full ${navConfig.phase} operational workflows will be added next.`}
      />

      {/* Shared Context Metrics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Seeded Products"
          value={state.products.length}
          subtitle={`${state.categories.length} textile categories`}
          icon={<Package className="h-5 w-5" />}
          accent="navy"
          highlight
        />
        <StatCard
          label="Available Stock"
          value={totalAvailableUnits}
          subtitle={`Across ${state.warehouses.length} warehouses`}
          icon={<Layers className="h-5 w-5" />}
          accent="blue"
        />
        <StatCard
          label="Online Orders"
          value={state.orders.length}
          subtitle="Shared order & payment state"
          icon={<ShoppingCart className="h-5 w-5" />}
          accent="purple"
        />
        <StatCard
          label="Order Book Value"
          value={totalRevenue}
          prefix="₹"
          subtitle={`Storage: ${storageStatus}`}
          icon={<Database className="h-5 w-5" />}
          accent="emerald"
        />
      </div>

      {/* LocalStorage & Phase 2 Architecture Status Card */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white px-4 py-3 text-xs text-[#475569]">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          <span>
            Connected to <strong>ErpContext</strong> • Schema v{state.schemaVersion} • Key:{' '}
            <code className="rounded bg-[#F8FAFC] px-1.5 py-0.5 font-semibold text-[#172554]">
              {ERP_STORAGE_KEY}
            </code>{' '}
            ({storageStatus})
          </span>
        </div>
        <Button
          variant="ghost"
          size="sm"
          leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
          onClick={() => setResetOpen(true)}
        >
          Test Safe Reset
        </Button>
      </div>

      {/* Reusable Search + DataTable + Pagination Preview */}
      <SearchFilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder={`Search ${navConfig.label.toLowerCase()} seed snapshot...`}
        showReset={search.length > 0}
        onReset={() => {
          setSearch('');
          setPage(1);
        }}
      />

      <DataTable
        data={pagedRows}
        columns={columns}
        rowKey={(row) => row.id}
        emptyTitle={`No matching ${navConfig.label.toLowerCase()} records`}
        emptyDescription="Clear the search filter or reset demo data to inspect the shared seed snapshot."
      />

      <Pagination
        page={page}
        pageSize={pageSize}
        totalItems={filteredRows.length}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
        pageSizeOptions={[5, 10, 20]}
      />

      <ConfirmDialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        onConfirm={handleResetDemo}
        title="Reset Demo Data?"
        message="This will clear local edits in LocalStorage and restore the initial Textile ERP sample dataset."
        confirmLabel="Restore Seed Data"
        variant="primary"
      />
    </PageContainer>
  );
}
