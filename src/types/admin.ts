import type { RoleName } from './auth';

export type PermissionAction = 'view' | 'create' | 'edit' | 'delete' | 'approve' | 'export';

export type ErpModuleKey =
  | 'dashboard'
  | 'products'
  | 'categories'
  | 'orders'
  | 'inventory'
  | 'customers'
  | 'payments'
  | 'invoices'
  | 'shipping'
  | 'returns'
  | 'offers'
  | 'suppliers'
  | 'purchases'
  | 'reports'
  | 'staff'
  | 'auditLogs'
  | 'notifications'
  | 'settings';

export interface RolePermissions {
  role: RoleName;
  description: string;
  permissions: Record<ErpModuleKey, Record<PermissionAction, boolean>>;
}

export interface StaffMember {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: RoleName;
  department: string;
  status: 'Active' | 'Inactive';
  joinedDate: string;
  lastActiveAt?: string;
  isDemo: true;
}

export interface AuditLog {
  id: string;
  adminName: string;
  action: string;
  module: ErpModuleKey | 'auth';
  recordId: string;
  date: string;
  time: string;
  timestamp: string;
  description: string;
}

export type NotificationCategory =
  | 'New order'
  | 'Low stock'
  | 'Payment'
  | 'Refund'
  | 'Shipping'
  | 'Customer registration'
  | 'Purchase arrival'
  | 'Return request';

export interface Notification {
  id: string;
  category: NotificationCategory;
  title: string;
  message: string;
  relatedRecordId?: string;
  relatedModule?: ErpModuleKey;
  isRead: boolean;
  createdAt: string;
}

export interface ErpSettings {
  company: {
    name: string;
    logoUrl: string;
    address: string;
    phone: string;
    email: string;
    website: string;
  };
  invoice: {
    prefix: string;
    nextSequence: number;
    format: string;
    footerNote: string;
  };
  inventory: {
    defaultLowStockThreshold: number;
    defaultWarehouseId: string;
    requireManualReservation: boolean;
  };
  profile: {
    adminName: string;
    username: string;
    email: string;
    roleLabel: string;
  };
}
