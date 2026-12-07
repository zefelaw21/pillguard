import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { FiEye, FiEyeOff, FiShield, FiActivity, FiPackage, FiTrendingUp } from 'react-icons/fi';
import toast from 'react-hot-toast';

const Login = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '' });
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const user = await login(form.email, form.password);
      toast.success(`Welcome back, ${user.name}!`);
      navigate('/dashboard');
    } catch { } finally { setLoading(false); }
  };

  return (
    <div className="min-h-screen flex">

      {/* ── Left panel — branding ───────────────────────────── */}
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 flex-col justify-between p-12">
        {/* Background pattern */}
        <div className="absolute inset-0 opacity-10"
          style={{
            backgroundImage: `radial-gradient(circle at 20% 50%, #3b82f6 0%, transparent 50%),
                              radial-gradient(circle at 80% 20%, #6366f1 0%, transparent 50%),
                              radial-gradient(circle at 60% 80%, #0ea5e9 0%, transparent 40%)`,
          }} />

        {/* Floating cards decoration */}
        <div className="absolute top-20 right-10 w-32 h-32 bg-white/5 rounded-3xl backdrop-blur-sm border border-white/10 rotate-12" />
        <div className="absolute bottom-32 left-8 w-24 h-24 bg-blue-500/10 rounded-2xl backdrop-blur-sm border border-blue-400/20 -rotate-6" />
        <div className="absolute top-1/2 right-20 w-16 h-16 bg-indigo-500/10 rounded-2xl border border-indigo-400/20 rotate-45" />

        {/* Logo */}
        <div className="relative z-10">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-12 h-12 bg-gradient-to-br from-blue-500 to-blue-700 rounded-2xl flex items-center justify-center shadow-xl shadow-blue-900/50">
              <FiPackage className="text-white w-6 h-6" />
            </div>
            <div>
              <h1 className="text-white text-xl font-bold">PillGuard</h1>
              <p className="text-blue-300 text-xs">AI-Powered Inventory Platform</p>
            </div>
          </div>
        </div>

        {/* Main text */}
        <div className="relative z-10 space-y-6">
          <div>
            <h2 className="text-4xl font-bold text-white leading-tight">
              Smart Medicine
              <span className="block text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-cyan-400">
                Inventory Management
              </span>
            </h2>
            <p className="text-slate-400 mt-4 text-base leading-relaxed max-w-sm">
              AI-powered predictions, real-time alerts, and intelligent redistribution to prevent medicine shortages before they happen.
            </p>
          </div>

          {/* Feature list */}
          <div className="space-y-3">
            {[
              { icon: FiTrendingUp, text: 'Predict stockouts up to 30 days early', color: 'text-blue-400' },
              { icon: FiActivity,   text: 'Real-time expiry and shortage alerts', color: 'text-cyan-400' },
              { icon: FiShield,     text: 'Smart redistribution across pharmacies', color: 'text-indigo-400' },
            ].map(({ icon: Icon, text, color }) => (
              <div key={text} className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center flex-shrink-0">
                  <Icon className={`w-4 h-4 ${color}`} />
                </div>
                <p className="text-slate-300 text-sm">{text}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom stats */}
        <div className="relative z-10 grid grid-cols-3 gap-4">
          {[
            { value: '90%', label: 'Waste Reduction' },
            { value: '30d', label: 'Early Prediction' },
            { value: '24/7', label: 'AI Monitoring' },
          ].map((stat) => (
            <div key={stat.label} className="bg-white/5 backdrop-blur-sm rounded-2xl p-4 border border-white/10 text-center">
              <p className="text-2xl font-bold text-white">{stat.value}</p>
              <p className="text-slate-400 text-xs mt-0.5">{stat.label}</p>
            </div>
          ))}
        </div>
      </div>

      {/* ── Right panel — login form ────────────────────────── */}
      <div className="w-full lg:w-1/2 flex items-center justify-center p-6 bg-slate-50">
        <div className="w-full max-w-md">
          {/* Mobile logo */}
          <div className="flex lg:hidden items-center gap-3 mb-8 justify-center">
            <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-blue-700 rounded-xl flex items-center justify-center shadow-lg">
              <FiPackage className="text-white w-5 h-5" />
            </div>
            <div>
              <p className="font-bold text-gray-900">PillGuard</p>
              <p className="text-xs text-gray-500">AI-Powered Inventory</p>
            </div>
          </div>

          {/* Form card */}
          <div className="bg-white rounded-3xl shadow-xl border border-gray-100 p-8">
            <div className="mb-8">
              <h2 className="text-2xl font-bold text-gray-900">Welcome back</h2>
              <p className="text-gray-500 text-sm mt-1">Sign in to your account to continue</p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label className="label">Email address</label>
                <input
                  type="email" className="input" placeholder="you@example.com"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  required autoComplete="email"
                />
              </div>

              <div>
                <label className="label">Password</label>
                <div className="relative">
                  <input
                    type={showPw ? 'text' : 'password'}
                    className="input pr-11" placeholder="••••••••"
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    required autoComplete="current-password"
                  />
                  <button type="button"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-1"
                    onClick={() => setShowPw(!showPw)}>
                    {showPw ? <FiEyeOff className="w-4 h-4" /> : <FiEye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button type="submit" disabled={loading}
                className="w-full py-3 px-4 bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 text-white font-bold rounded-xl shadow-lg shadow-blue-200 transition-all active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2">
                {loading ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    Signing in...
                  </>
                ) : 'Sign in'}
              </button>
            </form>

            {/* Demo credentials */}
            <div className="mt-6 p-4 bg-gradient-to-r from-slate-50 to-blue-50 rounded-2xl border border-blue-100">
              <p className="text-xs font-bold text-gray-700 mb-2 uppercase tracking-wide">Demo Accounts</p>
              <div className="space-y-1.5 text-xs text-gray-600">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5"><span className="w-2 h-2 bg-red-400 rounded-full" /> Admin</span>
                  <span className="font-mono text-gray-500">admin@pillguard.com / Admin@123</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5"><span className="w-2 h-2 bg-blue-400 rounded-full" /> Manager</span>
                  <span className="font-mono text-gray-500">manager1@citypharmacy.com / Manager@123</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5"><span className="w-2 h-2 bg-green-400 rounded-full" /> Seller</span>
                  <span className="font-mono text-gray-500">seller1@citypharmacy.com / Seller@123</span>
                </div>
              </div>
            </div>
          </div>

          <p className="text-center text-xs text-gray-400 mt-6">
            PillGuard — AI-Powered Medicine Inventory Platform · Bahirdar, Ethiopia
          </p>
        </div>
      </div>
    </div>
  );
};

export default Login;
