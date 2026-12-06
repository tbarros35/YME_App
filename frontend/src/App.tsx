import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { ProtectedRoute } from './components/ProtectedRoute';
import { Layout } from './components/Layout';
import { Login } from './pages/Login';

// Cada página é descarregada só quando é aberta (o Backoffice e os gráficos deixam de
// pesar no carregamento inicial de todos os membros).
const Dashboard = lazy(() => import('./pages/Dashboard').then((m) => ({ default: m.Dashboard })));
const SadAnalytics = lazy(() => import('./pages/SadAnalytics').then((m) => ({ default: m.SadAnalytics })));
const Wallet = lazy(() => import('./pages/Wallet').then((m) => ({ default: m.Wallet })));
const Calendar = lazy(() => import('./pages/Calendar').then((m) => ({ default: m.Calendar })));
const Backoffice = lazy(() => import('./pages/Backoffice').then((m) => ({ default: m.Backoffice })));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const SetPassword = lazy(() => import('./pages/SetPassword'));
const Privacy = lazy(() => import('./pages/Privacy'));

const PageFallback = () => (
  <div className="flex min-h-[50vh] w-full items-center justify-center" role="status" aria-label="A carregar">
    <div className="h-8 w-8 animate-spin rounded-full border-4 border-[#ff63f6] border-t-transparent" />
  </div>
);

export const App: React.FC = () => {
  return (
    <Suspense fallback={<PageFallback />}>
      <Routes>
        {/* Públicas */}
        <Route path="/login" element={<Login />} />
        <Route path="/recuperar-password" element={<ForgotPassword />} />
        <Route path="/definir-password" element={<SetPassword />} />
        <Route path="/privacidade" element={<Privacy />} />

        {/* Protegidas */}
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <Layout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Dashboard />} />
          <Route path="sad" element={<SadAnalytics />} />
          <Route path="wallet" element={<Wallet />} />
          <Route path="calendar" element={<Calendar />} />
          <Route
            path="backoffice"
            element={
              <ProtectedRoute requireBackoffice>
                <Backoffice />
              </ProtectedRoute>
            }
          />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
};

export default App;
