import type {
  Product,
  StockMovement,
  Warehouse,
  WarehouseStock,
} from '@/types';

export function getAvailableStock(
  stock: Pick<WarehouseStock, 'totalStock' | 'reservedStock' | 'damagedStock'>
): number {
  return Math.max(0, stock.totalStock - stock.reservedStock - stock.damagedStock);
}

/**
 * Resolves stock for a (warehouseId, variantId) pair. Missing rows safely resolve to zero.
 */
export function resolveWarehouseStock(
  warehouseStocks: WarehouseStock[],
  warehouseId: string,
  variantId: string,
  fallbackMeta?: { productId: string; sku: string; defaultThreshold?: number }
): WarehouseStock {
  const existing = warehouseStocks.find(
    (s) => s.warehouseId === warehouseId && s.variantId === variantId
  );
  if (existing) return existing;

  return {
    id: `VIRTUAL-${warehouseId}-${variantId}`,
    warehouseId,
    productId: fallbackMeta?.productId ?? '',
    variantId,
    sku: fallbackMeta?.sku ?? '',
    totalStock: 0,
    reservedStock: 0,
    damagedStock: 0,
    minThreshold: fallbackMeta?.defaultThreshold ?? 10,
    updatedAt: new Date(0).toISOString(),
  };
}

export function getVariantTotalAvailable(
  warehouseStocks: WarehouseStock[],
  variantId: string
): number {
  return warehouseStocks
    .filter((s) => s.variantId === variantId)
    .reduce((sum, s) => sum + getAvailableStock(s), 0);
}

export function getProductTotalAvailable(
  warehouseStocks: WarehouseStock[],
  product: Product
): number {
  const variantIds = new Set(product.variants.map((v) => v.id));
  return warehouseStocks
    .filter((s) => variantIds.has(s.variantId))
    .reduce((sum, s) => sum + getAvailableStock(s), 0);
}

export function getProductTotalPhysical(
  warehouseStocks: WarehouseStock[],
  product: Product
): number {
  const variantIds = new Set(product.variants.map((v) => v.id));
  return warehouseStocks
    .filter((s) => variantIds.has(s.variantId))
    .reduce((sum, s) => sum + s.totalStock, 0);
}

export function getWarehouseStockMap(
  warehouseStocks: WarehouseStock[],
  warehouses: Warehouse[]
): Record<string, { total: number; available: number; reserved: number; damaged: number }> {
  const map: Record<
    string,
    { total: number; available: number; reserved: number; damaged: number }
  > = {};
  for (const wh of warehouses) {
    map[wh.id] = { total: 0, available: 0, reserved: 0, damaged: 0 };
  }
  for (const stock of warehouseStocks) {
    if (!map[stock.warehouseId]) {
      map[stock.warehouseId] = { total: 0, available: 0, reserved: 0, damaged: 0 };
    }
    map[stock.warehouseId].total += stock.totalStock;
    map[stock.warehouseId].available += getAvailableStock(stock);
    map[stock.warehouseId].reserved += stock.reservedStock;
    map[stock.warehouseId].damaged += stock.damagedStock;
  }
  return map;
}

export function hasActiveReservationForRef(
  stockMovements: StockMovement[],
  referenceId: string,
  warehouseId: string,
  variantId: string
): boolean {
  const trimmed = referenceId.trim();
  if (!trimmed) return false;
  let reservedSum = 0;
  let releasedSum = 0;
  for (const m of stockMovements) {
    if (
      m.referenceId === trimmed &&
      m.warehouseId === warehouseId &&
      m.variantId === variantId
    ) {
      if (m.type === 'reservation') reservedSum += m.quantity;
      if (m.type === 'release') releasedSum += m.quantity;
    }
  }
  return reservedSum > releasedSum;
}
