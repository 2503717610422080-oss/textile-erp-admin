import type { WarehouseStock } from '@/types';

export function getAvailableStock(
  stock: Pick<WarehouseStock, 'totalStock' | 'reservedStock' | 'damagedStock'>
): number {
  return Math.max(0, stock.totalStock - stock.reservedStock - stock.damagedStock);
}
