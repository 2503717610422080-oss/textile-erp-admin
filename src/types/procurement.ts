export interface Supplier {
  id: string;
  supplierName: string;
  companyName: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  state: string;
  suppliedProductIds: string[];
  status: 'Active' | 'Inactive';
  createdAt: string;
}

export type PurchaseOrderStatus =
  | 'Draft'
  | 'Ordered'
  | 'Partially Received'
  | 'Received'
  | 'Cancelled';

export interface PurchaseOrderItem {
  id: string;
  productId: string;
  variantId: string;
  productName: string;
  sku: string;
  orderedQty: number;
  receivedQty: number;
  unitPrice: number;
  lineTotal: number;
}

export interface PurchaseOrder {
  id: string;
  supplierId: string;
  warehouseId: string;
  orderDate: string;
  expectedDelivery: string;
  items: PurchaseOrderItem[];
  totalAmount: number;
  status: PurchaseOrderStatus;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseReceiptItem {
  purchaseOrderItemId: string;
  productId: string;
  variantId: string;
  sku: string;
  receivedQty: number;
}

export interface PurchaseReceipt {
  id: string;
  receiptKey: string;
  purchaseOrderId: string;
  supplierId: string;
  warehouseId: string;
  supplierInvoiceNumber: string;
  receivedDate: string;
  receivedBy: string;
  items: PurchaseReceiptItem[];
  notes?: string;
  createdAt: string;
}
