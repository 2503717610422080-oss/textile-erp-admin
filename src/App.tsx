import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ToastViewport } from '@/components/common';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { SIDEBAR_NAV_ITEMS } from '@/components/layout/navConfig';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { ErpProvider } from '@/context/ErpContext';
import { ToastProvider } from '@/context/ToastContext';
import { CategoriesPage } from '@/pages/CategoriesPage';
import { CustomersPage } from '@/pages/CustomersPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { InventoryPage } from '@/pages/InventoryPage';
import { InvoicesPage } from '@/pages/InvoicesPage';
import { LoginPage } from '@/pages/LoginPage';
import { ModulePlaceholderPage } from '@/pages/ModulePlaceholderPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { OrdersPage } from '@/pages/OrdersPage';
import { PaymentsPage } from '@/pages/PaymentsPage';
import { Phase1SmokePage } from '@/pages/Phase1SmokePage';
import { ProductsPage } from '@/pages/ProductsPage';
import { ReturnsPage } from '@/pages/ReturnsPage';
import { ShippingPage } from '@/pages/ShippingPage';
import type { ErpModuleKey } from '@/types';

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  return <>{children}</>;
}

function PublicOnlyRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
}

function renderModuleElement(key: ErpModuleKey): ReactNode {
  switch (key) {
    case 'dashboard':
      return <DashboardPage />;
    case 'products':
      return <ProductsPage />;
    case 'categories':
      return <CategoriesPage />;
    case 'orders':
      return <OrdersPage />;
    case 'inventory':
      return <InventoryPage />;
    case 'customers':
      return <CustomersPage />;
    case 'payments':
      return <PaymentsPage />;
    case 'invoices':
      return <InvoicesPage />;
    case 'shipping':
      return <ShippingPage />;
    case 'returns':
      return <ReturnsPage />;
    default:
      return <ModulePlaceholderPage moduleKey={key} />;
  }
}

export function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <ErpProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route
                path="/login"
                element={
                  <PublicOnlyRoute>
                    <LoginPage />
                  </PublicOnlyRoute>
                }
              />
              {/* Preserved Phase 1 verification route */}
              <Route path="/phase1-smoke" element={<Phase1SmokePage />} />

              {/* Protected ERP Admin Shell with exact 18 module routes */}
              <Route
                element={
                  <ProtectedRoute>
                    <AdminLayout />
                  </ProtectedRoute>
                }
              >
                {SIDEBAR_NAV_ITEMS.map((item) => (
                  <Route
                    key={item.key}
                    path={item.path}
                    element={renderModuleElement(item.key)}
                  />
                ))}
              </Route>

              <Route path="*" element={<NotFoundPage />} />
            </Routes>
            <ToastViewport />
          </BrowserRouter>
        </ErpProvider>
      </AuthProvider>
    </ToastProvider>
  );
}

export default App;
