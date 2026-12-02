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
  Invoice,
  Notification,
  NotificationCategory,
  Order,
  OrderStatus,
  PaymentTransaction,
  Product,
  ProductVariant,
  ReturnRequest,
  ReturnStatus,
  Shipment,
  ShipmentStatus,
  Warehouse,
  WarehouseStock,
} from '@/types';
import { formatINR, generateId } from '@/utils/formatters';
import { getAvailableStock } from '@/utils/inventoryHelpers';
import {
  validateAndApplyBatchStockOperation,
  type BatchStockOperationInput,
} from '@/utils/inventoryValidators';
import {
  ALLOWED_RETURN_TRANSITIONS,
  applyTransactionRefund,
  buildCommercialInvoice,
  buildDemoOrder,
  buildPaymentTransaction,
  buildReturnRequestValidated,
  cancelOrderAndReleaseStockAtomically,
  completeReturnInspectionAtomically,
  createDispatchShipmentAtomically,
  reserveOrderStockAtomically,
  transitionShipmentStatusSynced,
  validateOrderStatusTransition,
  type CompleteInspectionInput,
  type CreateDispatchShipmentInput,
  type CreateOrderInput,
  type CreateReturnInput,
  type ProcessRefundInput,
  type RecordPaymentInput,
} from '@/utils/phase4Validators';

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

  // Phase 4: Orders
  createOrder: (input: CreateOrderInput, adminName?: string) => ActionResult<Order>;
  updateOrderStatus: (
    orderId: string,
    nextStatus: OrderStatus,
    adminName?: string
  ) => ActionResult<Order>;
  reserveOrderStock: (
    orderId: string,
    warehouseId: string,
    adminName?: string
  ) => ActionResult<Order>;
  cancelOrder: (
    orderId: string,
    reason: string,
    adminName?: string
  ) => ActionResult<Order>;
  updateOrderNotes: (
    orderId: string,
    internalNotes: string,
    adminName?: string
  ) => ActionResult<Order>;

  // Phase 4: Payments & Refunds
  recordPayment: (
    input: RecordPaymentInput,
    adminName?: string
  ) => ActionResult<PaymentTransaction>;
  processRefund: (
    input: ProcessRefundInput,
    adminName?: string
  ) => ActionResult<PaymentTransaction>;

  // Phase 4: Invoices
  generateInvoice: (
    orderId: string,
    invoiceDate?: string,
    notes?: string,
    adminName?: string
  ) => ActionResult<Invoice>;
  cancelInvoice: (
    invoiceId: string,
    reason?: string,
    adminName?: string
  ) => ActionResult<Invoice>;

  // Phase 4: Shipping & Delivery
  createDispatchShipment: (
    input: CreateDispatchShipmentInput,
    adminName?: string
  ) => ActionResult<Shipment>;
  updateShipmentStatus: (
    shipmentId: string,
    nextStatus: ShipmentStatus,
    location?: string,
    description?: string,
    adminName?: string
  ) => ActionResult<Shipment>;

  // Phase 4: Returns & Exchanges
  createReturnRequest: (
    input: CreateReturnInput,
    adminName?: string
  ) => ActionResult<ReturnRequest>;
  updateReturnStatus: (
    returnId: string,
    nextStatus: ReturnStatus,
    notes?: string,
    adminName?: string
  ) => ActionResult<ReturnRequest>;
  completeReturnInspection: (
    input: CompleteInspectionInput,
    adminName?: string
  ) => ActionResult<ReturnRequest>;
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

function makeNotificationEntry(
  category: NotificationCategory,
  title: string,
  message: string,
  relatedModule: ErpModuleKey,
  relatedRecordId?: string
): Notification {
  return {
    id: generateId('NTF'),
    category,
    title,
    message,
    relatedModule,
    relatedRecordId,
    isRead: false,
    createdAt: new Date().toISOString(),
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

  // ---------------- ORDERS (PHASE 4) ----------------
  const createOrder = useCallback(
    (input: CreateOrderInput, adminName = 'admin'): ActionResult<Order> => {
      const current = stateRef.current;
      const built = buildDemoOrder(current, input);
      if (!built.ok) {
        return { ok: false, error: built.error };
      }

      const log = makeAuditEntry(
        adminName,
        'Order Created',
        'orders',
        built.order.id,
        `Created demo order ${built.order.id} (${built.order.items.length} item(s), ${formatINR(built.order.totalAmount)}). Status: Pending.`
      );
      const notif = makeNotificationEntry(
        'New order',
        `New Order ${built.order.id}`,
        `Demo order created for ${formatINR(built.order.totalAmount)} (Pending verification & stock reservation).`,
        'orders',
        built.order.id
      );

      const next: ErpState = {
        ...current,
        orders: [built.order, ...current.orders],
        auditLogs: [log, ...current.auditLogs],
        notifications: [notif, ...current.notifications],
      };
      stateRef.current = next;
      setState(next);

      return { ok: true, data: built.order };
    },
    []
  );

  const updateOrderStatus = useCallback(
    (
      orderId: string,
      nextStatus: OrderStatus,
      adminName = 'admin'
    ): ActionResult<Order> => {
      const current = stateRef.current;
      const existing = current.orders.find((o) => o.id === orderId);
      if (!existing) {
        return { ok: false, error: 'Order not found.' };
      }
      if (nextStatus === 'Cancelled') {
        return {
          ok: false,
          error: 'Use the Cancel Order action with a cancellation reason to release reserved inventory.',
        };
      }
      const check = validateOrderStatusTransition(existing.orderStatus, nextStatus);
      if (!check.ok) {
        return { ok: false, error: check.error };
      }

      const updatedOrder: Order = {
        ...existing,
        orderStatus: nextStatus,
        updatedAt: new Date().toISOString(),
      };
      const log = makeAuditEntry(
        adminName,
        'Order Status Updated',
        'orders',
        orderId,
        `Changed order ${orderId} status from "${existing.orderStatus}" to "${nextStatus}".`
      );

      const next: ErpState = {
        ...current,
        orders: current.orders.map((o) => (o.id === orderId ? updatedOrder : o)),
        auditLogs: [log, ...current.auditLogs],
      };
      stateRef.current = next;
      setState(next);

      return { ok: true, data: updatedOrder };
    },
    []
  );

  const reserveOrderStock = useCallback(
    (orderId: string, warehouseId: string, adminName = 'admin'): ActionResult<Order> => {
      const current = stateRef.current;
      const result = reserveOrderStockAtomically(current, orderId, warehouseId, adminName);
      if (!result.ok) {
        return { ok: false, error: result.error };
      }

      const totalUnits = result.updatedOrder.items.reduce(
        (sum, it) => sum + it.reservedQty,
        0
      );
      const log = makeAuditEntry(
        adminName,
        'Order Stock Reserved',
        'orders',
        orderId,
        `Atomically reserved ${totalUnits} unit(s) for ${orderId} in warehouse ${warehouseId}.`
      );

      const lowStockAlerts: Notification[] = [];
      for (const stock of result.nextWarehouseStocks) {
        const wasAbove = current.warehouseStocks.find((s) => s.id === stock.id);
        const prevAvail = wasAbove ? getAvailableStock(wasAbove) : 0;
        const currAvail = getAvailableStock(stock);
        if (
          prevAvail > stock.minThreshold &&
          currAvail <= stock.minThreshold
        ) {
          lowStockAlerts.push(
            makeNotificationEntry(
              'Low stock',
              `Low Available Stock: ${stock.sku}`,
              `Available stock for ${stock.sku} dropped to ${currAvail} (threshold ${stock.minThreshold}) after order reservation.`,
              'inventory',
              stock.id
            )
          );
        }
      }

      const next: ErpState = {
        ...current,
        orders: current.orders.map((o) =>
          o.id === orderId ? result.updatedOrder : o
        ),
        warehouseStocks: result.nextWarehouseStocks,
        stockMovements: [...result.createdMovements, ...current.stockMovements],
        auditLogs: [log, ...current.auditLogs],
        notifications: [...lowStockAlerts, ...current.notifications],
      };
      stateRef.current = next;
      setState(next);

      return { ok: true, data: result.updatedOrder };
    },
    []
  );

  const cancelOrder = useCallback(
    (orderId: string, reason: string, adminName = 'admin'): ActionResult<Order> => {
      const current = stateRef.current;
      const result = cancelOrderAndReleaseStockAtomically(
        current,
        orderId,
        reason,
        adminName
      );
      if (!result.ok) {
        return { ok: false, error: result.error };
      }

      const log = makeAuditEntry(
        adminName,
        'Order Cancelled',
        'orders',
        orderId,
        `Cancelled order ${orderId} (${reason.trim()}). Released ${result.releasedUnits} reserved unit(s).`
      );

      const next: ErpState = {
        ...current,
        orders: current.orders.map((o) =>
          o.id === orderId ? result.updatedOrder : o
        ),
        warehouseStocks: result.nextWarehouseStocks,
        stockMovements: [...result.createdMovements, ...current.stockMovements],
        auditLogs: [log, ...current.auditLogs],
      };
      stateRef.current = next;
      setState(next);

      return { ok: true, data: result.updatedOrder };
    },
    []
  );

  const updateOrderNotes = useCallback(
    (orderId: string, internalNotes: string, adminName = 'admin'): ActionResult<Order> => {
      const current = stateRef.current;
      const existing = current.orders.find((o) => o.id === orderId);
      if (!existing) {
        return { ok: false, error: 'Order not found.' };
      }
      const updatedOrder: Order = {
        ...existing,
        internalNotes: internalNotes.trim(),
        updatedAt: new Date().toISOString(),
      };
      const log = makeAuditEntry(
        adminName,
        'Order Notes Updated',
        'orders',
        orderId,
        `Updated internal notes for order ${orderId}.`
      );
      const next: ErpState = {
        ...current,
        orders: current.orders.map((o) => (o.id === orderId ? updatedOrder : o)),
        auditLogs: [log, ...current.auditLogs],
      };
      stateRef.current = next;
      setState(next);
      return { ok: true, data: updatedOrder };
    },
    []
  );

  // ---------------- PAYMENTS & REFUNDS (PHASE 4) ----------------
  const recordPayment = useCallback(
    (
      input: RecordPaymentInput,
      adminName = 'admin'
    ): ActionResult<PaymentTransaction> => {
      const current = stateRef.current;
      const result = buildPaymentTransaction(current, input);
      if (!result.ok) {
        return { ok: false, error: result.error };
      }

      const log = makeAuditEntry(
        adminName,
        result.payment.status === 'Failed'
          ? 'Payment Attempt Failed (Demo)'
          : 'Payment Recorded (Demo)',
        'payments',
        result.payment.id,
        `Recorded ${result.payment.status} ${result.payment.method} demo transaction ${result.payment.transactionRef} for order ${result.payment.orderId} (${formatINR(result.payment.amount)}).`
      );
      const notif = makeNotificationEntry(
        'Payment',
        `Payment ${result.payment.status}: ${result.payment.orderId}`,
        `${result.payment.method} attempt (${formatINR(result.payment.amount)}) marked ${result.payment.status}.`,
        'payments',
        result.payment.id
      );

      const next: ErpState = {
        ...current,
        payments: [result.payment, ...current.payments],
        auditLogs: [log, ...current.auditLogs],
        notifications: [notif, ...current.notifications],
      };
      stateRef.current = next;
      setState(next);

      return { ok: true, data: result.payment };
    },
    []
  );

  const processRefund = useCallback(
    (
      input: ProcessRefundInput,
      adminName = 'admin'
    ): ActionResult<PaymentTransaction> => {
      const current = stateRef.current;
      const result = applyTransactionRefund(current, input, adminName);
      if (!result.ok) {
        return { ok: false, error: result.error };
      }

      const log = makeAuditEntry(
        adminName,
        'Demo Refund Processed',
        'payments',
        result.updatedPayment.id,
        `Processed ${formatINR(result.refundEntry.amount)} demo refund on ${result.updatedPayment.id} for order ${result.updatedPayment.orderId}. Status: ${result.updatedPayment.status}.`
      );
      const notif = makeNotificationEntry(
        'Refund',
        `Demo Refund Issued: ${result.updatedPayment.orderId}`,
        `Refunded ${formatINR(result.refundEntry.amount)} (${result.refundEntry.reason}).`,
        'payments',
        result.updatedPayment.id
      );

      const next: ErpState = {
        ...current,
        payments: current.payments.map((p) =>
          p.id === result.updatedPayment.id ? result.updatedPayment : p
        ),
        auditLogs: [log, ...current.auditLogs],
        notifications: [notif, ...current.notifications],
      };
      stateRef.current = next;
      setState(next);

      return { ok: true, data: result.updatedPayment };
    },
    []
  );

  // ---------------- INVOICES (PHASE 4) ----------------
  const generateInvoice = useCallback(
    (
      orderId: string,
      invoiceDate?: string,
      notes?: string,
      adminName = 'admin'
    ): ActionResult<Invoice> => {
      const current = stateRef.current;
      const result = buildCommercialInvoice(current, orderId, invoiceDate, notes);
      if (!result.ok) {
        return { ok: false, error: result.error };
      }

      const log = makeAuditEntry(
        adminName,
        'Commercial Invoice Generated',
        'invoices',
        result.invoice.id,
        `Generated non-GST commercial invoice ${result.invoice.invoiceNumber} for order ${orderId} (${formatINR(result.invoice.totalAmount)}).`
      );

      const next: ErpState = {
        ...current,
        invoices: [result.invoice, ...current.invoices],
        orders: current.orders.map((o) =>
          o.id === orderId
            ? { ...o, invoiceId: result.invoice.id, updatedAt: new Date().toISOString() }
            : o
        ),
        settings: {
          ...current.settings,
          invoice: {
            ...current.settings.invoice,
            nextSequence: result.nextSequence,
          },
        },
        auditLogs: [log, ...current.auditLogs],
      };
      stateRef.current = next;
      setState(next);

      return { ok: true, data: result.invoice };
    },
    []
  );

  const cancelInvoice = useCallback(
    (invoiceId: string, reason = 'Administrative cancellation', adminName = 'admin'): ActionResult<Invoice> => {
      const current = stateRef.current;
      const existing = current.invoices.find((inv) => inv.id === invoiceId);
      if (!existing) {
        return { ok: false, error: 'Invoice not found.' };
      }
      if (existing.status === 'Cancelled') {
        return { ok: false, error: `Invoice ${existing.invoiceNumber} is already Cancelled.` };
      }

      const updated: Invoice = {
        ...existing,
        status: 'Cancelled',
        notes: `${existing.notes ? `${existing.notes} | ` : ''}Cancelled: ${reason.trim() || 'Administrative cancellation'}`,
      };
      const log = makeAuditEntry(
        adminName,
        'Commercial Invoice Cancelled',
        'invoices',
        invoiceId,
        `Cancelled commercial invoice ${existing.invoiceNumber} (${reason.trim()}). Payment transactions remain independent.`
      );

      const next: ErpState = {
        ...current,
        invoices: current.invoices.map((inv) =>
          inv.id === invoiceId ? updated : inv
        ),
        auditLogs: [log, ...current.auditLogs],
      };
      stateRef.current = next;
      setState(next);

      return { ok: true, data: updated };
    },
    []
  );

  // ---------------- SHIPPING & DELIVERY (PHASE 4) ----------------
  const createDispatchShipment = useCallback(
    (
      input: CreateDispatchShipmentInput,
      adminName = 'admin'
    ): ActionResult<Shipment> => {
      const current = stateRef.current;
      const result = createDispatchShipmentAtomically(current, input, adminName);
      if (!result.ok) {
        return { ok: false, error: result.error };
      }

      const totalUnits = result.shipment.items.reduce((s, it) => s + it.quantity, 0);
      const log = makeAuditEntry(
        adminName,
        'Shipment Dispatched',
        'shipping',
        result.shipment.id,
        `Dispatched ${totalUnits} unit(s) for order ${result.updatedOrder.id} via ${result.shipment.courierPartner} (${result.shipment.trackingNumber}).`
      );
      const notif = makeNotificationEntry(
        'Shipping',
        `Dispatched ${result.updatedOrder.id}`,
        `Shipment ${result.shipment.id} (${totalUnits} unit(s)) dispatched via ${result.shipment.courierPartner}.`,
        'shipping',
        result.shipment.id
      );

      const next: ErpState = {
        ...current,
        shipments: [result.shipment, ...current.shipments],
        orders: current.orders.map((o) =>
          o.id === result.updatedOrder.id ? result.updatedOrder : o
        ),
        warehouseStocks: result.nextWarehouseStocks,
        stockMovements: [...result.createdMovements, ...current.stockMovements],
        auditLogs: [log, ...current.auditLogs],
        notifications: [notif, ...current.notifications],
      };
      stateRef.current = next;
      setState(next);

      return { ok: true, data: result.shipment };
    },
    []
  );

  const updateShipmentStatus = useCallback(
    (
      shipmentId: string,
      nextStatus: ShipmentStatus,
      location = '',
      description = '',
      adminName = 'admin'
    ): ActionResult<Shipment> => {
      const current = stateRef.current;
      const result = transitionShipmentStatusSynced(
        current,
        shipmentId,
        nextStatus,
        location,
        description
      );
      if (!result.ok) {
        return { ok: false, error: result.error };
      }

      const log = makeAuditEntry(
        adminName,
        'Shipment Status Updated',
        'shipping',
        shipmentId,
        `Shipment ${shipmentId} updated to "${nextStatus}"${result.updatedOrder ? ` (Order ${result.updatedOrder.id} synced to "${result.updatedOrder.orderStatus}")` : ''}.`
      );
      const notif = makeNotificationEntry(
        'Shipping',
        `Shipment ${shipmentId}: ${nextStatus}`,
        description.trim() || `Tracking ${result.updatedShipment.trackingNumber} is now ${nextStatus}.`,
        'shipping',
        shipmentId
      );

      const next: ErpState = {
        ...current,
        shipments: current.shipments.map((s) =>
          s.id === shipmentId ? result.updatedShipment : s
        ),
        orders: result.updatedOrder
          ? current.orders.map((o) =>
              o.id === result.updatedOrder!.id ? result.updatedOrder! : o
            )
          : current.orders,
        auditLogs: [log, ...current.auditLogs],
        notifications: [notif, ...current.notifications],
      };
      stateRef.current = next;
      setState(next);

      return { ok: true, data: result.updatedShipment };
    },
    []
  );

  // ---------------- RETURNS & EXCHANGES (PHASE 4) ----------------
  const createReturnRequest = useCallback(
    (input: CreateReturnInput, adminName = 'admin'): ActionResult<ReturnRequest> => {
      const current = stateRef.current;
      const result = buildReturnRequestValidated(current, input);
      if (!result.ok) {
        return { ok: false, error: result.error };
      }

      const log = makeAuditEntry(
        adminName,
        'Return Request Created',
        'returns',
        result.returnRequest.id,
        `Created ${result.returnRequest.requestType} request ${result.returnRequest.id} for ${result.returnRequest.sku} x${result.returnRequest.quantity} (Order ${result.returnRequest.orderId}).`
      );
      const notif = makeNotificationEntry(
        'Return request',
        `New ${result.returnRequest.requestType}: ${result.returnRequest.id}`,
        `${result.returnRequest.sku} x${result.returnRequest.quantity} requested for order ${result.returnRequest.orderId}.`,
        'returns',
        result.returnRequest.id
      );

      const next: ErpState = {
        ...current,
        returns: [result.returnRequest, ...current.returns],
        auditLogs: [log, ...current.auditLogs],
        notifications: [notif, ...current.notifications],
      };
      stateRef.current = next;
      setState(next);

      return { ok: true, data: result.returnRequest };
    },
    []
  );

  const updateReturnStatus = useCallback(
    (
      returnId: string,
      nextStatus: ReturnStatus,
      notes = '',
      adminName = 'admin'
    ): ActionResult<ReturnRequest> => {
      const current = stateRef.current;
      const existing = current.returns.find((r) => r.id === returnId);
      if (!existing) {
        return { ok: false, error: 'Return request not found.' };
      }
      if (nextStatus === 'Completed') {
        return {
          ok: false,
          error: 'Complete the 3-way warehouse inspection modal to mark a return Completed.',
        };
      }
      const allowed = ALLOWED_RETURN_TRANSITIONS[existing.returnStatus] ?? [];
      if (!allowed.includes(nextStatus)) {
        return {
          ok: false,
          error: `Invalid return transition from "${existing.returnStatus}" to "${nextStatus}".`,
        };
      }

      const updated: ReturnRequest = {
        ...existing,
        returnStatus: nextStatus,
        inspection:
          notes.trim() && existing.inspection
            ? { ...existing.inspection, inspectionNotes: notes.trim() }
            : existing.inspection,
      };
      const log = makeAuditEntry(
        adminName,
        'Return Status Updated',
        'returns',
        returnId,
        `Updated return ${returnId} status from "${existing.returnStatus}" to "${nextStatus}".`
      );

      const next: ErpState = {
        ...current,
        returns: current.returns.map((r) => (r.id === returnId ? updated : r)),
        auditLogs: [log, ...current.auditLogs],
      };
      stateRef.current = next;
      setState(next);

      return { ok: true, data: updated };
    },
    []
  );

  const completeReturnInspection = useCallback(
    (
      input: CompleteInspectionInput,
      adminName = 'admin'
    ): ActionResult<ReturnRequest> => {
      const current = stateRef.current;
      const result = completeReturnInspectionAtomically(current, input, adminName);
      if (!result.ok) {
        return { ok: false, error: result.error };
      }

      const { sellableQty, damagedQty, rejectedQty } = result.updatedReturn.inspection!;
      const log = makeAuditEntry(
        adminName,
        'Return Inspection Completed',
        'returns',
        result.updatedReturn.id,
        `Completed 3-way inspection for ${result.updatedReturn.id}: Sellable ${sellableQty}, Damaged ${damagedQty}, Rejected ${rejectedQty}.`
      );
      const notif = makeNotificationEntry(
        'Return request',
        `Return Inspected: ${result.updatedReturn.id}`,
        `Stock updated — Sellable: ${sellableQty}, Damaged: ${damagedQty}, Rejected (excluded): ${rejectedQty}.`,
        'returns',
        result.updatedReturn.id
      );

      const next: ErpState = {
        ...current,
        returns: current.returns.map((r) =>
          r.id === result.updatedReturn.id ? result.updatedReturn : r
        ),
        orders: result.updatedOrder
          ? current.orders.map((o) =>
              o.id === result.updatedOrder!.id ? result.updatedOrder! : o
            )
          : current.orders,
        warehouseStocks: result.nextWarehouseStocks,
        stockMovements: [...result.createdMovements, ...current.stockMovements],
        rejectedStocks: result.createdRejectedRecord
          ? [result.createdRejectedRecord, ...current.rejectedStocks]
          : current.rejectedStocks,
        auditLogs: [log, ...current.auditLogs],
        notifications: [notif, ...current.notifications],
      };
      stateRef.current = next;
      setState(next);

      return { ok: true, data: result.updatedReturn };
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
      createOrder,
      updateOrderStatus,
      reserveOrderStock,
      cancelOrder,
      updateOrderNotes,
      recordPayment,
      processRefund,
      generateInvoice,
      cancelInvoice,
      createDispatchShipment,
      updateShipmentStatus,
      createReturnRequest,
      updateReturnStatus,
      completeReturnInspection,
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
      createOrder,
      updateOrderStatus,
      reserveOrderStock,
      cancelOrder,
      updateOrderNotes,
      recordPayment,
      processRefund,
      generateInvoice,
      cancelInvoice,
      createDispatchShipment,
      updateShipmentStatus,
      createReturnRequest,
      updateReturnStatus,
      completeReturnInspection,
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
