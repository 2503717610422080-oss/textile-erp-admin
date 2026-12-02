import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  IndianRupee,
  Package,
  RotateCcw,
  ShoppingCart,
  Users,
  Warehouse as WarehouseIcon,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Button,
  DataTable,
  DemoBanner,
  EmptyState,
  PageContainer,
  PageHeader,
  Select,
  StatCard,
  StatusBadge,
  type DataColumn,
} from '@/components/common';
import { AnimatedList } from '@/components/ui/unlumen/AnimatedList';
import { useErpState } from '@/context/ErpContext';
import type { Order } from '@/types';
import { formatDate, formatINR } from '@/utils/formatters';
import { getAvailableStock, getWarehouseStockMap } from '@/utils/inventoryHelpers';
import { deriveOrderPaymentStatus } from '@/utils/paymentStatus';

type DatePreset = 'all' | 'nov-2026' | 'last-7' | 'last-30' | 'custom';

const CHART_COLORS = ['#4355DB', '#172554', '#7C3AED', '#0F766E', '#D97706', '#DC2626'];

export function DashboardPage() {
  const state = useErpState();

  const [preset, setPreset] = useState<DatePreset>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const referenceMaxDate = useMemo(() => {
    const dates = state.orders.map((o) => o.orderDate).sort();
    return dates[dates.length - 1] ?? '2026-11-30';
  }, [state.orders]);

  const activeRange = useMemo(() => {
    if (preset === 'all') return { start: '', end: '' };
    if (preset === 'nov-2026') return { start: '2026-11-01', end: '2026-11-30' };
    if (preset === 'custom') return { start: fromDate, end: toDate };

    const endMs = new Date(referenceMaxDate).getTime();
    const days = preset === 'last-7' ? 7 : 30;
    const startDate = new Date(endMs - days * 86_400_000).toISOString().slice(0, 10);
    return { start: startDate, end: referenceMaxDate };
  }, [preset, fromDate, toDate, referenceMaxDate]);

  const filteredOrders = useMemo(() => {
    return state.orders.filter((ord) => {
      if (activeRange.start && ord.orderDate < activeRange.start) return false;
      if (activeRange.end && ord.orderDate > activeRange.end) return false;
      return true;
    });
  }, [state.orders, activeRange]);

  const filteredReturns = useMemo(() => {
    return state.returns.filter((ret) => {
      if (activeRange.start && ret.requestDate < activeRange.start) return false;
      if (activeRange.end && ret.requestDate > activeRange.end) return false;
      return true;
    });
  }, [state.returns, activeRange]);

  // Maps for lookups
  const variantCostMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const product of state.products) {
      for (const variant of product.variants) {
        map.set(variant.id, variant.costPrice);
      }
    }
    return map;
  }, [state.products]);

  const productMap = useMemo(
    () => new Map(state.products.map((p) => [p.id, p])),
    [state.products]
  );

  const categoryMap = useMemo(
    () => new Map(state.categories.map((c) => [c.id, c])),
    [state.categories]
  );

  const customerMap = useMemo(
    () => new Map(state.customers.map((c) => [c.id, c])),
    [state.customers]
  );

  // 8 KPI Calculations (100% derived from shared state)
  const kpis = useMemo(() => {
    const activeOrders = filteredOrders.filter((o) => o.orderStatus !== 'Cancelled');
    const totalRevenue = activeOrders.reduce((sum, o) => sum + o.totalAmount, 0);
    const filteredOrderIds = new Set(filteredOrders.map((o) => o.id));
    const settledRevenue = state.payments.reduce((sum, tx) => {
      if (!filteredOrderIds.has(tx.orderId)) return sum;
      if (
        tx.status === 'Paid' ||
        tx.status === 'Partially Refunded' ||
        tx.status === 'Refunded'
      ) {
        return sum + Math.max(0, tx.amount - tx.refundedAmount);
      }
      return sum;
    }, 0);
    const pendingOrders = filteredOrders.filter((o) =>
      ['Pending', 'Confirmed', 'Processing', 'Packed'].includes(o.orderStatus)
    ).length;
    const completedOrders = filteredOrders.filter(
      (o) => o.orderStatus === 'Delivered'
    ).length;

    const inventoryValue = state.warehouseStocks.reduce((sum, s) => {
      const unitCost = variantCostMap.get(s.variantId) ?? 0;
      return sum + s.totalStock * unitCost;
    }, 0);

    const lowStockProductIds = new Set(
      state.warehouseStocks
        .filter((s) => getAvailableStock(s) <= s.minThreshold)
        .map((s) => s.productId)
    );

    return {
      totalRevenue,
      settledRevenue,
      totalOrders: filteredOrders.length,
      pendingOrders,
      completedOrders,
      totalCustomers: state.customers.length,
      totalProducts: state.products.length,
      inventoryValue,
      lowStockProducts: lowStockProductIds.size,
    };
  }, [
    filteredOrders,
    state.payments,
    state.warehouseStocks,
    state.customers.length,
    state.products.length,
    variantCostMap,
  ]);

  // Chart 1: Revenue Overview (by order date)
  const revenueOverviewData = useMemo(() => {
    const byDate = new Map<string, number>();
    for (const ord of filteredOrders) {
      if (ord.orderStatus === 'Cancelled') continue;
      byDate.set(ord.orderDate, (byDate.get(ord.orderDate) ?? 0) + ord.totalAmount);
    }
    return Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, revenue]) => ({ date: formatDate(date), revenue }));
  }, [filteredOrders]);

  // Chart 2: Monthly Sales Trends
  const monthlyTrendsData = useMemo(() => {
    const byMonth = new Map<string, { month: string; sales: number; orders: number }>();
    for (const ord of filteredOrders) {
      const key = ord.orderDate.slice(0, 7);
      const entry = byMonth.get(key) ?? { month: key, sales: 0, orders: 0 };
      if (ord.orderStatus !== 'Cancelled') {
        entry.sales += ord.totalAmount;
      }
      entry.orders += 1;
      byMonth.set(key, entry);
    }
    return Array.from(byMonth.values()).sort((a, b) => a.month.localeCompare(b.month));
  }, [filteredOrders]);

  // Chart 3: Orders by Status
  const ordersByStatusData = useMemo(() => {
    const counts = new Map<string, number>();
    for (const ord of filteredOrders) {
      counts.set(ord.orderStatus, (counts.get(ord.orderStatus) ?? 0) + 1);
    }
    return Array.from(counts.entries()).map(([name, value]) => ({ name, value }));
  }, [filteredOrders]);

  // Chart 4: Best-Selling Products
  const bestSellingData = useMemo(() => {
    const productSales = new Map<string, { name: string; units: number; revenue: number }>();
    for (const ord of filteredOrders) {
      if (ord.orderStatus === 'Cancelled') continue;
      for (const item of ord.items) {
        const prod = productMap.get(item.productId);
        const label = prod ? prod.name.slice(0, 18) : item.sku;
        const curr = productSales.get(item.productId) ?? {
          name: label,
          units: 0,
          revenue: 0,
        };
        curr.units += item.quantity;
        curr.revenue += item.lineTotal;
        productSales.set(item.productId, curr);
      }
    }
    return Array.from(productSales.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
  }, [filteredOrders, productMap]);

  // Chart 5: Category Sales
  const categorySalesData = useMemo(() => {
    const catTotals = new Map<string, { category: string; sales: number }>();
    for (const ord of filteredOrders) {
      if (ord.orderStatus === 'Cancelled') continue;
      for (const item of ord.items) {
        const prod = productMap.get(item.productId);
        const cat = prod ? categoryMap.get(prod.categoryId) : undefined;
        const catName = cat?.name ?? 'Other';
        const curr = catTotals.get(catName) ?? { category: catName, sales: 0 };
        curr.sales += item.lineTotal;
        catTotals.set(catName, curr);
      }
    }
    return Array.from(catTotals.values()).sort((a, b) => b.sales - a.sales);
  }, [filteredOrders, productMap, categoryMap]);

  // Chart 6: Inventory Distribution by Warehouse
  const inventoryDistData = useMemo(() => {
    const whMap = getWarehouseStockMap(state.warehouseStocks, state.warehouses);
    return state.warehouses.map((wh) => ({
      warehouse: wh.code,
      Available: whMap[wh.id]?.available ?? 0,
      Reserved: whMap[wh.id]?.reserved ?? 0,
      Damaged: whMap[wh.id]?.damaged ?? 0,
    }));
  }, [state.warehouseStocks, state.warehouses]);

  // Activity Panels Data
  const recentOrders = useMemo(
    () =>
      [...filteredOrders]
        .sort((a, b) => b.orderDate.localeCompare(a.orderDate))
        .slice(0, 5),
    [filteredOrders]
  );

  const lowStockAlerts = useMemo(
    () =>
      state.warehouseStocks
        .filter((s) => getAvailableStock(s) <= s.minThreshold)
        .sort((a, b) => getAvailableStock(a) - getAvailableStock(b))
        .slice(0, 6),
    [state.warehouseStocks]
  );

  const pendingPayments = useMemo(
    () =>
      state.orders
        .map((ord) => ({
          order: ord,
          paymentStatus: deriveOrderPaymentStatus(ord.id, state.payments),
        }))
        .filter(
          ({ paymentStatus, order }) =>
            order.orderStatus !== 'Cancelled' &&
            (paymentStatus === 'Pending' || paymentStatus === 'Failed')
        ),
    [state.orders, state.payments]
  );

  const pendingPurchaseOrders = useMemo(
    () =>
      state.purchaseOrders.filter(
        (po) => po.status === 'Ordered' || po.status === 'Partially Received'
      ),
    [state.purchaseOrders]
  );

  const orderColumns: DataColumn<Order>[] = [
    {
      key: 'id',
      header: 'Order ID',
      render: (o) => <span className="font-mono text-xs font-semibold text-[#172554]">{o.id}</span>,
    },
    {
      key: 'customer',
      header: 'Customer',
      render: (o) => (
        <div>
          <p className="font-medium text-[#1E293B]">
            {customerMap.get(o.customerId)?.name ?? o.customerId}
          </p>
          <p className="text-xs text-[#64748B]">{formatDate(o.orderDate)}</p>
        </div>
      ),
    },
    {
      key: 'payment',
      header: 'Payment',
      align: 'center',
      render: (o) => (
        <StatusBadge status={deriveOrderPaymentStatus(o.id, state.payments)} />
      ),
    },
    {
      key: 'status',
      header: 'Order Status',
      align: 'center',
      render: (o) => <StatusBadge status={o.orderStatus} />,
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      render: (o) => <span className="font-semibold text-[#1E293B]">{formatINR(o.totalAmount)}</span>,
    },
  ];

  const handleResetFilters = () => {
    setPreset('all');
    setFromDate('');
    setToDate('');
  };

  return (
    <PageContainer>
      <PageHeader
        title="Dashboard"
        subtitle="Real-time operational overview derived from shared products, warehouse inventory, orders, and procurement state."
        badge="Demo Analytics"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-40">
              <Select
                aria-label="Date range preset"
                value={preset}
                onChange={(e) => setPreset(e.target.value as DatePreset)}
                options={[
                  { label: 'All Time', value: 'all' },
                  { label: 'Nov 2026', value: 'nov-2026' },
                  { label: 'Last 7 Days', value: 'last-7' },
                  { label: 'Last 30 Days', value: 'last-30' },
                  { label: 'Custom Range', value: 'custom' },
                ]}
              />
            </div>
            {preset === 'custom' && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  aria-label="From date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="h-9 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs text-[#1E293B]"
                />
                <input
                  type="date"
                  aria-label="To date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="h-9 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs text-[#1E293B]"
                />
              </div>
            )}
            {preset !== 'all' && (
              <Button
                variant="outline"
                size="sm"
                leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                onClick={handleResetFilters}
              >
                Reset
              </Button>
            )}
          </div>
        }
      />

      <DemoBanner message="All KPI cards, Recharts visualizations, and operational alerts below are computed directly from shared frontend state (LocalStorage)." />

      {/* 8 KPI Cards */}
      <section aria-label="Dashboard KPIs" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Revenue"
          value={kpis.totalRevenue}
          prefix="₹"
          subtitle={`Settled net: ${formatINR(kpis.settledRevenue)}`}
          icon={<IndianRupee className="h-5 w-5" />}
          accent="navy"
          highlight
        />
        <StatCard
          label="Total Orders"
          value={kpis.totalOrders}
          subtitle={`${preset === 'all' ? 'All recorded' : 'Filtered range'}`}
          icon={<ShoppingCart className="h-5 w-5" />}
          accent="blue"
        />
        <StatCard
          label="Pending Orders"
          value={kpis.pendingOrders}
          subtitle="Awaiting dispatch or delivery"
          icon={<Clock className="h-5 w-5" />}
          accent="amber"
        />
        <StatCard
          label="Completed Orders"
          value={kpis.completedOrders}
          subtitle="Delivered online orders"
          icon={<CheckCircle2 className="h-5 w-5" />}
          accent="emerald"
        />
        <StatCard
          label="Total Customers"
          value={kpis.totalCustomers}
          subtitle="Registered online profiles"
          icon={<Users className="h-5 w-5" />}
          accent="purple"
        />
        <StatCard
          label="Total Products"
          value={kpis.totalProducts}
          subtitle={`${state.categories.length} active/inactive categories`}
          icon={<Package className="h-5 w-5" />}
          accent="blue"
        />
        <StatCard
          label="Inventory Value"
          value={kpis.inventoryValue}
          prefix="₹"
          subtitle="Cost-basis warehouse valuation"
          icon={<WarehouseIcon className="h-5 w-5" />}
          accent="navy"
          highlight
        />
        <StatCard
          label="Low Stock Products"
          value={kpis.lowStockProducts}
          subtitle={`${lowStockAlerts.length} variant alert(s)`}
          icon={<AlertTriangle className="h-5 w-5" />}
          accent="amber"
        />
      </section>

      {/* 6 Recharts Charts */}
      <section aria-label="Analytics Charts" className="grid gap-5 lg:grid-cols-2">
        {/* 1. Revenue Overview */}
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#172554]">Revenue Overview</h2>
              <p className="text-xs text-[#64748B]">Daily online sales revenue (INR)</p>
            </div>
            <Calendar className="h-4 w-4 text-[#64748B]" />
          </div>
          {revenueOverviewData.length === 0 ? (
            <EmptyState
              title="No revenue in selected range"
              description="Adjust or reset the date filter to inspect revenue data."
            />
          ) : (
            <div className="h-64 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={revenueOverviewData}>
                  <defs>
                    <linearGradient id="erpRevGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#4355DB" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#4355DB" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip formatter={(val) => formatINR(Number(val ?? 0))} />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    name="Revenue"
                    stroke="#4355DB"
                    strokeWidth={2}
                    fill="url(#erpRevGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 2. Monthly Sales Trends */}
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-[#172554]">Monthly Sales Trends</h2>
            <p className="text-xs text-[#64748B]">Monthly revenue and order volume</p>
          </div>
          {monthlyTrendsData.length === 0 ? (
            <EmptyState
              title="No monthly sales data"
              description="No orders match the current date filter."
            />
          ) : (
            <div className="h-64 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={monthlyTrendsData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis yAxisId="left" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                  />
                  <Tooltip
                    formatter={(val, name) =>
                      name === 'Sales' ? formatINR(Number(val ?? 0)) : String(val ?? 0)
                    }
                  />
                  <Legend />
                  <Line
                    yAxisId="left"
                    type="monotone"
                    dataKey="sales"
                    name="Sales"
                    stroke="#172554"
                    strokeWidth={2.5}
                    dot={{ r: 4 }}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="orders"
                    name="Orders"
                    stroke="#7C3AED"
                    strokeWidth={2}
                    dot={{ r: 4 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 3. Orders by Status */}
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-[#172554]">Orders by Status</h2>
            <p className="text-xs text-[#64748B]">Distribution across online order stages</p>
          </div>
          {ordersByStatusData.length === 0 ? (
            <EmptyState
              title="No orders in selected range"
              description="Reset the date filter to view order status distribution."
            />
          ) : (
            <div className="h-64 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={ordersByStatusData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={84}
                    paddingAngle={3}
                  >
                    {ordersByStatusData.map((entry, idx) => (
                      <Cell
                        key={entry.name}
                        fill={CHART_COLORS[idx % CHART_COLORS.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 4. Best-Selling Products */}
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-[#172554]">Best-Selling Products</h2>
            <p className="text-xs text-[#64748B]">Top products by order line value (INR)</p>
          </div>
          {bestSellingData.length === 0 ? (
            <EmptyState
              title="No product sales in range"
              description="No non-cancelled order items found for this date window."
            />
          ) : (
            <div className="h-64 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={bestSellingData} layout="vertical" margin={{ left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis type="number" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={120}
                    tick={{ fontSize: 11, fill: '#1E293B' }}
                  />
                  <Tooltip formatter={(val) => formatINR(Number(val ?? 0))} />
                  <Bar dataKey="revenue" name="Revenue" fill="#4355DB" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 5. Category Sales */}
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-[#172554]">Category Sales</h2>
            <p className="text-xs text-[#64748B]">Revenue grouped by textile category</p>
          </div>
          {categorySalesData.length === 0 ? (
            <EmptyState
              title="No category sales in range"
              description="Adjust the date filter to view category revenue."
            />
          ) : (
            <div className="h-64 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categorySalesData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#1E293B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip formatter={(val) => formatINR(Number(val ?? 0))} />
                  <Bar dataKey="sales" name="Sales" fill="#7C3AED" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 6. Inventory Distribution */}
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-[#172554]">Inventory Distribution</h2>
            <p className="text-xs text-[#64748B]">
              Available, reserved, and damaged units across warehouses
            </p>
          </div>
          {inventoryDistData.length === 0 ? (
            <EmptyState
              title="No warehouses configured"
              description="Add a warehouse in Inventory & Warehouse to track distribution."
            />
          ) : (
            <div className="h-64 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={inventoryDistData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="warehouse" tick={{ fontSize: 11, fill: '#1E293B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="Available" stackId="a" fill="#10B981" />
                  <Bar dataKey="Reserved" stackId="a" fill="#4355DB" />
                  <Bar dataKey="Damaged" stackId="a" fill="#EF4444" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      {/* 6 Operational Activity Sections */}
      <section aria-label="Operational Sections" className="grid gap-5 lg:grid-cols-2">
        {/* 1. Recent Orders */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#172554]">Recent Orders</h2>
            <Link
              to="/orders"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#4355DB] hover:underline"
            >
              View Orders <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <DataTable
            data={recentOrders}
            columns={orderColumns}
            rowKey={(o) => o.id}
            emptyTitle="No orders in selected range"
            emptyDescription="Clear the date filter to view recent online orders."
          />
        </div>

        {/* 2. Recent Activities */}
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#172554]">Recent Activities</h2>
            <Link
              to="/audit-logs"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#4355DB] hover:underline"
            >
              Audit Logs <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {state.auditLogs.length === 0 ? (
            <EmptyState
              title="No recent activity"
              description="Actions across products, categories, inventory, and customers appear here."
            />
          ) : (
            <AnimatedList
              items={state.auditLogs}
              maxVisible={5}
              gap={8}
              animation="fade"
              renderItem={(log) => (
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#172554]">{log.action}</span>
                    <span className="text-[#64748B]">
                      {log.date} {log.time}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[#475569]">{log.description}</p>
                </div>
              )}
            />
          )}
        </div>

        {/* 3. Low Stock Alerts */}
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#172554]">Low Stock Alerts</h2>
            <Link
              to="/inventory"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#4355DB] hover:underline"
            >
              Manage Stock <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {lowStockAlerts.length === 0 ? (
            <EmptyState
              title="All variants above threshold"
              description="No warehouse SKU is currently at or below its minimum threshold."
            />
          ) : (
            <div className="space-y-2">
              {lowStockAlerts.map((stock) => {
                const avail = getAvailableStock(stock);
                const prod = productMap.get(stock.productId);
                return (
                  <div
                    key={stock.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/50 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[#1E293B]">
                        {stock.sku} — {prod?.name ?? stock.productId}
                      </p>
                      <p className="text-[#64748B]">
                        Warehouse: {stock.warehouseId} • Threshold: {stock.minThreshold}
                      </p>
                    </div>
                    <StatusBadge status={avail === 0 ? 'Out of Stock' : 'Low Stock'} />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 4. Pending Payments */}
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#172554]">Pending Payments</h2>
            <Link
              to="/payments"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#4355DB] hover:underline"
            >
              Payments <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {pendingPayments.length === 0 ? (
            <EmptyState
              title="No pending or failed payments"
              description="All active orders have settled payment transactions."
            />
          ) : (
            <div className="space-y-2">
              {pendingPayments.map(({ order, paymentStatus }) => (
                <div
                  key={order.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#172554]">
                      {order.id} ({order.preferredPaymentMethod})
                    </p>
                    <p className="text-[#64748B]">
                      {customerMap.get(order.customerId)?.name ?? order.customerId} •{' '}
                      {formatINR(order.totalAmount)}
                    </p>
                  </div>
                  <StatusBadge status={paymentStatus} />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 5. Recent Returns */}
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#172554]">Recent Returns</h2>
            <Link
              to="/returns"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#4355DB] hover:underline"
            >
              Returns Queue <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {filteredReturns.length === 0 ? (
            <EmptyState
              title="No returns in range"
              description="No return or exchange requests found for the selected dates."
            />
          ) : (
            <div className="space-y-2">
              {filteredReturns.map((ret) => (
                <div
                  key={ret.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#172554]">
                      {ret.id} • {ret.sku} ({ret.quantity} unit)
                    </p>
                    <p className="text-[#64748B]">
                      Order {ret.orderId} • {ret.reason}
                    </p>
                  </div>
                  <StatusBadge status={ret.returnStatus} />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 6. Purchase Orders Awaiting Receipt */}
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#172554]">
              Purchase Orders Awaiting Receipt
            </h2>
            <Link
              to="/purchases"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#4355DB] hover:underline"
            >
              Purchases <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {pendingPurchaseOrders.length === 0 ? (
            <EmptyState
              title="No pending purchase orders"
              description="All open purchase orders have been fully received."
            />
          ) : (
            <div className="space-y-2">
              {pendingPurchaseOrders.map((po) => {
                const sup = state.suppliers.find((s) => s.id === po.supplierId);
                return (
                  <div
                    key={po.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#172554]">
                        {po.id} • {sup?.companyName ?? po.supplierId}
                      </p>
                      <p className="text-[#64748B]">
                        Destination: {po.warehouseId} • ETA: {formatDate(po.expectedDelivery)} •{' '}
                        {formatINR(po.totalAmount)}
                      </p>
                    </div>
                    <StatusBadge status={po.status} />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </PageContainer>
  );
}
