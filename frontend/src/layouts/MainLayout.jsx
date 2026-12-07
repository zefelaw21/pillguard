import React, { useState, useEffect } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import {
  FiHome, FiPackage, FiShoppingCart, FiTrendingUp, FiAlertTriangle,
  FiRepeat, FiUsers, FiLogOut, FiMenu, FiX,
  FiBell, FiMessageSquare, FiBarChart2, FiBox,
} from 'react-icons/fi';
import { useAuth } from '../context/AuthContext';
import FloatingChatbot from '../components/common/FloatingChatbot';
import useAlertCount from '../hooks/useAlertCount';
import toast from 'react-hot-toast';

const navByRole = {
  ADMIN: [
    { to: '/dashboard',        icon: FiHome,          label: 'Dashboard' },
    { to: '/pharmacies',       icon: FiBox,           label: 'Pharmacies' },
    { to: '/medicines',        icon: FiPackage,       label: 'Medicines' },
    { to: '/inventory',        icon: FiShoppingCart,  label: 'Warehouse Inventory' },
    { to: '/batches/register', icon: FiPackage,       label: 'Register Stock' },
    { to: '/sales',            icon: FiTrendingUp,    label: 'Sales' },
    { to: '/predictions',      icon: FiBarChart2,     label: 'AI Predictions' },
    { to: '/transfers',        icon: FiRepeat,        label: 'Transfers' },
    { to: '/alerts',           icon: FiAlertTriangle, label: 'Alerts', badge: true },
    { to: '/chatbot',          icon: FiMessageSquare, label: 'AI Chat', mobileHidden: true },
    { to: '/reports',          icon: FiBarChart2,     label: 'Reports' },
    { to: '/users',            icon: FiUsers,         label: 'Managers' },
  ],
  PHARMACY_MANAGER: [
    { to: '/dashboard',        icon: FiHome,          label: 'Dashboard' },
    { to: '/inventory',        icon: FiShoppingCart,  label: 'Inventory' },
    { to: '/batches/register', icon: FiPackage,       label: 'Register Stock' },
    { to: '/sales',            icon: FiTrendingUp,    label: 'Sales' },
    { to: '/predictions',      icon: FiBarChart2,     label: 'AI Insights' },
    { to: '/transfers',        icon: FiRepeat,        label: 'Transfers' },
    { to: '/alerts',           icon: FiAlertTriangle, label: 'Alerts', badge: true },
    { to: '/chatbot',          icon: FiMessageSquare, label: 'AI Chat', mobileHidden: true },
    { to: '/users',            icon: FiUsers,         label: 'Sellers' },
  ],
  SELLER: [
    { to: '/dashboard',    icon: FiHome,          label: 'Dashboard' },
    { to: '/inventory',    icon: FiShoppingCart,  label: 'Medicines' },
    { to: '/sales/record', icon: FiTrendingUp,    label: 'Record Sale' },
    { to: '/alerts',       icon: FiAlertTriangle, label: 'Alerts', badge: true },
    { to: '/chatbot',      icon: FiMessageSquare, label: 'AI Chat', mobileHidden: true },
  ],
};

const bottomTabsByRole = {
  ADMIN: [
    { to: '/dashboard',        icon: FiHome,          label: 'Home' },
    { to: '/inventory',        icon: FiShoppingCart,  label: 'Inventory' },
    { to: '/batches/register', icon: FiPackage,       label: 'Register' },
    { to: '/transfers',        icon: FiRepeat,        label: 'Transfers' },
    { to: '/alerts',           icon: FiAlertTriangle, label: 'Alerts', badge: true },
  ],
  PHARMACY_MANAGER: [
    { to: '/dashboard',   icon: FiHome,          label: 'Home' },
    { to: '/inventory',   icon: FiShoppingCart,  label: 'Inventory' },
    { to: '/sales',       icon: FiTrendingUp,    label: 'Sales' },
    { to: '/transfers',   icon: FiRepeat,        label: 'Transfers' },
    { to: '/alerts',      icon: FiAlertTriangle, label: 'Alerts', badge: true },
  ],
  SELLER: [
    { to: '/dashboard',    icon: FiHome,          label: 'Home' },
    { to: '/inventory',    icon: FiShoppingCart,  label: 'Medicines' },
    { to: '/sales/record', icon: FiTrendingUp,    label: 'Sell' },
    { to: '/alerts',       icon: FiAlertTriangle, label: 'Alerts', badge: true },
  ],
};

const pageTitles = {
  '/dashboard': 'Dashboard', '/pharmacies': 'Pharmacies', '/medicines': 'Medicines',
  '/inventory': 'Inventory', '/predictions': 'AI Predictions', '/transfers': 'Transfers',
  '/alerts': 'Alerts', '/chatbot': 'AI Chat', '/reports': 'Reports', '/users': 'Users',
  '/sales': 'Sales', '/sales/record': 'Record Sale', '/batches/register': 'Register Stock',
};

const MainLayout = ({ children }) => {
  const { user, logout } = useAuth();
  const { count: alertCount } = useAlertCount();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const navItems   = navByRole[user?.role] || [];
  const bottomTabs = bottomTabsByRole[user?.role] || [];
  const pageTitle  = pageTitles[location.pathname] || 'PillGuard';

  useEffect(() => { setSidebarOpen(false); }, [location.pathname]);
  useEffect(() => {
    const h = (e) => { if (e.key === 'Escape') setSidebarOpen(false); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const handleLogout = async () => {
    await logout();
    toast.success('Logged out');
    navigate('/login');
  };

  // ── Sidebar — same design for all roles ───────────────────
  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-slate-900" style={{ minWidth: 0 }}>

      {/* Logo */}
      <div className="px-6 py-5 border-b border-slate-700 flex items-center justify-between flex-shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-blue-600 flex items-center justify-center flex-shrink-0">
            <FiPackage className="text-white w-4 h-4" />
          </div>
          <div>
            <p className="text-white font-bold text-sm leading-tight">PillGuard</p>
            <p className="text-slate-400 text-xs capitalize">{user?.role?.replace(/_/g, ' ').toLowerCase()}</p>
          </div>
        </div>
        <button className="lg:hidden p-1 text-slate-400 hover:text-white" onClick={() => setSidebarOpen(false)}>
          <FiX className="w-5 h-5" />
        </button>
      </div>

      {/* Nav links */}
      <nav className="flex-1 px-4 py-5 space-y-0.5 overflow-y-auto">
        {navItems.map(({ to, icon: Icon, label, badge, mobileHidden }) => (
          <NavLink key={to} to={to}
            className={({ isActive }) =>
              `flex items-center gap-3 px-4 py-3 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              } ${mobileHidden ? 'hidden lg:flex' : ''}`
            }
          >
            <Icon className="w-4 h-4 flex-shrink-0" />
            <span className="flex-1">{label}</span>
            {badge && alertCount > 0 && (
              <span className="bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 min-w-[18px] text-center">
                {alertCount > 99 ? '99+' : alertCount}
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      {/* User info */}
      <div className="px-4 py-4 border-t border-slate-700 flex-shrink-0">
        <div className="flex items-center gap-3 px-2 py-2 mb-1">
          <div className="w-8 h-8 bg-blue-600 flex items-center justify-center text-white text-sm font-bold flex-shrink-0">
            {user?.name?.[0]?.toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-white text-xs font-semibold truncate">{user?.name}</p>
            <p className="text-slate-400 text-xs truncate">{user?.pharmacy?.name || 'Main Distributor'}</p>
          </div>
        </div>
        <button onClick={handleLogout}
          className="flex items-center gap-3 px-4 py-2.5 text-sm text-slate-400 hover:text-red-400 hover:bg-slate-800 w-full transition-colors">
          <FiLogOut className="w-4 h-4" /> Logout
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen bg-gray-50 overflow-hidden">

      {/* Desktop sidebar */}
      <aside className="hidden lg:flex flex-col flex-shrink-0 h-screen" style={{ width: '260px' }}>
        <SidebarContent />
      </aside>

      {/* Mobile drawer */}
      {sidebarOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div style={{ width: '280px' }} className="flex flex-col h-full shadow-2xl flex-shrink-0">
            <SidebarContent />
          </div>
          <div className="flex-1 bg-black/50" onClick={() => setSidebarOpen(false)} />
        </div>
      )}

      {/* Main area */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">

        {/* Top header */}
        <header className="bg-white border-b border-gray-200 px-5 h-14 flex items-center justify-between flex-shrink-0 z-10">
          <div className="flex items-center gap-3">
            <button className="lg:hidden p-2 text-gray-500 hover:bg-gray-100" onClick={() => setSidebarOpen(true)}>
              <FiMenu className="w-5 h-5" />
            </button>
            <h2 className="font-bold text-gray-800 text-sm lg:text-base">{pageTitle}</h2>
          </div>
          <div className="flex items-center gap-2">
            <NavLink to="/alerts"
              className="relative p-2 text-gray-500 hover:bg-gray-100 hover:text-blue-600 transition-colors">
              <FiBell className="w-5 h-5" />
              {alertCount > 0 && (
                <span className="absolute top-1 right-1 min-w-[16px] h-4 bg-red-500 text-white text-[9px] font-bold flex items-center justify-center px-0.5">
                  {alertCount > 9 ? '9+' : alertCount}
                </span>
              )}
            </NavLink>
            <div className="hidden lg:flex items-center gap-2 pl-3 border-l border-gray-200">
              <div className="w-7 h-7 bg-blue-600 flex items-center justify-center text-white text-xs font-bold">
                {user?.name?.[0]?.toUpperCase()}
              </div>
              <span className="text-sm text-gray-700 font-medium max-w-[140px] truncate">{user?.name}</span>
            </div>
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-y-auto p-5 lg:p-7 pb-24 lg:pb-7">
          {children}
        </main>

        {/* Floating chatbot */}
        <FloatingChatbot />

        {/* Mobile bottom tab bar */}
        <nav className="lg:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 z-40 safe-area-pb">
          <div className="flex items-stretch h-16">
            {bottomTabs.map(({ to, icon: Icon, label, badge }) => (
              <NavLink key={to} to={to}
                className={({ isActive }) =>
                  `flex-1 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors relative ${
                    isActive ? 'text-blue-600 bg-blue-50' : 'text-gray-500 hover:text-gray-700'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon className="w-5 h-5" />
                    <span>{label}</span>
                    {badge && alertCount > 0 && (
                      <span className="absolute top-1.5 right-[calc(50%-16px)] min-w-[15px] h-4 bg-red-500 text-white text-[9px] font-bold flex items-center justify-center px-0.5">
                        {alertCount > 9 ? '9+' : alertCount}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            ))}
            <button className="flex-1 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-gray-500" onClick={() => setSidebarOpen(true)}>
              <FiMenu className="w-5 h-5" />
              <span>More</span>
            </button>
          </div>
        </nav>
      </div>
    </div>
  );
};

export default MainLayout;
