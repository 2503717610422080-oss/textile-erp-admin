import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { createInitialErpState, ERP_SCHEMA_VERSION } from '@/data';
import type { AuditLog, ErpModuleKey, ErpState } from '@/types';
import { generateId } from '@/utils/formatters';

export const ERP_STORAGE_KEY = 'textile_erp_admin_v1';

export type StorageInitStatus = 'seed' | 'restored' | 'recovered';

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

export function ErpProvider({ children }: { children: ReactNode }) {
  const [initial] = useState(() => loadInitialState());
  const [state, setState] = useState<ErpState>(initial.state);

  useEffect(() => {
    try {
      window.localStorage.setItem(ERP_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors
    }
  }, [state]);

  const resetDemoData = useCallback(() => {
    const fresh = createInitialErpState();
    setState(fresh);
  }, []);

  const restoreSampleData = useCallback(() => {
    const fresh = createInitialErpState();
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
      const now = new Date();
      const log: AuditLog = {
        id: generateId('LOG'),
        adminName: entry.adminName,
        action: entry.action,
        module: entry.module,
        recordId: entry.recordId,
        date: now.toISOString().slice(0, 10),
        time: now.toTimeString().slice(0, 5),
        timestamp: now.toISOString(),
        description: entry.description,
      };
      setState((prev) => ({
        ...prev,
        auditLogs: [log, ...prev.auditLogs],
      }));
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
    }),
    [
      resetDemoData,
      restoreSampleData,
      clearActivityHistory,
      markNotificationRead,
      markAllNotificationsRead,
      appendAuditLog,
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
