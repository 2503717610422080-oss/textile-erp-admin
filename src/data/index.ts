import type { ErpState } from '@/types';
import { seedCategories } from './seedCategories';
import { seedCustomers } from './seedCustomers';
import {
  seedInvoices,
  seedOrders,
  seedPayments,
  seedReturns,
  seedShipments,
} from './seedOrders';
import { seedProducts } from './seedProducts';
import {
  seedAuditLogs,
  seedCoupons,
  seedNotifications,
  seedRoles,
  seedSettings,
  seedStaff,
} from './seedStaff';
import {
  seedPurchaseOrders,
  seedPurchaseReceipts,
  seedSuppliers,
} from './seedSuppliers';
import {
  seedRejectedStocks,
  seedStockMovements,
  seedWarehouseStocks,
  seedWarehouses,
} from './seedWarehouses';

export const ERP_SCHEMA_VERSION = 1;

export function createInitialErpState(): ErpState {
  return structuredClone({
    schemaVersion: ERP_SCHEMA_VERSION,
    categories: seedCategories,
    products: seedProducts,
    warehouses: seedWarehouses,
    warehouseStocks: seedWarehouseStocks,
    stockMovements: seedStockMovements,
    rejectedStocks: seedRejectedStocks,
    customers: seedCustomers,
    orders: seedOrders,
    payments: seedPayments,
    invoices: seedInvoices,
    shipments: seedShipments,
    returns: seedReturns,
    coupons: seedCoupons,
    suppliers: seedSuppliers,
    purchaseOrders: seedPurchaseOrders,
    purchaseReceipts: seedPurchaseReceipts,
    staff: seedStaff,
    roles: seedRoles,
    auditLogs: seedAuditLogs,
    notifications: seedNotifications,
    settings: seedSettings,
  });
}
