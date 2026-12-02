import { useMemo, useState } from 'react';
import { Edit2, Eye, Plus, Trash2, Users } from 'lucide-react';
import {
  Button,
  ConfirmDialog,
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
import { useErp, type CustomerInput } from '@/context/ErpContext';
import { useToast } from '@/context/ToastContext';
import type { Customer } from '@/types';
import { formatDate, formatINR } from '@/utils/formatters';
import { deriveOrderPaymentStatus } from '@/utils/paymentStatus';

const emptyCustomerForm = (): CustomerInput => ({
  name: '',
  email: '',
  phone: '',
  registrationDate: new Date().toISOString().slice(0, 10),
  status: 'Active',
  notes: '',
  address: {
    label: 'Home',
    recipientName: '',
    phone: '',
    line1: '',
    line2: '',
    city: '',
    state: '',
    pincode: '',
  },
});

export function CustomersPage() {
  const { state, actions } = useErp();
  const { session } = useAuth();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Active' | 'Inactive'>('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formState, setFormState] = useState<CustomerInput>(emptyCustomerForm);
  const [formError, setFormError] = useState('');

  const [profileTarget, setProfileTarget] = useState<Customer | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);

  const customerMetricsMap = useMemo(() => {
    const map = new Map<string, { totalOrders: number; totalSpend: number }>();
    for (const c of state.customers) {
      map.set(c.id, { totalOrders: 0, totalSpend: 0 });
    }
    for (const ord of state.orders) {
      const curr = map.get(ord.customerId) ?? { totalOrders: 0, totalSpend: 0 };
      curr.totalOrders += 1;
      if (ord.orderStatus !== 'Cancelled') {
        curr.totalSpend += ord.totalAmount;
      }
      map.set(ord.customerId, curr);
    }
    return map;
  }, [state.customers, state.orders]);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.customers.filter((c) => {
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.addresses.some((a) => a.city.toLowerCase().includes(q))
      );
    });
  }, [state.customers, search, statusFilter]);

  const pagedCustomers = filteredCustomers.slice(
    (page - 1) * pageSize,
    page * pageSize
  );

  const activeCustomers = state.customers.filter((c) => c.status === 'Active').length;
  const totalCustomerSpend = Array.from(customerMetricsMap.values()).reduce(
    (sum, m) => sum + m.totalSpend,
    0
  );

  const openCreateModal = () => {
    setEditingId(null);
    setFormState(emptyCustomerForm());
    setFormError('');
    setFormOpen(true);
  };

  const openEditModal = (customer: Customer) => {
    const primary = customer.addresses[0];
    setEditingId(customer.id);
    setFormState({
      name: customer.name,
      email: customer.email,
      phone: customer.phone,
      registrationDate: customer.registrationDate,
      status: customer.status,
      notes: customer.notes ?? '',
      address: {
        label: primary?.label ?? 'Home',
        recipientName: primary?.recipientName ?? customer.name,
        phone: primary?.phone ?? customer.phone,
        line1: primary?.line1 ?? '',
        line2: primary?.line2 ?? '',
        city: primary?.city ?? '',
        state: primary?.state ?? '',
        pincode: primary?.pincode ?? '',
      },
    });
    setFormError('');
    setFormOpen(true);
  };

  const handleSaveCustomer = () => {
    setFormError('');
    if (!formState.address.line1.trim() || !formState.address.city.trim()) {
      setFormError('Address line 1 and city are required.');
      return;
    }
    if (!/^\d{6}$/.test(formState.address.pincode.trim())) {
      setFormError('Enter a valid 6-digit Indian pincode.');
      return;
    }

    const adminName = session?.username ?? 'admin';
    const result = editingId
      ? actions.updateCustomer(editingId, formState, adminName)
      : actions.createCustomer(formState, adminName);

    if (!result.ok) {
      setFormError(result.error ?? 'Unable to save customer.');
      return;
    }

    showToast({
      type: 'success',
      title: editingId ? 'Customer Updated' : 'Customer Added',
      description: `"${result.data?.name}" saved.`,
    });
    setFormOpen(false);
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    const result = actions.deleteCustomer(
      deleteTarget.id,
      session?.username ?? 'admin'
    );
    if (!result.ok) {
      showToast({
        type: 'error',
        title: 'Deletion Blocked',
        description: result.error,
      });
      setDeleteTarget(null);
      return;
    }

    showToast({
      type: 'success',
      title: 'Customer Deleted',
      description: `"${deleteTarget.name}" removed.`,
    });
    setDeleteTarget(null);
  };

  const columns: DataColumn<Customer>[] = [
    {
      key: 'id',
      header: 'Customer ID',
      sortable: true,
      sortValue: (c) => c.id,
      render: (c) => (
        <span className="font-mono text-xs font-semibold text-[#172554]">{c.id}</span>
      ),
    },
    {
      key: 'name',
      header: 'Customer',
      sortable: true,
      sortValue: (c) => c.name,
      render: (c) => (
        <div>
          <p className="font-semibold text-[#1E293B]">{c.name}</p>
          <p className="text-xs text-[#64748B]">
            {c.email} • {c.phone}
          </p>
        </div>
      ),
    },
    {
      key: 'city',
      header: 'Location',
      render: (c) => (
        <span className="text-xs text-[#475569]">
          {c.addresses[0]?.city}, {c.addresses[0]?.state}
        </span>
      ),
    },
    {
      key: 'orders',
      header: 'Orders',
      align: 'center',
      sortable: true,
      sortValue: (c) => customerMetricsMap.get(c.id)?.totalOrders ?? 0,
      render: (c) => (
        <span className="font-semibold text-[#172554]">
          {customerMetricsMap.get(c.id)?.totalOrders ?? 0}
        </span>
      ),
    },
    {
      key: 'spend',
      header: 'Total Spending',
      align: 'right',
      sortable: true,
      sortValue: (c) => customerMetricsMap.get(c.id)?.totalSpend ?? 0,
      render: (c) => (
        <span className="font-semibold text-[#1E293B]">
          {formatINR(customerMetricsMap.get(c.id)?.totalSpend ?? 0)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      align: 'center',
      render: (c) => <StatusBadge status={c.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (c) => (
        <div className="inline-flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            aria-label={`View ${c.name}`}
            onClick={() => setProfileTarget(c)}
          >
            <Eye className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Edit ${c.name}`}
            onClick={() => openEditModal(c)}
          >
            <Edit2 className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Delete ${c.name}`}
            className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
            onClick={() => setDeleteTarget(c)}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  const profileOrders = useMemo(() => {
    if (!profileTarget) return [];
    return state.orders.filter((o) => o.customerId === profileTarget.id);
  }, [profileTarget, state.orders]);

  return (
    <PageContainer>
      <PageHeader
        title="Customers"
        subtitle="Manage online retail customers with order counts and spending derived from shared order data."
        badge="Demo Profiles"
        actions={
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openCreateModal}>
            Add Customer
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Total Customers"
          value={state.customers.length}
          subtitle={`${activeCustomers} active accounts`}
          icon={<Users className="h-5 w-5" />}
          accent="navy"
          highlight
        />
        <StatCard
          label="Active Accounts"
          value={activeCustomers}
          subtitle={`${state.customers.length - activeCustomers} inactive`}
          icon={<Users className="h-5 w-5" />}
          accent="emerald"
        />
        <StatCard
          label="Cumulative Customer Spend"
          value={totalCustomerSpend}
          prefix="₹"
          subtitle="Excludes cancelled orders"
          icon={<Users className="h-5 w-5" />}
          accent="purple"
        />
      </div>

      <SearchFilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search by name, email, phone, or city..."
        filters={
          <div className="w-36">
            <Select
              aria-label="Filter by customer status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'ALL' | 'Active' | 'Inactive');
                setPage(1);
              }}
              options={[
                { label: 'All Statuses', value: 'ALL' },
                { label: 'Active', value: 'Active' },
                { label: 'Inactive', value: 'Inactive' },
              ]}
            />
          </div>
        }
        showReset={search.length > 0 || statusFilter !== 'ALL'}
        onReset={() => {
          setSearch('');
          setStatusFilter('ALL');
          setPage(1);
        }}
      />

      <DataTable
        data={pagedCustomers}
        columns={columns}
        rowKey={(c) => c.id}
        emptyTitle="No customers found"
        emptyDescription="Clear filters or add a new online customer record."
      />

      <Pagination
        page={page}
        pageSize={pageSize}
        totalItems={filteredCustomers.length}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
      />

      {/* Add/Edit Customer Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? 'Edit Customer' : 'Add Customer'}
        subtitle="Duplicate email and phone numbers are automatically blocked."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSaveCustomer}>
              {editingId ? 'Save Changes' : 'Create Customer'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {formError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
            >
              {formError}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Customer Name" htmlFor="cus-name" required>
              <Input
                id="cus-name"
                value={formState.name}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, name: e.target.value }))
                }
                placeholder="e.g. Sneha Iyer"
              />
            </FormField>

            <FormField label="Phone Number" htmlFor="cus-phone" required>
              <Input
                id="cus-phone"
                value={formState.phone}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, phone: e.target.value }))
                }
                placeholder="+91 98450 12345"
              />
            </FormField>

            <FormField label="Email Address" htmlFor="cus-email" required>
              <Input
                id="cus-email"
                type="email"
                value={formState.email}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, email: e.target.value }))
                }
                placeholder="name@example.in"
              />
            </FormField>

            <FormField label="Registration Date" htmlFor="cus-reg">
              <Input
                id="cus-reg"
                type="date"
                value={formState.registrationDate}
                onChange={(e) =>
                  setFormState((prev) => ({
                    ...prev,
                    registrationDate: e.target.value,
                  }))
                }
              />
            </FormField>

            <FormField label="Account Status" htmlFor="cus-status">
              <Select
                id="cus-status"
                value={formState.status}
                onChange={(e) =>
                  setFormState((prev) => ({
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

            <FormField label="Address Line 1" htmlFor="cus-addr1" required>
              <Input
                id="cus-addr1"
                value={formState.address.line1}
                onChange={(e) =>
                  setFormState((prev) => ({
                    ...prev,
                    address: { ...prev.address, line1: e.target.value },
                  }))
                }
                placeholder="House / Street / Locality"
              />
            </FormField>

            <FormField label="City" htmlFor="cus-city" required>
              <Input
                id="cus-city"
                value={formState.address.city}
                onChange={(e) =>
                  setFormState((prev) => ({
                    ...prev,
                    address: { ...prev.address, city: e.target.value },
                  }))
                }
                placeholder="e.g. Bengaluru"
              />
            </FormField>

            <div className="grid grid-cols-2 gap-3">
              <FormField label="State" htmlFor="cus-state">
                <Input
                  id="cus-state"
                  value={formState.address.state}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      address: { ...prev.address, state: e.target.value },
                    }))
                  }
                  placeholder="Karnataka"
                />
              </FormField>
              <FormField label="Pincode" htmlFor="cus-pin" required>
                <Input
                  id="cus-pin"
                  value={formState.address.pincode}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      address: { ...prev.address, pincode: e.target.value },
                    }))
                  }
                  placeholder="560038"
                />
              </FormField>
            </div>
          </div>
        </div>
      </Modal>

      {/* Customer Profile Modal */}
      <Modal
        open={Boolean(profileTarget)}
        onClose={() => setProfileTarget(null)}
        title={profileTarget?.name ?? 'Customer Profile'}
        subtitle={
          profileTarget
            ? `${profileTarget.id} • Registered ${formatDate(
                profileTarget.registrationDate
              )}`
            : ''
        }
        size="lg"
        footer={
          <Button variant="outline" onClick={() => setProfileTarget(null)}>
            Close
          </Button>
        }
      >
        {profileTarget && (
          <div className="space-y-4">
            <div className="grid gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs sm:grid-cols-3">
              <div>
                <p className="text-[#64748B]">Contact</p>
                <p className="mt-1 font-semibold text-[#1E293B]">{profileTarget.email}</p>
                <p className="text-[#475569]">{profileTarget.phone}</p>
              </div>
              <div>
                <p className="text-[#64748B]">Default Address</p>
                <p className="mt-1 font-medium text-[#1E293B]">
                  {profileTarget.addresses[0]?.line1}
                </p>
                <p className="text-[#475569]">
                  {profileTarget.addresses[0]?.city}, {profileTarget.addresses[0]?.state}{' '}
                  - {profileTarget.addresses[0]?.pincode}
                </p>
              </div>
              <div>
                <p className="text-[#64748B]">Derived Order Totals</p>
                <p className="mt-1 font-semibold text-[#172554]">
                  {customerMetricsMap.get(profileTarget.id)?.totalOrders ?? 0} order(s)
                </p>
                <p className="font-semibold text-emerald-700">
                  {formatINR(
                    customerMetricsMap.get(profileTarget.id)?.totalSpend ?? 0
                  )}
                </p>
              </div>
            </div>

            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Order History
              </h3>
              {profileOrders.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#CBD5E1] p-4 text-center text-xs text-[#64748B]">
                  No online orders placed by this customer yet.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-[#E2E8F0]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]">
                      <tr>
                        <th className="px-3 py-2">Order ID</th>
                        <th className="px-3 py-2">Date</th>
                        <th className="px-3 py-2 text-center">Payment</th>
                        <th className="px-3 py-2 text-center">Status</th>
                        <th className="px-3 py-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {profileOrders.map((ord) => (
                        <tr key={ord.id}>
                          <td className="px-3 py-2 font-mono font-semibold text-[#172554]">
                            {ord.id}
                          </td>
                          <td className="px-3 py-2">{formatDate(ord.orderDate)}</td>
                          <td className="px-3 py-2 text-center">
                            <StatusBadge
                              status={deriveOrderPaymentStatus(ord.id, state.payments)}
                            />
                          </td>
                          <td className="px-3 py-2 text-center">
                            <StatusBadge status={ord.orderStatus} />
                          </td>
                          <td className="px-3 py-2 text-right font-semibold">
                            {formatINR(ord.totalAmount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Customer?"
        message={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.name}"? Customers with existing order or return records cannot be deleted.`
            : ''
        }
        confirmLabel="Delete Customer"
      />
    </PageContainer>
  );
}
