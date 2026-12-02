import type {
  AuditLog,
  ErpSettings,
  Notification,
  RolePermissions,
  StaffMember,
} from './admin';
import type { Coupon, Invoice, PaymentTransaction } from './finance';
import type {
  RejectedStockRecord,
  StockMovement,
  Warehouse,
  WarehouseStock,
} from './inventory';
import type { Customer, Order, ReturnRequest, Shipment } from './order';
import type { PurchaseOrder, PurchaseReceipt, Supplier } from './procurement';
import type { Category, Product } from './product';

export interface ErpState {
  schemaVersion: number;
  categories: Category[];
  products: Product[];
  warehouses: Warehouse[];
  warehouseStocks: WarehouseStock[];
  stockMovements: StockMovement[];
  rejectedStocks: RejectedStockRecord[];
  customers: Customer[];
  orders: Order[];
  payments: PaymentTransaction[];
  invoices: Invoice[];
  shipments: Shipment[];
  returns: ReturnRequest[];
  coupons: Coupon[];
  suppliers: Supplier[];
  purchaseOrders: PurchaseOrder[];
  purchaseReceipts: PurchaseReceipt[];
  staff: StaffMember[];
  roles: RolePermissions[];
  auditLogs: AuditLog[];
  notifications: Notification[];
  settings: ErpSettings;
}
