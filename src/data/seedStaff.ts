import type {
  AuditLog,
  Coupon,
  ErpModuleKey,
  ErpSettings,
  Notification,
  PermissionAction,
  RolePermissions,
  StaffMember,
} from '@/types';

const MODULES: ErpModuleKey[] = [
  'dashboard',
  'products',
  'categories',
  'orders',
  'inventory',
  'customers',
  'payments',
  'invoices',
  'shipping',
  'returns',
  'offers',
  'suppliers',
  'purchases',
  'reports',
  'staff',
  'auditLogs',
  'notifications',
  'settings',
];

function buildPermissionMap(
  overrides: Partial<Record<PermissionAction, boolean>>
): Record<ErpModuleKey, Record<PermissionAction, boolean>> {
  const result = {} as Record<ErpModuleKey, Record<PermissionAction, boolean>>;
  for (const mod of MODULES) {
    result[mod] = {
      view: overrides.view ?? true,
      create: overrides.create ?? false,
      edit: overrides.edit ?? false,
      delete: overrides.delete ?? false,
      approve: overrides.approve ?? false,
      export: overrides.export ?? false,
    };
  }
  return result;
}

export const seedRoles: RolePermissions[] = [
  {
    role: 'Super Admin',
    description: 'Full access across all 18 ERP modules (Demo Role)',
    permissions: buildPermissionMap({
      view: true,
      create: true,
      edit: true,
      delete: true,
      approve: true,
      export: true,
    }),
  },
  {
    role: 'Manager',
    description: 'Operational approval, inventory, orders, and reporting access (Demo Role)',
    permissions: buildPermissionMap({
      view: true,
      create: true,
      edit: true,
      delete: false,
      approve: true,
      export: true,
    }),
  },
  {
    role: 'Staff',
    description: 'Day-to-day catalog, warehouse stock, and order execution access (Demo Role)',
    permissions: buildPermissionMap({
      view: true,
      create: true,
      edit: false,
      delete: false,
      approve: false,
      export: false,
    }),
  },
];

export const seedStaff: StaffMember[] = [
  {
    id: 'STF-01',
    name: 'Aarav Menon',
    email: 'admin@textile-erp-demo.in',
    phone: '+91 98450 00001',
    role: 'Super Admin',
    department: 'Operations & Administration',
    status: 'Active',
    joinedDate: '2026-01-01',
    lastActiveAt: '2026-12-01T09:30:00.000Z',
    isDemo: true,
  },
  {
    id: 'STF-02',
    name: 'Divya Krishnan',
    email: 'divya.k@textile-erp-demo.in',
    phone: '+91 98450 00002',
    role: 'Manager',
    department: 'Warehouse & Fulfilment',
    status: 'Active',
    joinedDate: '2026-02-10',
    lastActiveAt: '2026-11-30T18:10:00.000Z',
    isDemo: true,
  },
  {
    id: 'STF-03',
    name: 'Karthik Rao',
    email: 'karthik.r@textile-erp-demo.in',
    phone: '+91 98450 00003',
    role: 'Staff',
    department: 'Inventory Control',
    status: 'Active',
    joinedDate: '2026-03-15',
    lastActiveAt: '2026-11-29T16:45:00.000Z',
    isDemo: true,
  },
];

export const seedCoupons: Coupon[] = [
  {
    id: 'CPN-01',
    code: 'FESTIVE200',
    description: 'Flat ₹200 off on kids festive orders above ₹1,500',
    discountType: 'Fixed',
    discountValue: 200,
    minPurchase: 1500,
    startDate: '2026-10-15',
    expiryDate: '2026-12-31',
    usageLimit: 500,
    usedCount: 64,
    status: 'Active',
  },
  {
    id: 'CPN-02',
    code: 'KIDS15',
    description: '15% off up to ₹450 on Cotton & Mulmul wear',
    discountType: 'Percentage',
    discountValue: 15,
    minPurchase: 999,
    maxDiscount: 450,
    startDate: '2026-11-01',
    expiryDate: '2026-12-31',
    usageLimit: 300,
    usedCount: 28,
    status: 'Active',
  },
];

export const seedAuditLogs: AuditLog[] = [
  {
    id: 'LOG-101',
    adminName: 'admin',
    action: 'Partial Dispatch',
    module: 'shipping',
    recordId: 'SHP-2026-02',
    date: '2026-11-25',
    time: '15:45',
    timestamp: '2026-11-25T15:45:00.000Z',
    description: 'Dispatched 6 of 10 reserved units for ORD-2026-1002; 4 units remain reserved.',
  },
  {
    id: 'LOG-102',
    adminName: 'admin',
    action: 'Return Inspection Completed',
    module: 'returns',
    recordId: 'RET-2026-02',
    date: '2026-11-27',
    time: '15:50',
    timestamp: '2026-11-27T15:50:00.000Z',
    description: 'Classified 3 units: 1 Sellable, 1 Damaged, 1 Rejected (Quarantined).',
  },
  {
    id: 'LOG-103',
    adminName: 'admin',
    action: 'Purchase Receipt Posted',
    module: 'purchases',
    recordId: 'RCPT-2026-01',
    date: '2026-11-15',
    time: '10:00',
    timestamp: '2026-11-15T10:00:00.000Z',
    description: 'Received 50 units of KL-BKP-IND-S into Bengaluru Central Hub.',
  },
];

export const seedNotifications: Notification[] = [
  {
    id: 'NTF-01',
    category: 'Low stock',
    title: 'Low Stock Alert: LC-CHN-KHK-L',
    message: 'Soft Twill Elastic Chino Trousers (L) is out of stock (0 available) at BLR-01.',
    relatedRecordId: 'STK-009',
    relatedModule: 'inventory',
    isRead: false,
    createdAt: '2026-11-29T08:05:00.000Z',
  },
  {
    id: 'NTF-02',
    category: 'New order',
    title: 'New Online Order ORD-2026-1004',
    message: 'Order ORD-2026-1004 placed by Ankit Sharma awaiting payment and reservation.',
    relatedRecordId: 'ORD-2026-1004',
    relatedModule: 'orders',
    isRead: false,
    createdAt: '2026-11-29T14:15:00.000Z',
  },
  {
    id: 'NTF-03',
    category: 'Return request',
    title: 'Return Awaiting Inspection: RET-2026-01',
    message: '1 unit of TW-GFR-ROS-S received at Bengaluru Hub and queued for inspection.',
    relatedRecordId: 'RET-2026-01',
    relatedModule: 'returns',
    isRead: false,
    createdAt: '2026-11-28T16:00:00.000Z',
  },
  {
    id: 'NTF-04',
    category: 'Payment',
    title: 'Payment Attempt Failed: ORD-2026-1004',
    message: 'Demo Net Banking attempt PAY-5003 failed (₹2,847). Order remains unpaid.',
    relatedRecordId: 'PAY-5003',
    relatedModule: 'payments',
    isRead: true,
    createdAt: '2026-11-29T14:18:00.000Z',
  },
  {
    id: 'NTF-05',
    category: 'Purchase arrival',
    title: 'Purchase Receipt Posted: PO-2026-201',
    message: '50 units received into Bengaluru Central Hub via receipt RCPT-2026-01.',
    relatedRecordId: 'PO-2026-201',
    relatedModule: 'purchases',
    isRead: true,
    createdAt: '2026-11-15T10:05:00.000Z',
  },
];

export const seedSettings: ErpSettings = {
  company: {
    name: 'KiddoLoom Textile Retail Pvt. Ltd.',
    logoUrl: '',
    address: 'Plot 42, Peenya Industrial Area Phase II, Bengaluru, Karnataka 560058',
    phone: '+91 80 4123 7890',
    email: 'ops@textile-erp-demo.in',
    website: 'https://textile-erp-demo.example.in',
  },
  invoice: {
    prefix: 'TERP-2026-',
    nextSequence: 4,
    format: '{PREFIX}{SEQ}',
    footerNote: 'Thank you for your business. Computer-generated commercial invoice (Demo ERP).',
  },
  inventory: {
    defaultLowStockThreshold: 10,
    defaultWarehouseId: 'WH-BLR-01',
    requireManualReservation: true,
  },
  profile: {
    adminName: 'Aarav Menon',
    username: 'admin',
    email: 'admin@textile-erp-demo.in',
    roleLabel: 'Super Admin (Demo)',
  },
};
