import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogOut,
  ShieldCheck,
} from 'lucide-react';

interface AdminAuthGateProps {
  token: string | null;
  onTokenChange: (token: string | null) => void;
  navigate: (path: string) => void;
  children: React.ReactNode;
}

interface AuthStatus {
  configured: boolean;
  setupRequired: boolean;
  mode: 'env' | 'claimed' | 'unconfigured';
  persistent: boolean;
}

export const AdminAuthGate: React.FC<AdminAuthGateProps> = ({
  token,
  onTokenChange,
  navigate,
  children,
}) => {
  const [status, setStatus] = useState<AuthStatus | null>(null);
  const [checking, setChecking] = useState(true);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function checkAuth() {
      setChecking(true);
      setError(null);
      try {
        const statusRes = await fetch('/api/admin/auth/status', { cache: 'no-store' });
        if (!statusRes.ok) {
          throw new Error('Could not check admin access status.');
        }
        const statusData = (await statusRes.json()) as AuthStatus;
        if (cancelled) return;
        setStatus(statusData);

        if (token) {
          const verifyRes = await fetch('/api/admin/auth/verify', {
            headers: { Authorization: `Bearer ${token}` },
            cache: 'no-store',
          });
          if (!verifyRes.ok && !cancelled) {
            onTokenChange(null);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to reach the server.');
        }
      } finally {
        if (!cancelled) {
          setChecking(false);
        }
      }
    }

    checkAuth();
    return () => {
      cancelled = true;
    };
  }, [token, onTokenChange]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const isSetup = Boolean(status?.setupRequired);
    if (isSetup) {
      if (password.length < 8) {
        setError('Please choose a password that is at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    } else if (!password) {
      setError('Please enter your admin password.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = isSetup ? '/api/admin/auth/setup' : '/api/admin/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        token?: string;
        error?: string;
        mode?: 'env' | 'claimed';
        persistent?: boolean;
      };

      if (!res.ok || !data.token) {
        setError(data.error || 'Authentication failed. Please try again.');
        return;
      }

      setPassword('');
      setConfirmPassword('');
      setStatus({
        configured: true,
        setupRequired: false,
        mode: data.mode || 'claimed',
        persistent: Boolean(data.persistent),
      });
      onTokenChange(data.token);
    } catch {
      setError('Network error while contacting the server. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    const activeToken = token;
    onTokenChange(null);
    if (!activeToken) return;
    try {
      await fetch('/api/admin/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${activeToken}` },
      });
    } catch {
      // Session already cleared in memory
    }
  };

  if (checking && !token) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4">
        <div className="flex items-center gap-3 text-slate-600 dark:text-slate-300 text-sm font-medium">
          <Loader2 className="w-5 h-5 animate-spin text-[#1565FF]" />
          Checking admin access...
        </div>
      </div>
    );
  }

  if (token) {
    return (
      <div>
        <div className="bg-slate-900 text-slate-100 border-b border-slate-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-10 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 font-medium text-slate-200">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Admin session active</span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white font-medium transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out
            </button>
          </div>
        </div>
        {children}
      </div>
    );
  }

  const isSetup = Boolean(status?.setupRequired);

  return (
    <div className="min-h-[75vh] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm p-6 sm:p-8">
        <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900 flex items-center justify-center text-[#1565FF] mb-5">
          {isSetup ? <ShieldCheck className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
        </div>

        <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
          {isSetup ? 'Set up admin password' : 'Admin sign in'}
        </h1>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
          {isSetup
            ? 'Create a password to lock down the Couponify admin console. This one-time setup disables itself right after saving.'
            : 'Enter your administrator password to manage deals, brands, blog posts, and site settings.'}
        </p>

        {error && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-3 text-sm text-red-700 dark:text-red-300"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="admin-password"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              {isSetup ? 'New admin password' : 'Password'}
            </label>
            <div className="relative">
              <input
                id="admin-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={isSetup ? 'new-password' : 'current-password'}
                placeholder={isSetup ? 'At least 8 characters' : 'Enter admin password'}
                required
                minLength={isSetup ? 8 : 1}
                maxLength={128}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 pr-10 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1565FF]/30 focus:border-[#1565FF]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {isSetup && (
            <div>
              <label
                htmlFor="admin-password-confirm"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Confirm password
              </label>
              <input
                id="admin-password-confirm"
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="Re-enter your password"
                required
                minLength={8}
                maxLength={128}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1565FF]/30 focus:border-[#1565FF]"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#1565FF] hover:bg-blue-700 disabled:opacity-60 text-white font-semibold text-sm px-4 py-2.5 transition-colors cursor-pointer"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            {isSetup ? 'Save password & enter' : 'Sign in to Admin'}
          </button>
        </form>

        {isSetup && !status?.persistent && (
          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            For a permanent password across server restarts, set <span className="font-mono">ADMIN_PASSWORD</span> in your environment secrets.
          </p>
        )}

        <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to homepage
          </button>
        </div>
      </div>
    </div>
  );
};
