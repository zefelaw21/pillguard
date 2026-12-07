import React from 'react';
import { useAuth } from '../../context/AuthContext';
import AdminDashboard from '../admin/AdminDashboard';
import ManagerDashboard from '../manager/ManagerDashboard';
import SellerDashboard from '../seller/SellerDashboard';

const Dashboard = () => {
  const { user } = useAuth();
  if (user?.role === 'ADMIN') return <AdminDashboard />;
  if (user?.role === 'PHARMACY_MANAGER') return <ManagerDashboard />;
  return <SellerDashboard />;
};

export default Dashboard;
