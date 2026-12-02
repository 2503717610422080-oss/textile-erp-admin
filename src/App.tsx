import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Phase1SmokePage } from '@/pages/Phase1SmokePage';

const ERP_ROUTES = [
  '/login',
  '/dashboard',
  '/products',
  '/categories',
  '/orders',
  '/inventory',
  '/customers',
  '/payments',
  '/invoices',
  '/shipping',
  '/returns',
  '/offers',
  '/suppliers',
  '/purchases',
  '/reports',
  '/staff',
  '/audit-logs',
  '/notifications',
  '/settings',
];

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        {ERP_ROUTES.map((routePath) => (
          <Route key={routePath} path={routePath} element={<Phase1SmokePage />} />
        ))}
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;

