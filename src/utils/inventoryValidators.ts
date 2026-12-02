import type {
  ErpState,
  Product,
  ProductVariant,
  StockMovement,
  WarehouseStock,
} from '@/types';
import { generateId } from './formatters';
import {
  getAvailableStock,
  hasActiveReservationForRef,
  resolveWarehouseStock,
} from './inventoryHelpers';

export type BatchStockOperationKind =
  | 'stock-in'
  | 'stock-out'
  | 'adjustment'
  | 'reservation'
  | 'release'
  | 'transfer'
  | 'damaged';

export interface StockOperationLineInput {
  variantId: string;
  quantity: number; // For adjustment, can be positive or negative integer; for all others, strictly > 0
}

export interface BatchStockOperationInput {
  kind: BatchStockOperationKind;
  warehouseId: string;
  targetWarehouseId?: string;
  referenceId?: string;
  notes: string;
  performedBy: string;
  lines: StockOperationLineInput[];
}

export interface BatchStockValidationResult {
  ok: boolean;
  error?: string;
  nextWarehouseStocks?: WarehouseStock[];
  createdMovements?: StockMovement[];
}

function findVariantMeta(
  products: Product[],
  variantId: string
): { product: Product; variant: ProductVariant } | null {
  for (const product of products) {
    const variant = product.variants.find((v) => v.id === variantId);
    if (variant) return { product, variant };
  }
  return null;
}

/**
 * Atomically validates ALL lines in a stock operation before computing the next WarehouseStock
 * array and StockMovement records. If ANY line fails validation, zero inventory changes are returned.
 */
export function validateAndApplyBatchStockOperation(
  state: Pick<
    ErpState,
    'products' | 'warehouses' | 'warehouseStocks' | 'stockMovements' | 'settings'
  >,
  input: BatchStockOperationInput
): BatchStockValidationResult {
  const sourceWh = state.warehouses.find((w) => w.id === input.warehouseId);
  if (!sourceWh) {
    return { ok: false, error: 'Selected source warehouse does not exist.' };
  }
  if (sourceWh.status !== 'Active') {
    return { ok: false, error: `Warehouse "${sourceWh.name}" is Inactive.` };
  }

  if (input.kind === 'transfer') {
    if (!input.targetWarehouseId) {
      return { ok: false, error: 'Destination warehouse is required for transfers.' };
    }
    if (input.targetWarehouseId === input.warehouseId) {
      return { ok: false, error: 'Source and destination warehouses must be different.' };
    }
    const destWh = state.warehouses.find((w) => w.id === input.targetWarehouseId);
    if (!destWh) {
      return { ok: false, error: 'Selected destination warehouse does not exist.' };
    }
    if (destWh.status !== 'Active') {
      return { ok: false, error: `Destination warehouse "${destWh.name}" is Inactive.` };
    }
  }

  if (!input.lines || input.lines.length === 0) {
    return { ok: false, error: 'At least one variant line item is required.' };
  }

  // Prevent duplicate variant lines inside the same batch for clarity and cumulative safety
  const seenVariants = new Set<string>();
  for (const line of input.lines) {
    if (!line.variantId) {
      return { ok: false, error: 'Every line item must reference a product variant.' };
    }
    if (seenVariants.has(line.variantId)) {
      return {
        ok: false,
        error: 'Duplicate variant found in operation lines. Combine quantities into one line.',
      };
    }
    seenVariants.add(line.variantId);
  }

  const now = new Date().toISOString();
  const workingStocks: WarehouseStock[] = state.warehouseStocks.map((s) => ({ ...s }));
  const createdMovements: StockMovement[] = [];
  const defaultThreshold = state.settings.inventory.defaultLowStockThreshold;
  const refId = input.referenceId?.trim() || undefined;
  const transferRef = input.kind === 'transfer' ? refId ?? generateId('TRF') : refId;

  const ensureWorkingRow = (
    warehouseId: string,
    productId: string,
    variantId: string,
    sku: string
  ): WarehouseStock => {
    const idx = workingStocks.findIndex(
      (s) => s.warehouseId === warehouseId && s.variantId === variantId
    );
    if (idx >= 0) return workingStocks[idx];
    const virtual = resolveWarehouseStock([], warehouseId, variantId, {
      productId,
      sku,
      defaultThreshold,
    });
    const created: WarehouseStock = {
      ...virtual,
      id: generateId('STK'),
      updatedAt: now,
    };
    workingStocks.push(created);
    return created;
  };

  for (const line of input.lines) {
    const meta = findVariantMeta(state.products, line.variantId);
    if (!meta) {
      return { ok: false, error: `Variant "${line.variantId}" does not exist.` };
    }

    const qty = Math.trunc(line.quantity);
    if (!Number.isFinite(line.quantity) || line.quantity !== qty) {
      return { ok: false, error: `Quantity for ${meta.variant.sku} must be a whole number.` };
    }
    if (input.kind === 'adjustment') {
      if (qty === 0) {
        return { ok: false, error: `Adjustment delta for ${meta.variant.sku} cannot be zero.` };
      }
    } else if (qty <= 0) {
      return { ok: false, error: `Quantity for ${meta.variant.sku} must be greater than zero.` };
    }

    const src = ensureWorkingRow(
      input.warehouseId,
      meta.product.id,
      meta.variant.id,
      meta.variant.sku
    );
    const available = getAvailableStock(src);

    const beforeTotal = src.totalStock;
    const beforeReserved = src.reservedStock;
    const beforeDamaged = src.damagedStock;

    switch (input.kind) {
      case 'stock-in': {
        src.totalStock += qty;
        src.updatedAt = now;
        createdMovements.push({
          id: generateId('MOV'),
          type: 'stock-in',
          warehouseId: input.warehouseId,
          productId: meta.product.id,
          variantId: meta.variant.id,
          sku: meta.variant.sku,
          quantity: qty,
          beforeTotal,
          afterTotal: src.totalStock,
          beforeReserved,
          afterReserved: src.reservedStock,
          beforeDamaged,
          afterDamaged: src.damagedStock,
          referenceId: refId,
          notes: input.notes.trim() || `Manual stock-in (+${qty})`,
          performedBy: input.performedBy,
          timestamp: now,
        });
        break;
      }

      case 'stock-out': {
        if (qty > available) {
          return {
            ok: false,
            error: `Insufficient available stock for ${meta.variant.sku} at ${sourceWh.code}: available ${available}, requested ${qty}.`,
          };
        }
        src.totalStock -= qty;
        src.updatedAt = now;
        createdMovements.push({
          id: generateId('MOV'),
          type: 'stock-out',
          warehouseId: input.warehouseId,
          productId: meta.product.id,
          variantId: meta.variant.id,
          sku: meta.variant.sku,
          quantity: qty,
          beforeTotal,
          afterTotal: src.totalStock,
          beforeReserved,
          afterReserved: src.reservedStock,
          beforeDamaged,
          afterDamaged: src.damagedStock,
          referenceId: refId,
          notes: input.notes.trim() || `Manual stock-out (-${qty})`,
          performedBy: input.performedBy,
          timestamp: now,
        });
        break;
      }

      case 'adjustment': {
        const nextTotal = src.totalStock + qty;
        if (nextTotal < 0) {
          return {
            ok: false,
            error: `Adjustment for ${meta.variant.sku} would make total stock negative (${nextTotal}).`,
          };
        }
        const nextAvailable = nextTotal - src.reservedStock - src.damagedStock;
        if (nextAvailable < 0) {
          return {
            ok: false,
            error: `Cannot adjust ${meta.variant.sku} below reserved + damaged stock (${
              src.reservedStock + src.damagedStock
            }).`,
          };
        }
        src.totalStock = nextTotal;
        src.updatedAt = now;
        createdMovements.push({
          id: generateId('MOV'),
          type: 'adjustment',
          warehouseId: input.warehouseId,
          productId: meta.product.id,
          variantId: meta.variant.id,
          sku: meta.variant.sku,
          quantity: Math.abs(qty),
          beforeTotal,
          afterTotal: src.totalStock,
          beforeReserved,
          afterReserved: src.reservedStock,
          beforeDamaged,
          afterDamaged: src.damagedStock,
          referenceId: refId,
          notes: input.notes.trim() || `Stock adjustment (${qty > 0 ? `+${qty}` : qty})`,
          performedBy: input.performedBy,
          timestamp: now,
        });
        break;
      }

      case 'reservation': {
        if (
          refId &&
          hasActiveReservationForRef(
            state.stockMovements,
            refId,
            input.warehouseId,
            meta.variant.id
          )
        ) {
          return {
            ok: false,
            error: `Duplicate reservation blocked: reference "${refId}" already has an active reservation for ${meta.variant.sku}.`,
          };
        }
        if (qty > available) {
          return {
            ok: false,
            error: `Insufficient available stock to reserve ${meta.variant.sku} at ${sourceWh.code}: available ${available}, requested ${qty}.`,
          };
        }
        src.reservedStock += qty;
        src.updatedAt = now;
        createdMovements.push({
          id: generateId('MOV'),
          type: 'reservation',
          warehouseId: input.warehouseId,
          productId: meta.product.id,
          variantId: meta.variant.id,
          sku: meta.variant.sku,
          quantity: qty,
          beforeTotal,
          afterTotal: src.totalStock,
          beforeReserved,
          afterReserved: src.reservedStock,
          beforeDamaged,
          afterDamaged: src.damagedStock,
          referenceId: refId,
          notes: input.notes.trim() || `Stock reserved (${qty} units)`,
          performedBy: input.performedBy,
          timestamp: now,
        });
        break;
      }

      case 'release': {
        if (
          refId &&
          !hasActiveReservationForRef(
            state.stockMovements,
            refId,
            input.warehouseId,
            meta.variant.id
          )
        ) {
          return {
            ok: false,
            error: `Duplicate or invalid release blocked: no active reservation found for reference "${refId}" on ${meta.variant.sku}.`,
          };
        }
        if (qty > src.reservedStock) {
          return {
            ok: false,
            error: `Cannot release ${qty} units of ${meta.variant.sku}: only ${src.reservedStock} reserved at ${sourceWh.code}.`,
          };
        }
        src.reservedStock -= qty;
        src.updatedAt = now;
        createdMovements.push({
          id: generateId('MOV'),
          type: 'release',
          warehouseId: input.warehouseId,
          productId: meta.product.id,
          variantId: meta.variant.id,
          sku: meta.variant.sku,
          quantity: qty,
          beforeTotal,
          afterTotal: src.totalStock,
          beforeReserved,
          afterReserved: src.reservedStock,
          beforeDamaged,
          afterDamaged: src.damagedStock,
          referenceId: refId,
          notes: input.notes.trim() || `Reservation released (${qty} units)`,
          performedBy: input.performedBy,
          timestamp: now,
        });
        break;
      }

      case 'damaged': {
        if (qty > available) {
          return {
            ok: false,
            error: `Cannot mark ${qty} units of ${meta.variant.sku} damaged: only ${available} available at ${sourceWh.code}.`,
          };
        }
        // Physical stock already exists in totalStock; only damagedStock increases.
        src.damagedStock += qty;
        src.updatedAt = now;
        createdMovements.push({
          id: generateId('MOV'),
          type: 'damaged',
          warehouseId: input.warehouseId,
          productId: meta.product.id,
          variantId: meta.variant.id,
          sku: meta.variant.sku,
          quantity: qty,
          beforeTotal,
          afterTotal: src.totalStock,
          beforeReserved,
          afterReserved: src.reservedStock,
          beforeDamaged,
          afterDamaged: src.damagedStock,
          referenceId: refId,
          notes: input.notes.trim() || `Classified ${qty} units as damaged`,
          performedBy: input.performedBy,
          timestamp: now,
        });
        break;
      }

      case 'transfer': {
        if (qty > available) {
          return {
            ok: false,
            error: `Insufficient available stock for transfer of ${meta.variant.sku} from ${sourceWh.code}: available ${available}, requested ${qty}.`,
          };
        }
        const destId = input.targetWarehouseId!;
        const dest = ensureWorkingRow(
          destId,
          meta.product.id,
          meta.variant.id,
          meta.variant.sku
        );
        const destBeforeTotal = dest.totalStock;
        const destBeforeReserved = dest.reservedStock;
        const destBeforeDamaged = dest.damagedStock;

        src.totalStock -= qty;
        src.updatedAt = now;
        dest.totalStock += qty;
        dest.updatedAt = now;

        createdMovements.push({
          id: generateId('MOV'),
          type: 'transfer-out',
          warehouseId: input.warehouseId,
          targetWarehouseId: destId,
          productId: meta.product.id,
          variantId: meta.variant.id,
          sku: meta.variant.sku,
          quantity: qty,
          beforeTotal,
          afterTotal: src.totalStock,
          beforeReserved,
          afterReserved: src.reservedStock,
          beforeDamaged,
          afterDamaged: src.damagedStock,
          referenceId: transferRef,
          notes: input.notes.trim() || `Transferred ${qty} units to ${destId}`,
          performedBy: input.performedBy,
          timestamp: now,
        });

        createdMovements.push({
          id: generateId('MOV'),
          type: 'transfer-in',
          warehouseId: destId,
          targetWarehouseId: input.warehouseId,
          productId: meta.product.id,
          variantId: meta.variant.id,
          sku: meta.variant.sku,
          quantity: qty,
          beforeTotal: destBeforeTotal,
          afterTotal: dest.totalStock,
          beforeReserved: destBeforeReserved,
          afterReserved: dest.reservedStock,
          beforeDamaged: destBeforeDamaged,
          afterDamaged: dest.damagedStock,
          referenceId: transferRef,
          notes: input.notes.trim() || `Received ${qty} units from ${input.warehouseId}`,
          performedBy: input.performedBy,
          timestamp: now,
        });
        break;
      }
    }
  }

  return {
    ok: true,
    nextWarehouseStocks: workingStocks,
    createdMovements,
  };
}
