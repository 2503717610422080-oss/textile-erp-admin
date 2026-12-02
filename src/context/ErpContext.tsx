import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createInitialErpState, ERP_SCHEMA_VERSION } from '@/data';
import type {
  AuditLog,
  Category,
  Customer,
  CustomerAddress,
  ErpModuleKey,
  ErpState,
  Notification,
  Product,
  ProductVariant,
  Warehouse,
  WarehouseStock,
} from '@/types';
import { generateId } from '@/utils/formatters';
import { getAvailableStock } from '@/utils/inventoryHelpers';
import {
  validateAndApplyBatchStockOperation,
  type BatchStockOperationInput,
} from '@/utils/inventoryValidators';

export const ERP_STORAGE_KEY = 'textile_erp_admin_v1';

export type StorageInitStatus = 'seed' | 'restored' | 'recovered';

export interface ActionResult<T = undefined> {
  ok: boolean;
  error?: string;
  data?: T;
}

export interface CategoryInput {
  name: string;
  slug: string;
  description: string;
  image: string;
  subcategories: string[];
  status: 'Active' | 'Inactive';
}

export interface ProductVariantInput {
  id?: string;
  sku: string;
  size: ProductVariant['size'];
  colour: string;
  costPrice: number;
  sellingPrice: number;
  discountPrice?: number;
  image?: string;
}

export interface ProductInput {
  name: string;
  description: string;
  categoryId: string;
  subcategory: string;
  fabricType: string;
  brand: string;
  images: string[];
  costPrice: number;
  sellingPrice: number;
  discountPrice?: number;
  status: Product['status'];
  variants: ProductVariantInput[];
}

export interface WarehouseInput {
  name: string;
  code: string;
  address: string;
  city: string;
  state: string;
  storageLocation: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  status: 'Active' | 'Inactive';
  isDefault: boolean;
}

export interface CustomerInput {
  name: string;
  email: string;
  phone: string;
  registrationDate: string;
  status: 'Active' | 'Inactive';
  notes?: string;
  address: Omit<CustomerAddress, 'id' | 'isDefault'>;
}

interface ErpActions {
  resetDemoData: () => void;
  restoreSampleData: () => void;
  clearActivityHistory: () => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  appendAuditLog: (entry: {
    adminName: string;
    action: string;
    module: ErpModuleKey | 'auth';
    recordId: string;
    description: string;
  }) => void;

  // Phase 3: Categories
  createCategory: (input: CategoryInput, adminName?: string) => ActionResult<Category>;
  updateCategory: (
    id: string,
    input: CategoryInput,
    adminName?: string
  ) => ActionResult<Category>;
  deleteCategory: (id: string, adminName?: string) => ActionResult;

  // Phase 3: Products (strictly 0 initial stock)
  createProduct: (input: ProductInput, adminName?: string) => ActionResult<Product>;
  updateProduct: (
    id: string,
    input: ProductInput,
    adminName?: string
  ) => ActionResult<Product>;
  deleteProduct: (id: string, adminName?: string) => ActionResult;

  // Phase 3: Warehouses & Inventory
  createWarehouse: (input: WarehouseInput, adminName?: string) => ActionResult<Warehouse>;
  updateWarehouse: (
    id: string,
    input: WarehouseInput,
    adminName?: string
  ) => ActionResult<Warehouse>;
  executeStockOperation: (input: BatchStockOperationInput) => ActionResult;
  updateStockThreshold: (
    warehouseId: string,
    variantId: string,
    minThreshold: number,
    adminName?: string
  ) => ActionResult;

  // Phase 3: Customers
  createCustomer: (input: CustomerInput, adminName?: string) => ActionResult<Customer>;
  updateCustomer: (
    id: string,
    input: CustomerInput,
    adminName?: string
  ) => ActionResult<Customer>;
  deleteCustomer: (id: string, adminName?: string) => ActionResult;
}

interface ErpContextValue {
  state: ErpState;
  storageStatus: StorageInitStatus;
  actions: ErpActions;
}

const ErpContext = createContext<ErpContextValue | null>(null);

const REQUIRED_ARRAY_KEYS: (keyof ErpState)[] = [
  'categories',
  'products',
  'warehouses',
  'warehouseStocks',
  'stockMovements',
  'rejectedStocks',
  'customers',
  'orders',
  'payments',
  'invoices',
  'shipments',
  'returns',
  'coupons',
  'suppliers',
  'purchaseOrders',
  'purchaseReceipts',
  'staff',
  'roles',
  'auditLogs',
  'notifications',
];

function isValidErpState(candidate: unknown): candidate is ErpState {
  if (typeof candidate !== 'object' || candidate === null) return false;
  const obj = candidate as Partial<ErpState>;
  if (obj.schemaVersion !== ERP_SCHEMA_VERSION) return false;
  if (typeof obj.settings !== 'object' || obj.settings === null) return false;
  return REQUIRED_ARRAY_KEYS.every((key) => Array.isArray(obj[key]));
}

function loadInitialState(): { state: ErpState; status: StorageInitStatus } {
  try {
    const raw = window.localStorage.getItem(ERP_STORAGE_KEY);
    if (!raw) {
      const fresh = createInitialErpState();
      window.localStorage.setItem(ERP_STORAGE_KEY, JSON.stringify(fresh));
      return { state: fresh, status: 'seed' };
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isValidErpState(parsed)) {
      const recovered = createInitialErpState();
      window.localStorage.setItem(ERP_STORAGE_KEY, JSON.stringify(recovered));
      return { state: recovered, status: 'recovered' };
    }
    return { state: parsed, status: 'restored' };
  } catch {
    const fallback = createInitialErpState();
    try {
      window.localStorage.setItem(ERP_STORAGE_KEY, JSON.stringify(fallback));
    } catch {
      // Ignore storage write error
    }
    return { state: fallback, status: 'recovered' };
  }
}

function makeAuditEntry(
  adminName: string,
  action: string,
  module: ErpModuleKey | 'auth',
  recordId: string,
  description: string
): AuditLog {
  const now = new Date();
  return {
    id: generateId('LOG'),
    adminName,
    action,
    module,
    recordId,
    date: now.toISOString().slice(0, 10),
    time: now.toTimeString().slice(0, 5),
    timestamp: now.toISOString(),
    description,
  };
}

function normalizePhoneDigits(phone: string): string {
  return phone.replace(/\D/g, '').slice(-10);
}

export function ErpProvider({ children }: { children: ReactNode }) {
  const [initial] = useState(() => loadInitialState());
  const [state, setState] = useState<ErpState>(initial.state);
  const stateRef = useRef<ErpState>(state);
  stateRef.current = state;

  useEffect(() => {
    try {
      window.localStorage.setItem(ERP_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors
    }
  }, [state]);

  const resetDemoData = useCallback(() => {
    const fresh = createInitialErpState();
    stateRef.current = fresh;
    setState(fresh);
  }, []);

  const restoreSampleData = useCallback(() => {
    const fresh = createInitialErpState();
    stateRef.current = fresh;
    setState(fresh);
  }, []);

  const clearActivityHistory = useCallback(() => {
    setState((prev) => ({
      ...prev,
      auditLogs: [],
    }));
  }, []);

  const markNotificationRead = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.id === id ? { ...n, isRead: true } : n
      ),
    }));
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, isRead: true })),
    }));
  }, []);

  const appendAuditLog = useCallback(
    (entry: {
      adminName: string;
      action: string;
      module: ErpModuleKey | 'auth';
      recordId: string;
      description: string;
    }) => {
      const log = makeAuditEntry(
        entry.adminName,
        entry.action,
        entry.module,
        entry.recordId,
        entry.description
      );
      setState((prev) => ({
        ...prev,
        auditLogs: [log, ...prev.auditLogs],
      }));
    },
    []
  );

  // ---------------- CATEGORIES ----------------
  const createCategory = useCallback(
    (input: CategoryInput, adminName = 'admin'): ActionResult<Category> => {
      const current = stateRef.current;
      const trimmedName = input.name.trim();
      if (!trimmedName) {
        return { ok: false, error: 'Category name is required.' };
      }
      if (
        current.categories.some(
          (c) => c.name.trim().toLowerCase() === trimmedName.toLowerCase()
        )
      ) {
        return { ok: false, error: `Category "${trimmedName}" already exists.` };
      }

      const now = new Date().toISOString();
      const created: Category = {
        id: generateId('CAT'),
        name: trimmedName,
        slug:
          input.slug.trim() ||
          trimmedName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
        description: input.description.trim(),
        image: input.image.trim(),
        subcategories: input.subcategories.map((s) => s.trim()).filter(Boolean),
        status: input.status,
        createdAt: now,
        updatedAt: now,
      };

      const log = makeAuditEntry(
        adminName,
        'Category Created',
        'categories',
        created.id,
        `Created category "${created.name}" (${created.subcategories.length} subcategories).`
      );

      setState((prev) => ({
        ...prev,
        categories: [created, ...prev.categories],
        auditLogs: [log, ...prev.auditLogs],
      }));

      return { ok: true, data: created };
    },
    []
  );

  const updateCategory = useCallback(
    (id: string, input: CategoryInput, adminName = 'admin'): ActionResult<Category> => {
      const current = stateRef.current;
      const existing = current.categories.find((c) => c.id === id);
      if (!existing) {
        return { ok: false, error: 'Category not found.' };
      }
      const trimmedName = input.name.trim();
      if (!trimmedName) {
        return { ok: false, error: 'Category name is required.' };
      }
      if (
        current.categories.some(
          (c) =>
            c.id !== id && c.name.trim().toLowerCase() === trimmedName.toLowerCase()
        )
      ) {
        return { ok: false, error: `Another category named "${trimmedName}" exists.` };
      }

      const now = new Date().toISOString();
      const updated: Category = {
        ...existing,
        name: trimmedName,
        slug:
          input.slug.trim() ||
          trimmedName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
        description: input.description.trim(),
        image: input.image.trim(),
        subcategories: input.subcategories.map((s) => s.trim()).filter(Boolean),
        status: input.status,
        updatedAt: now,
      };

      const log = makeAuditEntry(
        adminName,
        'Category Updated',
        'categories',
        id,
        `Updated category "${updated.name}".`
      );

      setState((prev) => ({
        ...prev,
        categories: prev.categories.map((c) => (c.id === id ? updated : c)),
        auditLogs: [log, ...prev.auditLogs],
      }));

      return { ok: true, data: updated };
    },
    []
  );

  const deleteCategory = useCallback(
    (id: string, adminName = 'admin'): ActionResult => {
      const current = stateRef.current;
      const existing = current.categories.find((c) => c.id === id);
      if (!existing) {
        return { ok: false, error: 'Category not found.' };
      }
      const linkedCount = current.products.filter((p) => p.categoryId === id).length;
      if (linkedCount > 0) {
        return {
          ok: false,
          error: `Cannot delete "${existing.name}" because ${linkedCount} product(s) still belong to this category. Reassign or remove those products first.`,
        };
      }

      const log = makeAuditEntry(
        adminName,
        'Category Deleted',
        'categories',
        id,
        `Deleted category "${existing.name}".`
      );

      setState((prev) => ({
        ...prev,
        categories: prev.categories.filter((c) => c.id !== id),
        auditLogs: [log, ...prev.auditLogs],
      }));

      return { ok: true };
    },
    []
  );

  // ---------------- PRODUCTS (ZERO INITIAL STOCK RULE) ----------------
  const createProduct = useCallback(
    (input: ProductInput, adminName = 'admin'): ActionResult<Product> => {
      const current = stateRef.current;
      if (!input.name.trim()) {
        return { ok: false, error: 'Product name is required.' };
      }
      if (!current.categories.some((c) => c.id === input.categoryId)) {
        return { ok: false, error: 'Please select a valid category.' };
      }
      if (input.variants.length === 0) {
        return { ok: false, error: 'Add at least one product variant with a unique SKU.' };
      }

      const existingSkus = new Set(
        current.products.flatMap((p) =>
          p.variants.map((v) => v.sku.trim().toUpperCase())
        )
      );
      const batchSkus = new Set<string>();
      for (const v of input.variants) {
        const sku = v.sku.trim().toUpperCase();
        if (!sku) {
          return { ok: false, error: 'Every variant must have a non-empty SKU.' };
        }
        if (batchSkus.has(sku)) {
          return { ok: false, error: `Duplicate SKU "${sku}" within product variants.` };
        }
        if (existingSkus.has(sku)) {
          return { ok: false, error: `SKU "${sku}" is already used by another product.` };
        }
        batchSkus.add(sku);
        if (v.sellingPrice <= 0 || v.costPrice < 0) {
          return { ok: false, error: `Invalid pricing for SKU "${sku}".` };
        }
        if (v.discountPrice !== undefined && v.discountPrice >= v.sellingPrice) {
          return {
            ok: false,
            error: `Discount price for SKU "${sku}" must be less than selling price.`,
          };
        }
      }

      const now = new Date().toISOString();
      const productId = generateId('PRD');
      const variants: ProductVariant[] = input.variants.map((v) => ({
        id: generateId('VAR'),
        productId,
        sku: v.sku.trim().toUpperCase(),
        size: v.size,
        colour: v.colour.trim(),
        costPrice: v.costPrice,
        sellingPrice: v.sellingPrice,
        discountPrice: v.discountPrice,
        image: v.image?.trim() || undefined,
      }));

      const createdProduct: Product = {
        id: productId,
        name: input.name.trim(),
        description: input.description.trim(),
        categoryId: input.categoryId,
        subcategory: input.subcategory.trim(),
        fabricType: input.fabricType.trim(),
        brand: input.brand.trim(),
        images: input.images.filter(Boolean),
        costPrice: input.costPrice,
        sellingPrice: input.sellingPrice,
        discountPrice: input.discountPrice,
        status: input.status,
        variants,
        createdAt: now,
        updatedAt: now,
      };

      // CRITICAL: Every new variant initializes with ZERO stock across all existing warehouses.
      const zeroStocks: WarehouseStock[] = current.warehouses.flatMap((wh) =>
        variants.map((variant) => ({
          id: generateId('STK'),
          warehouseId: wh.id,
          productId,
          variantId: variant.id,
          sku: variant.sku,
          totalStock: 0,
          reservedStock: 0,
          damagedStock: 0,
          minThreshold: current.settings.inventory.defaultLowStockThreshold,
          updatedAt: now,
        }))
      );

      const log = makeAuditEntry(
        adminName,
        'Product Created',
        'products',
        productId,
        `Created product "${createdProduct.name}" with ${variants.length} variant(s) at 0 initial stock.`
      );

      setState((prev) => ({
        ...prev,
        products: [createdProduct, ...prev.products],
        warehouseStocks: [...prev.warehouseStocks, ...zeroStocks],
        auditLogs: [log, ...prev.auditLogs],
      }));

      return { ok: true, data: createdProduct };
    },
    []
  );

  const updateProduct = useCallback(
    (id: string, input: ProductInput, adminName = 'admin'): ActionResult<Product> => {
      const current = stateRef.current;
      const existing = current.products.find((p) => p.id === id);
      if (!existing) {
        return { ok: false, error: 'Product not found.' };
      }
      if (!input.name.trim()) {
        return { ok: false, error: 'Product name is required.' };
      }
      if (!current.categories.some((c) => c.id === input.categoryId)) {
        return { ok: false, error: 'Please select a valid category.' };
      }
      if (input.variants.length === 0) {
        return { ok: false, error: 'At least one product variant is required.' };
      }

      const otherSkus = new Set(
        current.products
          .filter((p) => p.id !== id)
          .flatMap((p) => p.variants.map((v) => v.sku.trim().toUpperCase()))
      );
      const batchSkus = new Set<string>();
      for (const v of input.variants) {
        const sku = v.sku.trim().toUpperCase();
        if (!sku) return { ok: false, error: 'Every variant must have a non-empty SKU.' };
        if (batchSkus.has(sku)) {
          return { ok: false, error: `Duplicate SKU "${sku}" within product variants.` };
        }
        if (otherSkus.has(sku)) {
          return { ok: false, error: `SKU "${sku}" is already used by another product.` };
        }
        batchSkus.add(sku);
        if (v.sellingPrice <= 0 || v.costPrice < 0) {
          return { ok: false, error: `Invalid pricing for SKU "${sku}".` };
        }
        if (v.discountPrice !== undefined && v.discountPrice >= v.sellingPrice) {
          return {
            ok: false,
            error: `Discount price for SKU "${sku}" must be less than selling price.`,
          };
        }
      }

      // Check removed variants do not hold stock or order/PO references
      const incomingIds = new Set(input.variants.map((v) => v.id).filter(Boolean));
      for (const oldVar of existing.variants) {
        if (!incomingIds.has(oldVar.id)) {
          const hasStock = current.warehouseStocks.some(
            (s) =>
              s.variantId === oldVar.id &&
              (s.totalStock > 0 || s.reservedStock > 0 || s.damagedStock > 0)
          );
          if (hasStock) {
            return {
              ok: false,
              error: `Cannot remove variant "${oldVar.sku}" because it still has warehouse stock.`,
            };
          }
          const usedInOrder = current.orders.some((o) =>
            o.items.some((it) => it.variantId === oldVar.id)
          );
          const usedInPo = current.purchaseOrders.some((po) =>
            po.items.some((it) => it.variantId === oldVar.id)
          );
          if (usedInOrder || usedInPo) {
            return {
              ok: false,
              error: `Cannot remove variant "${oldVar.sku}" because it is referenced by existing orders or purchase orders.`,
            };
          }
        }
      }

      const now = new Date().toISOString();
      const variants: ProductVariant[] = input.variants.map((v) => ({
        id: v.id || generateId('VAR'),
        productId: id,
        sku: v.sku.trim().toUpperCase(),
        size: v.size,
        colour: v.colour.trim(),
        costPrice: v.costPrice,
        sellingPrice: v.sellingPrice,
        discountPrice: v.discountPrice,
        image: v.image?.trim() || undefined,
      }));

      const updatedProduct: Product = {
        ...existing,
        name: input.name.trim(),
        description: input.description.trim(),
        categoryId: input.categoryId,
        subcategory: input.subcategory.trim(),
        fabricType: input.fabricType.trim(),
        brand: input.brand.trim(),
        images: input.images.filter(Boolean),
        costPrice: input.costPrice,
        sellingPrice: input.sellingPrice,
        discountPrice: input.discountPrice,
        status: input.status,
        variants,
        updatedAt: now,
      };

      const skuByVariantId = new Map(variants.map((v) => [v.id, v.sku]));
      const existingStockPairs = new Set(
        current.warehouseStocks.map((s) => `${s.warehouseId}::${s.variantId}`)
      );

      // Update SKUs on retained rows & remove deleted 0-stock rows
      const keptStocks = current.warehouseStocks
        .filter((s) => s.productId !== id || skuByVariantId.has(s.variantId))
        .map((s) =>
          s.productId === id
            ? { ...s, sku: skuByVariantId.get(s.variantId) ?? s.sku }
            : s
        );

      // Initialize 0-stock rows for any newly added variants across all warehouses
      const newZeroStocks: WarehouseStock[] = [];
      for (const wh of current.warehouses) {
        for (const v of variants) {
          const key = `${wh.id}::${v.id}`;
          if (!existingStockPairs.has(key)) {
            newZeroStocks.push({
              id: generateId('STK'),
              warehouseId: wh.id,
              productId: id,
              variantId: v.id,
              sku: v.sku,
              totalStock: 0,
              reservedStock: 0,
              damagedStock: 0,
              minThreshold: current.settings.inventory.defaultLowStockThreshold,
              updatedAt: now,
            });
          }
        }
      }

      const log = makeAuditEntry(
        adminName,
        'Product Updated',
        'products',
        id,
        `Updated product "${updatedProduct.name}" (${variants.length} variant(s)).`
      );

      setState((prev) => ({
        ...prev,
        products: prev.products.map((p) => (p.id === id ? updatedProduct : p)),
        warehouseStocks: [...keptStocks, ...newZeroStocks],
        auditLogs: [log, ...prev.auditLogs],
      }));

      return { ok: true, data: updatedProduct };
    },
    []
  );

  const deleteProduct = useCallback(
    (id: string, adminName = 'admin'): ActionResult => {
      const current = stateRef.current;
      const existing = current.products.find((p) => p.id === id);
      if (!existing) {
        return { ok: false, error: 'Product not found.' };
      }

      const usedInOrder = current.orders.some((o) =>
        o.items.some((it) => it.productId === id)
      );
      const usedInPo = current.purchaseOrders.some((po) =>
        po.items.some((it) => it.productId === id)
      );
      const usedInReturn = current.returns.some((r) => r.productId === id);

      if (usedInOrder || usedInPo || usedInReturn) {
        return {
          ok: false,
          error: `Cannot delete "${existing.name}" because it is referenced by existing orders, purchase orders, or returns. Set its status to Inactive instead.`,
        };
      }

      const hasPhysicalStock = current.warehouseStocks.some(
        (s) =>
          s.productId === id &&
          (s.totalStock > 0 || s.reservedStock > 0 || s.damagedStock > 0)
      );
      if (hasPhysicalStock) {
        return {
          ok: false,
          error: `Cannot delete "${existing.name}" while warehouse stock remains (> 0 units). Clear warehouse stock first or mark Inactive.`,
        };
      }

      const log = makeAuditEntry(
        adminName,
        'Product Deleted',
        'products',
        id,
        `Deleted product "${existing.name}".`
      );

      setState((prev) => ({
        ...prev,
        products: prev.products.filter((p) => p.id !== id),
        warehouseStocks: prev.warehouseStocks.filter((s) => s.productId !== id),
        auditLogs: [log, ...prev.auditLogs],
      }));

      return { ok: true };
    },
    []
  );

  // ---------------- WAREHOUSES & INVENTORY ----------------
  const createWarehouse = useCallback(
    (input: WarehouseInput, adminName = 'admin'): ActionResult<Warehouse> => {
      const current = stateRef.current;
      const name = input.name.trim();
      const code = input.code.trim().toUpperCase();
      if (!name || !code) {
        return { ok: false, error: 'Warehouse name and code are required.' };
      }
      if (current.warehouses.some((w) => w.code.toUpperCase() === code)) {
        return { ok: false, error: `Warehouse code "${code}" already exists.` };
      }

      const now = new Date().toISOString();
      const created: Warehouse = {
        id: generateId('WH'),
        name,
        code,
        address: input.address.trim(),
        city: input.city.trim(),
        state: input.state.trim(),
        storageLocation: input.storageLocation.trim(),
        contactPerson: input.contactPerson?.trim() || undefined,
        phone: input.phone?.trim() || undefined,
        email: input.email?.trim() || undefined,
        status: input.status,
        isDefault: input.isDefault,
        createdAt: now,
      };

      // Initialize zero-stock records for all existing product variants
      const zeroStocks: WarehouseStock[] = current.products.flatMap((p) =>
        p.variants.map((v) => ({
          id: generateId('STK'),
          warehouseId: created.id,
          productId: p.id,
          variantId: v.id,
          sku: v.sku,
          totalStock: 0,
          reservedStock: 0,
          damagedStock: 0,
          minThreshold: current.settings.inventory.defaultLowStockThreshold,
          updatedAt: now,
        }))
      );

      const log = makeAuditEntry(
        adminName,
        'Warehouse Created',
        'inventory',
        created.id,
        `Added warehouse "${created.name}" (${created.code}) with 0 initial stock.`
      );

      setState((prev) => ({
        ...prev,
        warehouses: [
          ...prev.warehouses.map((w) =>
            created.isDefault ? { ...w, isDefault: false } : w
          ),
          created,
        ],
        warehouseStocks: [...prev.warehouseStocks, ...zeroStocks],
        auditLogs: [log, ...prev.auditLogs],
      }));

      return { ok: true, data: created };
    },
    []
  );

  const updateWarehouse = useCallback(
    (
      id: string,
      input: WarehouseInput,
      adminName = 'admin'
    ): ActionResult<Warehouse> => {
      const current = stateRef.current;
      const existing = current.warehouses.find((w) => w.id === id);
      if (!existing) {
        return { ok: false, error: 'Warehouse not found.' };
      }
      const name = input.name.trim();
      const code = input.code.trim().toUpperCase();
      if (!name || !code) {
        return { ok: false, error: 'Warehouse name and code are required.' };
      }
      if (
        current.warehouses.some(
          (w) => w.id !== id && w.code.toUpperCase() === code
        )
      ) {
        return { ok: false, error: `Warehouse code "${code}" already exists.` };
      }

      const updated: Warehouse = {
        ...existing,
        name,
        code,
        address: input.address.trim(),
        city: input.city.trim(),
        state: input.state.trim(),
        storageLocation: input.storageLocation.trim(),
        contactPerson: input.contactPerson?.trim() || undefined,
        phone: input.phone?.trim() || undefined,
        email: input.email?.trim() || undefined,
        status: input.status,
        isDefault: input.isDefault,
      };

      const log = makeAuditEntry(
        adminName,
        'Warehouse Updated',
        'inventory',
        id,
        `Updated warehouse "${updated.name}" (${updated.code}).`
      );

      setState((prev) => ({
        ...prev,
        warehouses: prev.warehouses.map((w) => {
          if (w.id === id) return updated;
          return updated.isDefault ? { ...w, isDefault: false } : w;
        }),
        auditLogs: [log, ...prev.auditLogs],
      }));

      return { ok: true, data: updated };
    },
    []
  );

  const executeStockOperation = useCallback(
    (input: BatchStockOperationInput): ActionResult => {
      const current = stateRef.current;
      const result = validateAndApplyBatchStockOperation(current, input);
      if (!result.ok || !result.nextWarehouseStocks || !result.createdMovements) {
        return { ok: false, error: result.error ?? 'Stock validation failed.' };
      }

      const nextStocks = result.nextWarehouseStocks;
      const movements = result.createdMovements;
      const affectedSkus = Array.from(new Set(movements.map((m) => m.sku)));

      const log = makeAuditEntry(
        input.performedBy,
        `Inventory: ${input.kind}`,
        'inventory',
        movements[0]?.id ?? input.warehouseId,
        `Executed ${input.kind} across ${input.lines.length} line(s): ${affectedSkus.join(', ')}.`
      );

      const lowAlerts: Notification[] = [];
      for (const line of input.lines) {
        const updatedRow = nextStocks.find(
          (s) => s.warehouseId === input.warehouseId && s.variantId === line.variantId
        );
        if (updatedRow && getAvailableStock(updatedRow) <= updatedRow.minThreshold) {
          lowAlerts.push({
            id: generateId('NTF'),
            category: 'Low stock',
            title: `Low Stock Alert: ${updatedRow.sku}`,
            message: `${updatedRow.sku} at ${updatedRow.warehouseId} has ${getAvailableStock(
              updatedRow
            )} available (threshold: ${updatedRow.minThreshold}).`,
            relatedRecordId: updatedRow.id,
            relatedModule: 'inventory',
            isRead: false,
            createdAt: new Date().toISOString(),
          });
        }
      }

      setState((prev) => ({
        ...prev,
        warehouseStocks: nextStocks,
        stockMovements: [...movements, ...prev.stockMovements],
        auditLogs: [log, ...prev.auditLogs],
        notifications: [...lowAlerts, ...prev.notifications],
      }));

      return { ok: true };
    },
    []
  );

  const updateStockThreshold = useCallback(
    (
      warehouseId: string,
      variantId: string,
      minThreshold: number,
      adminName = 'admin'
    ): ActionResult => {
      if (!Number.isFinite(minThreshold) || minThreshold < 0) {
        return { ok: false, error: 'Minimum threshold must be zero or greater.' };
      }
      const threshold = Math.trunc(minThreshold);
      const current = stateRef.current;
      const now = new Date().toISOString();

      let variantSku = '';
      let productId = '';
      for (const p of current.products) {
        const v = p.variants.find((item) => item.id === variantId);
        if (v) {
          variantSku = v.sku;
          productId = p.id;
          break;
        }
      }
      if (!variantSku) {
        return { ok: false, error: 'Variant not found.' };
      }

      const existing = current.warehouseStocks.find(
        (s) => s.warehouseId === warehouseId && s.variantId === variantId
      );

      const log = makeAuditEntry(
        adminName,
        'Threshold Updated',
        'inventory',
        existing?.id ?? variantId,
        `Updated minimum threshold for ${variantSku} at ${warehouseId} to ${threshold}.`
      );

      setState((prev) => {
        const exists = prev.warehouseStocks.some(
          (s) => s.warehouseId === warehouseId && s.variantId === variantId
        );
        const nextStocks = exists
          ? prev.warehouseStocks.map((s) =>
              s.warehouseId === warehouseId && s.variantId === variantId
                ? { ...s, minThreshold: threshold, updatedAt: now }
                : s
            )
          : [
              ...prev.warehouseStocks,
              {
                id: generateId('STK'),
                warehouseId,
                productId,
                variantId,
                sku: variantSku,
                totalStock: 0,
                reservedStock: 0,
                damagedStock: 0,
                minThreshold: threshold,
                updatedAt: now,
              },
            ];
        return {
          ...prev,
          warehouseStocks: nextStocks,
          auditLogs: [log, ...prev.auditLogs],
        };
      });

      return { ok: true };
    },
    []
  );

  // ---------------- CUSTOMERS ----------------
  const createCustomer = useCallback(
    (input: CustomerInput, adminName = 'admin'): ActionResult<Customer> => {
      const current = stateRef.current;
      const email = input.email.trim().toLowerCase();
      const phoneDigits = normalizePhoneDigits(input.phone);

      if (!input.name.trim()) {
        return { ok: false, error: 'Customer name is required.' };
      }
      if (phoneDigits.length < 10) {
        return { ok: false, error: 'Enter a valid 10-digit Indian phone number.' };
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return { ok: false, error: 'Enter a valid email address.' };
      }
      if (current.customers.some((c) => c.email.trim().toLowerCase() === email)) {
        return { ok: false, error: `Customer with email "${email}" already exists.` };
      }
      if (
        current.customers.some((c) => normalizePhoneDigits(c.phone) === phoneDigits)
      ) {
        return {
          ok: false,
          error: `Customer with phone "${input.phone.trim()}" already exists.`,
        };
      }

      const created: Customer = {
        id: generateId('CUS'),
        name: input.name.trim(),
        email,
        phone: input.phone.trim(),
        registrationDate:
          input.registrationDate || new Date().toISOString().slice(0, 10),
        status: input.status,
        notes: input.notes?.trim() || undefined,
        isDemo: true,
        addresses: [
          {
            id: generateId('ADDR'),
            ...input.address,
            recipientName: input.address.recipientName.trim() || input.name.trim(),
            phone: input.address.phone.trim() || input.phone.trim(),
            isDefault: true,
          },
        ],
      };

      const log = makeAuditEntry(
        adminName,
        'Customer Created',
        'customers',
        created.id,
        `Added customer "${created.name}" (${created.email}).`
      );

      const notif: Notification = {
        id: generateId('NTF'),
        category: 'Customer registration',
        title: `New Customer: ${created.name}`,
        message: `Registered demo customer ${created.name} (${created.addresses[0].city}).`,
        relatedRecordId: created.id,
        relatedModule: 'customers',
        isRead: false,
        createdAt: new Date().toISOString(),
      };

      setState((prev) => ({
        ...prev,
        customers: [created, ...prev.customers],
        auditLogs: [log, ...prev.auditLogs],
        notifications: [notif, ...prev.notifications],
      }));

      return { ok: true, data: created };
    },
    []
  );

  const updateCustomer = useCallback(
    (
      id: string,
      input: CustomerInput,
      adminName = 'admin'
    ): ActionResult<Customer> => {
      const current = stateRef.current;
      const existing = current.customers.find((c) => c.id === id);
      if (!existing) {
        return { ok: false, error: 'Customer not found.' };
      }

      const email = input.email.trim().toLowerCase();
      const phoneDigits = normalizePhoneDigits(input.phone);

      if (!input.name.trim()) {
        return { ok: false, error: 'Customer name is required.' };
      }
      if (phoneDigits.length < 10) {
        return { ok: false, error: 'Enter a valid 10-digit Indian phone number.' };
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return { ok: false, error: 'Enter a valid email address.' };
      }
      if (
        current.customers.some(
          (c) => c.id !== id && c.email.trim().toLowerCase() === email
        )
      ) {
        return { ok: false, error: `Another customer uses email "${email}".` };
      }
      if (
        current.customers.some(
          (c) => c.id !== id && normalizePhoneDigits(c.phone) === phoneDigits
        )
      ) {
        return {
          ok: false,
          error: `Another customer uses phone "${input.phone.trim()}".`,
        };
      }

      const primaryAddrId = existing.addresses[0]?.id ?? generateId('ADDR');
      const restAddrs = existing.addresses.slice(1);
      const updated: Customer = {
        ...existing,
        name: input.name.trim(),
        email,
        phone: input.phone.trim(),
        registrationDate: input.registrationDate || existing.registrationDate,
        status: input.status,
        notes: input.notes?.trim() || undefined,
        addresses: [
          {
            id: primaryAddrId,
            ...input.address,
            recipientName: input.address.recipientName.trim() || input.name.trim(),
            phone: input.address.phone.trim() || input.phone.trim(),
            isDefault: true,
          },
          ...restAddrs,
        ],
      };

      const log = makeAuditEntry(
        adminName,
        'Customer Updated',
        'customers',
        id,
        `Updated customer "${updated.name}" (${updated.status}).`
      );

      setState((prev) => ({
        ...prev,
        customers: prev.customers.map((c) => (c.id === id ? updated : c)),
        auditLogs: [log, ...prev.auditLogs],
      }));

      return { ok: true, data: updated };
    },
    []
  );

  const deleteCustomer = useCallback(
    (id: string, adminName = 'admin'): ActionResult => {
      const current = stateRef.current;
      const existing = current.customers.find((c) => c.id === id);
      if (!existing) {
        return { ok: false, error: 'Customer not found.' };
      }
      const hasOrders = current.orders.some((o) => o.customerId === id);
      const hasReturns = current.returns.some((r) => r.customerId === id);
      if (hasOrders || hasReturns) {
        return {
          ok: false,
          error: `Cannot delete "${existing.name}" because existing order or return records reference this customer. Deactivate the account instead.`,
        };
      }

      const log = makeAuditEntry(
        adminName,
        'Customer Deleted',
        'customers',
        id,
        `Deleted customer "${existing.name}".`
      );

      setState((prev) => ({
        ...prev,
        customers: prev.customers.filter((c) => c.id !== id),
        auditLogs: [log, ...prev.auditLogs],
      }));

      return { ok: true };
    },
    []
  );

  const actions = useMemo<ErpActions>(
    () => ({
      resetDemoData,
      restoreSampleData,
      clearActivityHistory,
      markNotificationRead,
      markAllNotificationsRead,
      appendAuditLog,
      createCategory,
      updateCategory,
      deleteCategory,
      createProduct,
      updateProduct,
      deleteProduct,
      createWarehouse,
      updateWarehouse,
      executeStockOperation,
      updateStockThreshold,
      createCustomer,
      updateCustomer,
      deleteCustomer,
    }),
    [
      resetDemoData,
      restoreSampleData,
      clearActivityHistory,
      markNotificationRead,
      markAllNotificationsRead,
      appendAuditLog,
      createCategory,
      updateCategory,
      deleteCategory,
      createProduct,
      updateProduct,
      deleteProduct,
      createWarehouse,
      updateWarehouse,
      executeStockOperation,
      updateStockThreshold,
      createCustomer,
      updateCustomer,
      deleteCustomer,
    ]
  );

  const value = useMemo<ErpContextValue>(
    () => ({
      state,
      storageStatus: initial.status,
      actions,
    }),
    [state, initial.status, actions]
  );

  return <ErpContext.Provider value={value}>{children}</ErpContext.Provider>;
}

export function useErp(): ErpContextValue {
  const ctx = useContext(ErpContext);
  if (!ctx) {
    throw new Error('useErp must be used within an ErpProvider');
  }
  return ctx;
}

export function useErpState(): ErpState {
  return useErp().state;
}

export function useErpActions(): ErpActions {
  return useErp().actions;
}
