import { useMemo, useState, type ChangeEvent } from 'react';
import {
  Download,
  Edit2,
  Eye,
  Info,
  Package,
  Plus,
  Trash2,
} from 'lucide-react';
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
import {
  useErp,
  type ProductInput,
  type ProductVariantInput,
} from '@/context/ErpContext';
import { useToast } from '@/context/ToastContext';
import type { Product, SizeCode } from '@/types';
import { downloadCsv } from '@/utils/csvExport';
import { formatINR } from '@/utils/formatters';
import {
  getAvailableStock,
  getProductTotalAvailable,
  getProductTotalPhysical,
  resolveWarehouseStock,
} from '@/utils/inventoryHelpers';

const SIZES: SizeCode[] = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];

const DEFAULT_PROD_IMAGE = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160"><rect width="160" height="160" rx="18" fill="#F1F5F9"/><rect x="14" y="14" width="132" height="132" rx="14" fill="#4355DB" fill-opacity="0.12" stroke="#4355DB" stroke-width="2"/><text x="80" y="86" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-size="16" font-weight="700" fill="#172554">APPAREL</text></svg>`
)}`;

const emptyVariant = (cost = 400, sell = 999): ProductVariantInput => ({
  sku: '',
  size: 'S',
  colour: 'Navy Blue',
  costPrice: cost,
  sellingPrice: sell,
  discountPrice: undefined,
  image: '',
});

const emptyProductForm = (defaultCatId: string, defaultSub = ''): ProductInput => ({
  name: '',
  description: '',
  categoryId: defaultCatId,
  subcategory: defaultSub,
  fabricType: '100% Combed Cotton',
  brand: 'KiddoLoom',
  images: [DEFAULT_PROD_IMAGE],
  costPrice: 400,
  sellingPrice: 999,
  discountPrice: undefined,
  status: 'Active',
  variants: [emptyVariant(400, 999)],
});

export function ProductsPage() {
  const { state, actions } = useErp();
  const { session } = useAuth();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | Product['status']>('ALL');
  const [stockFilter, setStockFilter] = useState<'ALL' | 'IN_STOCK' | 'ZERO_STOCK'>('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formState, setFormState] = useState<ProductInput>(() =>
    emptyProductForm(
      state.categories[0]?.id ?? '',
      state.categories[0]?.subcategories[0] ?? ''
    )
  );
  const [formError, setFormError] = useState('');

  const [viewProduct, setViewProduct] = useState<Product | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [previewImg, setPreviewImg] = useState<{ src: string; title: string } | null>(
    null
  );

  const categoryMap = useMemo(
    () => new Map(state.categories.map((c) => [c.id, c])),
    [state.categories]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.products.filter((p) => {
      if (categoryFilter !== 'ALL' && p.categoryId !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;

      const avail = getProductTotalAvailable(state.warehouseStocks, p);
      if (stockFilter === 'IN_STOCK' && avail <= 0) return false;
      if (stockFilter === 'ZERO_STOCK' && avail > 0) return false;

      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.fabricType.toLowerCase().includes(q) ||
        p.variants.some((v) => v.sku.toLowerCase().includes(q))
      );
    });
  }, [state.products, state.warehouseStocks, search, categoryFilter, statusFilter, stockFilter]);

  const pagedProducts = filteredProducts.slice(
    (page - 1) * pageSize,
    page * pageSize
  );

  const totalVariants = state.products.reduce((sum, p) => sum + p.variants.length, 0);
  const zeroStockProducts = state.products.filter(
    (p) => getProductTotalPhysical(state.warehouseStocks, p) === 0
  ).length;

  const selectedFormCategory = categoryMap.get(formState.categoryId);

  const openCreateModal = () => {
    const firstCat = state.categories[0];
    setEditingId(null);
    setFormState(emptyProductForm(firstCat?.id ?? '', firstCat?.subcategories[0] ?? ''));
    setFormError('');
    setFormOpen(true);
  };

  const openEditModal = (product: Product) => {
    setEditingId(product.id);
    setFormState({
      name: product.name,
      description: product.description,
      categoryId: product.categoryId,
      subcategory: product.subcategory,
      fabricType: product.fabricType,
      brand: product.brand,
      images: product.images.length > 0 ? [...product.images] : [DEFAULT_PROD_IMAGE],
      costPrice: product.costPrice,
      sellingPrice: product.sellingPrice,
      discountPrice: product.discountPrice,
      status: product.status,
      variants: product.variants.map((v) => ({
        id: v.id,
        sku: v.sku,
        size: v.size,
        colour: v.colour,
        costPrice: v.costPrice,
        sellingPrice: v.sellingPrice,
        discountPrice: v.discountPrice,
        image: v.image ?? '',
      })),
    });
    setFormError('');
    setFormOpen(true);
  };

  const handleProductImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setFormState((prev) => ({ ...prev, images: [reader.result as string] }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleVariantChange = <K extends keyof ProductVariantInput>(
    index: number,
    field: K,
    value: ProductVariantInput[K]
  ) => {
    setFormState((prev) => ({
      ...prev,
      variants: prev.variants.map((v, idx) =>
        idx === index ? { ...v, [field]: value } : v
      ),
    }));
  };

  const handleAddVariantRow = () => {
    setFormState((prev) => ({
      ...prev,
      variants: [...prev.variants, emptyVariant(prev.costPrice, prev.sellingPrice)],
    }));
  };

  const handleRemoveVariantRow = (index: number) => {
    if (formState.variants.length <= 1) {
      setFormError('A product must have at least one variant.');
      return;
    }
    setFormState((prev) => ({
      ...prev,
      variants: prev.variants.filter((_, idx) => idx !== index),
    }));
  };

  const handleSaveProduct = () => {
    setFormError('');
    const adminName = session?.username ?? 'admin';
    const result = editingId
      ? actions.updateProduct(editingId, formState, adminName)
      : actions.createProduct(formState, adminName);

    if (!result.ok) {
      setFormError(result.error ?? 'Failed to save product.');
      return;
    }

    showToast({
      type: 'success',
      title: editingId ? 'Product Updated' : 'Product Created (0 Initial Stock)',
      description: editingId
        ? `"${result.data?.name}" updated across catalog.`
        : `"${result.data?.name}" created with ${result.data?.variants.length ?? 0} zero-stock variant(s).`,
    });
    setFormOpen(false);
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    const result = actions.deleteProduct(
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
      title: 'Product Deleted',
      description: `"${deleteTarget.name}" removed from catalog.`,
    });
    setDeleteTarget(null);
  };

  const handleExportCsv = () => {
    downloadCsv(
      'textile-erp-products.csv',
      [
        'Product ID',
        'Product Name',
        'Category',
        'Subcategory',
        'Fabric',
        'Brand',
        'Variant SKU',
        'Size',
        'Colour',
        'Cost Price (INR)',
        'Selling Price (INR)',
        'Discount Price (INR)',
        'Available Stock',
        'Status',
      ],
      filteredProducts.flatMap((p) => {
        const catName = categoryMap.get(p.categoryId)?.name ?? p.categoryId;
        return p.variants.map((v) => {
          const avail = state.warehouseStocks
            .filter((s) => s.variantId === v.id)
            .reduce((sum, s) => sum + getAvailableStock(s), 0);
          return [
            p.id,
            p.name,
            catName,
            p.subcategory,
            p.fabricType,
            p.brand,
            v.sku,
            v.size,
            v.colour,
            v.costPrice,
            v.sellingPrice,
            v.discountPrice ?? '',
            avail,
            p.status,
          ];
        });
      })
    );
    showToast({ type: 'info', title: 'Exported products CSV' });
  };

  const columns: DataColumn<Product>[] = [
    {
      key: 'image',
      header: 'Image',
      render: (p) => {
        const thumb = p.images[0] || DEFAULT_PROD_IMAGE;
        return (
          <button
            type="button"
            onClick={() => setPreviewImg({ src: thumb, title: p.name })}
            aria-label={`Preview ${p.name} image`}
            className="block h-10 w-10 overflow-hidden rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]"
          >
            <img src={thumb} alt={p.name} className="h-full w-full object-cover" />
          </button>
        );
      },
    },
    {
      key: 'name',
      header: 'Product & SKUs',
      sortable: true,
      sortValue: (p) => p.name,
      render: (p) => (
        <div>
          <p className="font-semibold text-[#172554]">{p.name}</p>
          <p className="text-xs text-[#64748B]">
            {p.id} • {p.brand} • {p.variants.map((v) => v.sku).join(', ')}
          </p>
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Category',
      sortable: true,
      sortValue: (p) => categoryMap.get(p.categoryId)?.name ?? p.categoryId,
      render: (p) => (
        <div>
          <p className="text-sm text-[#1E293B]">
            {categoryMap.get(p.categoryId)?.name ?? p.categoryId}
          </p>
          <p className="text-xs text-[#64748B]">{p.subcategory || p.fabricType}</p>
        </div>
      ),
    },
    {
      key: 'price',
      header: 'Selling / Discount',
      align: 'right',
      sortable: true,
      sortValue: (p) => p.discountPrice ?? p.sellingPrice,
      render: (p) => (
        <div>
          <p className="font-semibold text-[#1E293B]">{formatINR(p.sellingPrice)}</p>
          {p.discountPrice !== undefined && (
            <p className="text-xs font-medium text-emerald-700">
              Disc: {formatINR(p.discountPrice)}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'stock',
      header: 'Warehouse Stock',
      align: 'center',
      sortable: true,
      sortValue: (p) => getProductTotalAvailable(state.warehouseStocks, p),
      render: (p) => {
        const avail = getProductTotalAvailable(state.warehouseStocks, p);
        const total = getProductTotalPhysical(state.warehouseStocks, p);
        return (
          <div>
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                avail === 0
                  ? 'bg-rose-50 text-rose-700'
                  : avail <= 10
                  ? 'bg-amber-50 text-amber-700'
                  : 'bg-emerald-50 text-emerald-700'
              }`}
            >
              {avail} avail
            </span>
            <p className="mt-0.5 text-[11px] text-[#64748B]">{total} total</p>
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      align: 'center',
      render: (p) => <StatusBadge status={p.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (p) => (
        <div className="inline-flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            aria-label={`View ${p.name}`}
            onClick={() => setViewProduct(p)}
          >
            <Eye className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Edit ${p.name}`}
            onClick={() => openEditModal(p)}
          >
            <Edit2 className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Delete ${p.name}`}
            className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
            onClick={() => setDeleteTarget(p)}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <PageContainer>
      <PageHeader
        title="Products"
        subtitle="Manage children's clothing products and sized variants. Stock is strictly managed via Inventory & Warehouse."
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
              Add Product
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Total Products"
          value={state.products.length}
          subtitle={`${totalVariants} total variants`}
          icon={<Package className="h-5 w-5" />}
          accent="navy"
          highlight
        />
        <StatCard
          label="Active Variants"
          value={totalVariants}
          subtitle="Unique SKU per variant"
          icon={<Package className="h-5 w-5" />}
          accent="blue"
        />
        <StatCard
          label="Zero-Stock Products"
          value={zeroStockProducts}
          subtitle="Awaiting Stock-In or PO receipt"
          icon={<Package className="h-5 w-5" />}
          accent="amber"
        />
      </div>

      <SearchFilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search products by name, SKU, brand, or fabric..."
        filters={
          <>
            <div className="w-40">
              <Select
                aria-label="Filter by category"
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setPage(1);
                }}
                options={[
                  { label: 'All Categories', value: 'ALL' },
                  ...state.categories.map((c) => ({ label: c.name, value: c.id })),
                ]}
              />
            </div>
            <div className="w-32">
              <Select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as 'ALL' | Product['status']);
                  setPage(1);
                }}
                options={[
                  { label: 'All Status', value: 'ALL' },
                  { label: 'Active', value: 'Active' },
                  { label: 'Inactive', value: 'Inactive' },
                  { label: 'Draft', value: 'Draft' },
                ]}
              />
            </div>
            <div className="w-36">
              <Select
                aria-label="Filter by stock"
                value={stockFilter}
                onChange={(e) => {
                  setStockFilter(
                    e.target.value as 'ALL' | 'IN_STOCK' | 'ZERO_STOCK'
                  );
                  setPage(1);
                }}
                options={[
                  { label: 'All Stock', value: 'ALL' },
                  { label: 'In Stock (>0)', value: 'IN_STOCK' },
                  { label: 'Zero Stock (0)', value: 'ZERO_STOCK' },
                ]}
              />
            </div>
          </>
        }
        showReset={
          search.length > 0 ||
          categoryFilter !== 'ALL' ||
          statusFilter !== 'ALL' ||
          stockFilter !== 'ALL'
        }
        onReset={() => {
          setSearch('');
          setCategoryFilter('ALL');
          setStatusFilter('ALL');
          setStockFilter('ALL');
          setPage(1);
        }}
      />

      <DataTable
        data={pagedProducts}
        columns={columns}
        rowKey={(p) => p.id}
        emptyTitle="No products match your filters"
        emptyDescription="Clear filters or add a new children's apparel product."
      />

      <Pagination
        page={page}
        pageSize={pageSize}
        totalItems={filteredProducts.length}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
      />

      {/* Add/Edit Product Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? 'Edit Product & Variants' : 'Add Product'}
        subtitle="New variants initialize with 0 stock across all warehouses."
        size="xl"
        footer={
          <>
            <Button variant="outline" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSaveProduct}>
              {editingId ? 'Save Changes' : 'Create Product'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs text-[#172554]">
            <Info className="h-4 w-4 shrink-0 text-[#4355DB]" />
            <span>
              <strong>Zero-Stock Rule:</strong> Creating a product or adding variants creates
              0 physical stock. Increase stock separately in Inventory &amp; Warehouse.
            </span>
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
            >
              {formError}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Product Name" htmlFor="prd-name" required>
              <Input
                id="prd-name"
                value={formState.name}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, name: e.target.value }))
                }
                placeholder="e.g. Kabir Festive Silk Kurta"
              />
            </FormField>

            <FormField label="Brand" htmlFor="prd-brand" required>
              <Input
                id="prd-brand"
                value={formState.brand}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, brand: e.target.value }))
                }
                placeholder="e.g. KiddoLoom"
              />
            </FormField>

            <FormField label="Category" htmlFor="prd-cat" required>
              <Select
                id="prd-cat"
                value={formState.categoryId}
                onChange={(e) => {
                  const catId = e.target.value;
                  const nextCat = categoryMap.get(catId);
                  setFormState((prev) => ({
                    ...prev,
                    categoryId: catId,
                    subcategory: nextCat?.subcategories[0] ?? '',
                  }));
                }}
                options={state.categories.map((c) => ({ label: c.name, value: c.id }))}
              />
            </FormField>

            <FormField label="Subcategory" htmlFor="prd-subcat">
              {selectedFormCategory && selectedFormCategory.subcategories.length > 0 ? (
                <Select
                  id="prd-subcat"
                  value={formState.subcategory}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, subcategory: e.target.value }))
                  }
                  options={selectedFormCategory.subcategories.map((s) => ({
                    label: s,
                    value: s,
                  }))}
                />
              ) : (
                <Input
                  id="prd-subcat"
                  value={formState.subcategory}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, subcategory: e.target.value }))
                  }
                  placeholder="Subcategory"
                />
              )}
            </FormField>

            <FormField label="Fabric Type" htmlFor="prd-fabric">
              <Input
                id="prd-fabric"
                value={formState.fabricType}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, fabricType: e.target.value }))
                }
                placeholder="e.g. Organic Cotton"
              />
            </FormField>

            <FormField label="Product Status" htmlFor="prd-status">
              <Select
                id="prd-status"
                value={formState.status}
                onChange={(e) =>
                  setFormState((prev) => ({
                    ...prev,
                    status: e.target.value as Product['status'],
                  }))
                }
                options={[
                  { label: 'Active', value: 'Active' },
                  { label: 'Inactive', value: 'Inactive' },
                  { label: 'Draft', value: 'Draft' },
                ]}
              />
            </FormField>

            <FormField label="Base Cost Price (₹)" htmlFor="prd-cost">
              <Input
                id="prd-cost"
                type="number"
                min={0}
                value={formState.costPrice}
                onChange={(e) =>
                  setFormState((prev) => ({
                    ...prev,
                    costPrice: Number(e.target.value),
                  }))
                }
              />
            </FormField>

            <FormField label="Base Selling Price (₹)" htmlFor="prd-sell">
              <Input
                id="prd-sell"
                type="number"
                min={1}
                value={formState.sellingPrice}
                onChange={(e) =>
                  setFormState((prev) => ({
                    ...prev,
                    sellingPrice: Number(e.target.value),
                  }))
                }
              />
            </FormField>

            <FormField label="Base Discount Price (₹)" htmlFor="prd-disc">
              <Input
                id="prd-disc"
                type="number"
                min={0}
                value={formState.discountPrice ?? ''}
                onChange={(e) =>
                  setFormState((prev) => ({
                    ...prev,
                    discountPrice:
                      e.target.value === '' ? undefined : Number(e.target.value),
                  }))
                }
                placeholder="Optional"
              />
            </FormField>

            <FormField label="Product Image URL or Upload" htmlFor="prd-img">
              <div className="flex items-center gap-2.5">
                <img
                  src={formState.images[0] || DEFAULT_PROD_IMAGE}
                  alt="Preview"
                  className="h-9 w-9 shrink-0 rounded-lg border border-[#E2E8F0] object-cover"
                />
                <div className="flex-1 space-y-1">
                  <Input
                    id="prd-img"
                    value={formState.images[0] ?? ''}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, images: [e.target.value] }))
                    }
                    placeholder="Image URL"
                  />
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleProductImageUpload}
                    className="block text-[11px] text-[#64748B]"
                  />
                </div>
              </div>
            </FormField>
          </div>

          <FormField label="Description" htmlFor="prd-desc">
            <textarea
              id="prd-desc"
              rows={2}
              value={formState.description}
              onChange={(e) =>
                setFormState((prev) => ({ ...prev, description: e.target.value }))
              }
              className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm text-[#1E293B]"
              placeholder="Fabric weave, wash care, age fit details..."
            />
          </FormField>

          {/* Variants Section */}
          <div className="space-y-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-[#172554]">
                  Product Variants (0 Initial Stock)
                </h3>
                <p className="text-xs text-[#64748B]">
                  Each variant requires a globally unique SKU and size/colour pricing.
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                leftIcon={<Plus className="h-3.5 w-3.5" />}
                onClick={handleAddVariantRow}
              >
                Add Variant
              </Button>
            </div>

            <div className="space-y-3">
              {formState.variants.map((variant, idx) => (
                <div
                  key={variant.id ?? `new-${idx}`}
                  className="grid gap-2.5 rounded-lg border border-[#E2E8F0] bg-white p-3 sm:grid-cols-6"
                >
                  <FormField label="Unique SKU" required className="sm:col-span-2">
                    <Input
                      value={variant.sku}
                      onChange={(e) =>
                        handleVariantChange(idx, 'sku', e.target.value)
                      }
                      placeholder="e.g. KL-BKP-GLD-M"
                    />
                  </FormField>

                  <FormField label="Size">
                    <Select
                      value={variant.size}
                      onChange={(e) =>
                        handleVariantChange(idx, 'size', e.target.value as SizeCode)
                      }
                      options={SIZES.map((sz) => ({ label: sz, value: sz }))}
                    />
                  </FormField>

                  <FormField label="Colour">
                    <Input
                      value={variant.colour}
                      onChange={(e) =>
                        handleVariantChange(idx, 'colour', e.target.value)
                      }
                      placeholder="Colour"
                    />
                  </FormField>

                  <FormField label="Cost (₹)">
                    <Input
                      type="number"
                      min={0}
                      value={variant.costPrice}
                      onChange={(e) =>
                        handleVariantChange(idx, 'costPrice', Number(e.target.value))
                      }
                    />
                  </FormField>

                  <div className="flex items-end gap-1.5">
                    <FormField label="Sell (₹)" className="flex-1">
                      <Input
                        type="number"
                        min={1}
                        value={variant.sellingPrice}
                        onChange={(e) =>
                          handleVariantChange(
                            idx,
                            'sellingPrice',
                            Number(e.target.value)
                          )
                        }
                      />
                    </FormField>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Remove variant ${idx + 1}`}
                      className="text-rose-600 hover:bg-rose-50"
                      onClick={() => handleRemoveVariantRow(idx)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Modal>

      {/* View Product Details Modal */}
      <Modal
        open={Boolean(viewProduct)}
        onClose={() => setViewProduct(null)}
        title={viewProduct?.name ?? 'Product Details'}
        subtitle={
          viewProduct
            ? `${viewProduct.id} • ${
                categoryMap.get(viewProduct.categoryId)?.name ?? viewProduct.categoryId
              } • ${viewProduct.fabricType}`
            : ''
        }
        size="lg"
        footer={
          <Button variant="outline" onClick={() => setViewProduct(null)}>
            Close
          </Button>
        }
      >
        {viewProduct && (
          <div className="space-y-4">
            <div className="flex flex-col gap-4 sm:flex-row">
              <img
                src={viewProduct.images[0] || DEFAULT_PROD_IMAGE}
                alt={viewProduct.name}
                className="h-28 w-28 shrink-0 rounded-xl border border-[#E2E8F0] object-cover"
              />
              <div className="space-y-1.5 text-sm">
                <p className="text-[#475569]">{viewProduct.description}</p>
                <p className="text-xs text-[#64748B]">
                  Brand: <strong className="text-[#1E293B]">{viewProduct.brand}</strong> •
                  Subcategory:{' '}
                  <strong className="text-[#1E293B]">{viewProduct.subcategory}</strong>
                </p>
                <div className="pt-1">
                  <StatusBadge status={viewProduct.status} />
                </div>
              </div>
            </div>

            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Variant &amp; Warehouse Stock Breakdown
              </h3>
              <div className="overflow-x-auto rounded-lg border border-[#E2E8F0]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]">
                    <tr>
                      <th className="px-3 py-2">SKU</th>
                      <th className="px-3 py-2">Size / Colour</th>
                      <th className="px-3 py-2 text-right">Cost / Sell</th>
                      {state.warehouses.map((wh) => (
                        <th key={wh.id} className="px-3 py-2 text-center">
                          {wh.code} (Avail)
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {viewProduct.variants.map((v) => (
                      <tr key={v.id}>
                        <td className="px-3 py-2 font-mono font-semibold text-[#172554]">
                          {v.sku}
                        </td>
                        <td className="px-3 py-2">
                          {v.size} / {v.colour}
                        </td>
                        <td className="px-3 py-2 text-right">
                          {formatINR(v.costPrice)} / {formatINR(v.sellingPrice)}
                        </td>
                        {state.warehouses.map((wh) => {
                          const stk = resolveWarehouseStock(
                            state.warehouseStocks,
                            wh.id,
                            v.id
                          );
                          return (
                            <td key={wh.id} className="px-3 py-2 text-center font-semibold">
                              {getAvailableStock(stk)}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Product?"
        message={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.name}"? Products with warehouse stock (>0) or existing order/PO references cannot be deleted.`
            : ''
        }
        confirmLabel="Delete Product"
      />

      {previewImg && (
        <ImagePreviewModal
          open
          onClose={() => setPreviewImg(null)}
          src={previewImg.src}
          title={previewImg.title}
        />
      )}
    </PageContainer>
  );
}
