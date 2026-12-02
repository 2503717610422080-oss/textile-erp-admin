export interface Warehouse {
  id: string;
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
  createdAt: string;
}

export interface WarehouseStock {
  id: string;
  warehouseId: string;
  productId: string;
  variantId: string;
  sku: string;
  totalStock: number;
  reservedStock: number;
  damagedStock: number;
  minThreshold: number;
  updatedAt: string;
}

export type StockMovementType =
  | 'stock-in'
  | 'stock-out'
  | 'adjustment'
  | 'transfer-out'
  | 'transfer-in'
  | 'reservation'
  | 'release'
  | 'dispatch'
  | 'damaged'
  | 'purchase-receipt'
  | 'return-sellable'
  | 'return-damaged'
  | 'return-rejected';

export interface StockMovement {
  id: string;
  type: StockMovementType;
  warehouseId: string;
  targetWarehouseId?: string;
  productId: string;
  variantId: string;
  sku: string;
  quantity: number;
  beforeTotal: number;
  afterTotal: number;
  beforeReserved: number;
  afterReserved: number;
  beforeDamaged: number;
  afterDamaged: number;
  referenceId?: string;
  notes: string;
  performedBy: string;
  timestamp: string;
}

export interface RejectedStockRecord {
  id: string;
  returnId: string;
  orderId: string;
  warehouseId: string;
  productId: string;
  variantId: string;
  sku: string;
  quantity: number;
  reason: string;
  disposition: 'Quarantined' | 'Scrapped' | 'Returned to Vendor';
  inspectionNotes: string;
  inspectedBy: string;
  inspectedAt: string;
}
