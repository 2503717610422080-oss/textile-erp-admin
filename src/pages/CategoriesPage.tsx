import { useMemo, useState, type ChangeEvent } from 'react';
import { Edit2, FolderTree, Plus, Trash2, X } from 'lucide-react';
import {
  Button,
  ConfirmDialog,
  DataTable,
  FormField,
  ImagePreviewModal,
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
import { useErp, type CategoryInput } from '@/context/ErpContext';
import { useToast } from '@/context/ToastContext';
import type { Category } from '@/types';

const DEFAULT_CAT_IMAGE = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120"><rect width="120" height="120" rx="16" fill="#4355DB"/><text x="60" y="64" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-size="14" font-weight="700" fill="#ffffff">TEXTILE</text></svg>`
)}`;

const emptyCategoryForm = (): CategoryInput => ({
  name: '',
  slug: '',
  description: '',
  image: DEFAULT_CAT_IMAGE,
  subcategories: [],
  status: 'Active',
});

export function CategoriesPage() {
  const { state, actions } = useErp();
  const { session } = useAuth();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Active' | 'Inactive'>('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formState, setFormState] = useState<CategoryInput>(emptyCategoryForm);
  const [newSubcategory, setNewSubcategory] = useState('');
  const [formError, setFormError] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [previewTarget, setPreviewTarget] = useState<{ src: string; title: string } | null>(
    null
  );

  const productCountByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of state.products) {
      map.set(p.categoryId, (map.get(p.categoryId) ?? 0) + 1);
    }
    return map;
  }, [state.products]);

  const filteredCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.categories.filter((c) => {
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.subcategories.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [state.categories, search, statusFilter]);

  const pagedCategories = filteredCategories.slice(
    (page - 1) * pageSize,
    page * pageSize
  );

  const activeCount = state.categories.filter((c) => c.status === 'Active').length;
  const totalSubcategories = state.categories.reduce(
    (sum, c) => sum + c.subcategories.length,
    0
  );

  const openCreateModal = () => {
    setEditingId(null);
    setFormState(emptyCategoryForm());
    setNewSubcategory('');
    setFormError('');
    setFormOpen(true);
  };

  const openEditModal = (cat: Category) => {
    setEditingId(cat.id);
    setFormState({
      name: cat.name,
      slug: cat.slug,
      description: cat.description,
      image: cat.image || DEFAULT_CAT_IMAGE,
      subcategories: [...cat.subcategories],
      status: cat.status,
    });
    setNewSubcategory('');
    setFormError('');
    setFormOpen(true);
  };

  const handleAddSubcategory = () => {
    const trimmed = newSubcategory.trim();
    if (!trimmed) return;
    if (
      formState.subcategories.some(
        (s) => s.toLowerCase() === trimmed.toLowerCase()
      )
    ) {
      setFormError(`Subcategory "${trimmed}" is already added.`);
      return;
    }
    setFormError('');
    setFormState((prev) => ({
      ...prev,
      subcategories: [...prev.subcategories, trimmed],
    }));
    setNewSubcategory('');
  };

  const handleRemoveSubcategory = (name: string) => {
    setFormState((prev) => ({
      ...prev,
      subcategories: prev.subcategories.filter((s) => s !== name),
    }));
  };

  const handleImageFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setFormState((prev) => ({ ...prev, image: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveCategory = () => {
    setFormError('');
    const adminName = session?.username ?? 'admin';
    const result = editingId
      ? actions.updateCategory(editingId, formState, adminName)
      : actions.createCategory(formState, adminName);

    if (!result.ok) {
      setFormError(result.error ?? 'Failed to save category.');
      return;
    }

    showToast({
      type: 'success',
      title: editingId ? 'Category Updated' : 'Category Created',
      description: `"${result.data?.name}" saved to catalog.`,
    });
    setFormOpen(false);
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    const result = actions.deleteCategory(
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
      title: 'Category Deleted',
      description: `"${deleteTarget.name}" removed.`,
    });
    setDeleteTarget(null);
  };

  const columns: DataColumn<Category>[] = [
    {
      key: 'image',
      header: 'Image',
      render: (c) => (
        <button
          type="button"
          onClick={() => setPreviewTarget({ src: c.image || DEFAULT_CAT_IMAGE, title: c.name })}
          className="block h-10 w-10 overflow-hidden rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]"
          aria-label={`Preview ${c.name} image`}
        >
          <img
            src={c.image || DEFAULT_CAT_IMAGE}
            alt={c.name}
            className="h-full w-full object-cover"
          />
        </button>
      ),
    },
    {
      key: 'name',
      header: 'Category',
      sortable: true,
      sortValue: (c) => c.name,
      render: (c) => (
        <div>
          <p className="font-semibold text-[#172554]">{c.name}</p>
          <p className="max-w-xs truncate text-xs text-[#64748B]">{c.description}</p>
        </div>
      ),
    },
    {
      key: 'subcategories',
      header: 'Subcategories',
      render: (c) => (
        <div className="flex max-w-xs flex-wrap gap-1">
          {c.subcategories.length === 0 ? (
            <span className="text-xs text-[#94A3B8]">None</span>
          ) : (
            c.subcategories.map((sub) => (
              <span
                key={sub}
                className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[11px] text-[#475569]"
              >
                {sub}
              </span>
            ))
          )}
        </div>
      ),
    },
    {
      key: 'productCount',
      header: 'Products',
      align: 'center',
      sortable: true,
      sortValue: (c) => productCountByCategory.get(c.id) ?? 0,
      render: (c) => (
        <span className="inline-flex min-w-[28px] items-center justify-center rounded-full bg-[#4355DB]/10 px-2.5 py-0.5 text-xs font-semibold text-[#4355DB]">
          {productCountByCategory.get(c.id) ?? 0}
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
        <div className="inline-flex items-center gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Edit ${c.name}`}
            onClick={() => openEditModal(c)}
            leftIcon={<Edit2 className="h-3.5 w-3.5" />}
          >
            Edit
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Delete ${c.name}`}
            className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
            onClick={() => setDeleteTarget(c)}
            leftIcon={<Trash2 className="h-3.5 w-3.5" />}
          >
            Delete
          </Button>
        </div>
      ),
    },
  ];

  return (
    <PageContainer>
      <PageHeader
        title="Categories"
        subtitle="Manage textile product categories, subcategories, images, and derived product counts."
        actions={
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openCreateModal}>
            Add Category
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Total Categories"
          value={state.categories.length}
          subtitle="Textile catalog groups"
          icon={<FolderTree className="h-5 w-5" />}
          accent="navy"
          highlight
        />
        <StatCard
          label="Active Categories"
          value={activeCount}
          subtitle={`${state.categories.length - activeCount} inactive`}
          icon={<FolderTree className="h-5 w-5" />}
          accent="emerald"
        />
        <StatCard
          label="Total Subcategories"
          value={totalSubcategories}
          subtitle="Across all categories"
          icon={<FolderTree className="h-5 w-5" />}
          accent="blue"
        />
      </div>

      <SearchFilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search categories or subcategories..."
        filters={
          <div className="w-36">
            <Select
              aria-label="Filter by category status"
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
        data={pagedCategories}
        columns={columns}
        rowKey={(c) => c.id}
        emptyTitle="No categories match your filters"
        emptyDescription="Try clearing the search query or create a new textile category."
      />

      <Pagination
        page={page}
        pageSize={pageSize}
        totalItems={filteredCategories.length}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
      />

      {/* Add/Edit Category Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? 'Edit Category' : 'Add Category'}
        subtitle="Changes automatically sync with Products and Dashboard."
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSaveCategory}>
              {editingId ? 'Save Changes' : 'Create Category'}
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
            <FormField label="Category Name" htmlFor="cat-name" required>
              <Input
                id="cat-name"
                value={formState.name}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, name: e.target.value }))
                }
                placeholder="e.g. Ethnic Boys"
              />
            </FormField>

            <FormField label="Status" htmlFor="cat-status" required>
              <Select
                id="cat-status"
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
          </div>

          <FormField label="Description" htmlFor="cat-desc">
            <textarea
              id="cat-desc"
              rows={2}
              value={formState.description}
              onChange={(e) =>
                setFormState((prev) => ({ ...prev, description: e.target.value }))
              }
              placeholder="Short textile category description..."
              className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm text-[#1E293B] focus:border-[#4355DB] focus:outline-none focus:ring-2 focus:ring-[#4355DB]/15"
            />
          </FormField>

          <FormField label="Category Image URL or Upload" htmlFor="cat-image">
            <div className="flex items-center gap-3">
              <img
                src={formState.image || DEFAULT_CAT_IMAGE}
                alt="Category preview"
                className="h-12 w-12 shrink-0 rounded-lg border border-[#E2E8F0] object-cover"
              />
              <div className="flex-1 space-y-1.5">
                <Input
                  id="cat-image"
                  value={formState.image}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, image: e.target.value }))
                  }
                  placeholder="https://... or upload below"
                />
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageFile}
                  className="block text-xs text-[#64748B]"
                />
              </div>
            </div>
          </FormField>

          <FormField label="Subcategories" htmlFor="cat-subcat">
            <div className="flex gap-2">
              <Input
                id="cat-subcat"
                value={newSubcategory}
                onChange={(e) => setNewSubcategory(e.target.value)}
                placeholder="Add subcategory (e.g. Dhoti Kurta)"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddSubcategory();
                  }
                }}
              />
              <Button variant="outline" onClick={handleAddSubcategory}>
                Add
              </Button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {formState.subcategories.map((sub) => (
                <span
                  key={sub}
                  className="inline-flex items-center gap-1 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-xs text-[#1E293B]"
                >
                  {sub}
                  <button
                    type="button"
                    aria-label={`Remove ${sub}`}
                    onClick={() => handleRemoveSubcategory(sub)}
                    className="rounded-full p-0.5 text-[#64748B] hover:bg-[#E2E8F0] hover:text-rose-600"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          </FormField>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Category?"
        message={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.name}"? Categories with assigned products cannot be deleted.`
            : ''
        }
        confirmLabel="Delete Category"
      />

      {previewTarget && (
        <ImagePreviewModal
          open
          onClose={() => setPreviewTarget(null)}
          src={previewTarget.src}
          title={previewTarget.title}
        />
      )}
    </PageContainer>
  );
}
