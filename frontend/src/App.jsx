import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';

import { AuthProvider, useAuth } from './context/AuthContext';
import { SocketProvider } from './context/SocketContext';
import MainLayout from './layouts/MainLayout';
import LoadingSpinner from './components/common/LoadingSpinner';

// Pages
import Login from './pages/auth/Login';
import Dashboard from './pages/shared/Dashboard';
import InventoryPage from './pages/shared/InventoryPage';
import SalesPage from './pages/shared/SalesPage';
import BatchRegisterPage from './pages/shared/BatchRegisterPage';
import PredictionsPage from './pages/shared/PredictionsPage';
import TransfersPage from './pages/shared/TransfersPage';
import AlertsPage from './pages/shared/AlertsPage';
import ChatbotPage from './pages/shared/ChatbotPage';
import ReportsPage from './pages/shared/ReportsPage';
import UsersPage from './pages/shared/UsersPage';
import PharmaciesPage from './pages/admin/PharmaciesPage';
import MedicinesPage from './pages/admin/MedicinesPage';

// Guard — redirect to login if not authenticated
const PrivateRoute = ({ children, roles }) => {
  const { user, loading } = useAuth();
  if (loading) return <LoadingSpinner text="Authenticating..." />;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/dashboard" replace />;
  return children;
};

const AppRoutes = () => {
  const { user } = useAuth();

  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/dashboard" /> : <Login />} />

      <Route path="/" element={<PrivateRoute><SocketProvider><MainLayout><Dashboard /></MainLayout></SocketProvider></PrivateRoute>} />

      {/* All protected routes share the layout */}
      {[
        { path: '/dashboard', element: <Dashboard /> },
        { path: '/inventory', element: <InventoryPage /> },
        { path: '/sales', element: <SalesPage /> },
        { path: '/sales/record', element: <SalesPage /> },
        { path: '/batches/register', element: <BatchRegisterPage /> },
        { path: '/predictions', element: <PredictionsPage /> },
        { path: '/transfers', element: <TransfersPage /> },
        { path: '/alerts', element: <AlertsPage /> },
        { path: '/chatbot', element: <ChatbotPage /> },
        { path: '/reports', element: <ReportsPage />, roles: ['ADMIN', 'PHARMACY_MANAGER'] },
        { path: '/users', element: <UsersPage />, roles: ['ADMIN', 'PHARMACY_MANAGER'] },
        { path: '/pharmacies', element: <PharmaciesPage />, roles: ['ADMIN'] },
        { path: '/medicines', element: <MedicinesPage />, roles: ['ADMIN'] },
      ].map(({ path, element, roles }) => (
        <Route
          key={path}
          path={path}
          element={
            <PrivateRoute roles={roles}>
              <SocketProvider>
                <MainLayout>{element}</MainLayout>
              </SocketProvider>
            </PrivateRoute>
          }
        />
      ))}

      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
};

const App = () => (
  <BrowserRouter>
    <AuthProvider>
      <Toaster position="top-right" toastOptions={{ duration: 4000 }} />
      <AppRoutes />
    </AuthProvider>
  </BrowserRouter>
);

export default App;
