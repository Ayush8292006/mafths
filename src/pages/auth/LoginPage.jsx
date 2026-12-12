import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { ArrowRight, Lock, Mail, AlertCircle, User, Phone } from 'lucide-react';
import Logo from '../../components/ui/Logo';
import { useAuthStore, ROLE_HOME } from '../../store/useAuthStore';

export default function LoginPage() {
  const { login, register, changePassword } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(location.state?.denied ? 'Your role does not have access to that page.' : '');

  const go = (role) => {
    const from = location.state?.from;
    // ?next=/checkout style redirect (same-site paths only, to avoid open redirects)
    const nextParam = new URLSearchParams(location.search).get('next');
    const next = nextParam && nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : null;
    if (role === 'user' && next && !location.state?.denied) return navigate(next, { replace: true });
    navigate(from && !location.state?.denied ? from : ROLE_HOME[role], { replace: true });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (mode === 'forceChange') {
      if (newPassword.length < 8 || !/[a-zA-Z]/.test(newPassword) || !/\d/.test(newPassword)) {
        return setError('Password must be at least 8 characters with a letter and a number.');
      }
      if (newPassword !== confirmPassword) {
        return setError('Passwords do not match.');
      }
      setLoading(true);
      try {
        const res = await changePassword(newPassword);
        if (!res.ok) return setError(res.error);
        go(res.role);
      } finally {
        setLoading(false);
      }
      return;
    }
    if (mode === 'register' && (password.length < 8 || !/[a-zA-Z]/.test(password) || !/\d/.test(password))) {
      return setError('Password must be at least 8 characters with a letter and a number.');
    }
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await login(email, password)
          : await register({ name, email, phone, password });
      if (!res.ok) return setError(res.error);
      if (res.mustChangePassword) {
        setMode('forceChange');
        return;
      }
      go(res.role);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-[1.05fr_1fr] bg-white">
      {/* Brand side */}
      <div className="relative hidden lg:flex flex-col justify-between bg-brand-900 text-white p-12 overflow-hidden">
        <div className="absolute -right-32 -top-32 w-[28rem] h-[28rem] rounded-full bg-brand-700/60" />
        <div className="absolute -left-24 bottom-[-10rem] w-[26rem] h-[26rem] rounded-full bg-marigold-400/15" />
        <Link to="/" className="relative flex items-center gap-3">
          <Logo size="lg" asLink={false} />
          <span className="font-display text-2xl font-extrabold tracking-tight">MAFTH</span>
        </Link>
        <div className="relative max-w-md">
          <p className="text-marigold-300 text-xs font-bold uppercase tracking-[0.2em] mb-4">One platform · Four roles</p>
          <h1 className="font-display text-5xl font-extrabold leading-[1.02]">
            Every seller.<br />Every department.<br />
            <span className="text-marigold-400">One marketplace.</span>
          </h1>
          <p className="text-white/70 mt-5 text-sm leading-relaxed">
            Super Admins set the rules, Admins approve vendors and run operations, vendor partners run their own shops,
            and customers buy from many sellers in one cart.
          </p>
        </div>
        <div className="relative grid grid-cols-3 gap-4 text-sm">
          {[
            ['10', 'Departments'],
            ['14+', 'Verified vendors'],
            ['1', 'Cart for all shops'],
          ].map(([n, l]) => (
            <div key={l} className="border-t border-white/20 pt-3">
              <div className="font-display text-3xl font-bold text-marigold-400">{n}</div>
              <div className="text-white/60 text-xs">{l}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Form side */}
      <div className="flex items-center justify-center p-6 sm:p-10 bg-mist-50">
        <div className="w-full max-w-md">
          <Link to="/" className="lg:hidden flex items-center gap-2 mb-8">
            <Logo size="md" asLink={false} />
            <span className="font-display text-xl font-extrabold text-brand-800">MAFTH</span>
          </Link>

          <div className="flex gap-2 mb-6 bg-mist-200/70 p-1 rounded-lg">
            <button
              type="button"
              onClick={() => { setMode('login'); setError(''); }}
              className={`flex-1 py-2 text-sm font-semibold rounded-md transition ${mode === 'login' ? 'bg-white text-black shadow-sm' : 'text-grey-600'}`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => { setMode('register'); setError(''); }}
              className={`flex-1 py-2 text-sm font-semibold rounded-md transition ${mode === 'register' ? 'bg-white text-black shadow-sm' : 'text-grey-600'}`}
            >
              Create account
            </button>
          </div>

          <h2 className="font-display text-3xl font-bold text-black">
            {mode === 'login' ? 'Welcome back' : 'Join MAFTH'}
          </h2>
          <p className="text-sm text-grey-500 mt-1 mb-6">
            {mode === 'login'
              ? 'Log in with your MAFTH account. Your role decides your dashboard.'
              : 'Create a customer account to shop, earn MAFTH Coins, and track orders.'}
          </p>

          {error && (
            <div className="mb-4 flex items-start gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2.5">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-grey-700 mb-1.5">Full name</label>
                  <div className="relative">
                    <User className="w-4 h-4 text-grey-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Aarav Sharma"
                      className="w-full h-11 pl-10 pr-3 rounded-md border border-mist-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-grey-700 mb-1.5">Phone (optional)</label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-grey-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      className="w-full h-11 pl-10 pr-3 rounded-md border border-mist-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
                    />
                  </div>
                </div>
              </>
            )}

            {mode === 'forceChange' ? (
              <>
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                  First-time sign in: please set a new password before continuing to the Admin Panel.
                </div>
                <div>
                  <label className="block text-xs font-semibold text-grey-700 mb-1.5">New password</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-grey-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Min 8 chars with letter & number"
                      className="w-full h-11 pl-10 pr-3 rounded-md border border-mist-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-grey-700 mb-1.5">Confirm new password</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-grey-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className="w-full h-11 pl-10 pr-3 rounded-md border border-mist-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
                    />
                  </div>
                </div>
              </>
            ) : (
              <>
            <div>
              <label className="block text-xs font-semibold text-grey-700 mb-1.5">Email</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-grey-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full h-11 pl-10 pr-3 rounded-md border border-mist-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>
            </div>

            <div>
              <label className="flex items-center justify-between text-xs font-semibold text-grey-700 mb-1.5">
                <span>Password</span>
                {mode === 'login' && (
                  <Link to="/forgot-password" className="text-brand-700 hover:underline font-medium">
                    Forgot password?
                  </Link>
                )}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-grey-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  minLength={mode === 'register' ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'Min 8 chars with letter & number' : '••••••••'}
                  className="w-full h-11 pl-10 pr-3 rounded-md border border-mist-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>
            </div>
              </>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 rounded-md bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition"
            >
              {loading ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <p className="text-xs text-grey-500 mt-6 text-center">
            Want to sell on MAFTH?{' '}
            <Link to="/partner-with-us" className="text-brand-700 font-semibold hover:underline">
              Apply as a Vendor Partner
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
