import React, { useState } from 'react';
import { Lock, ArrowLeft } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface AdminLoginPanelProps {
  sectionLabel: string;
  onBackToPortal: () => void;
  onAuthenticated: () => void;
}

export function AdminLoginPanel({
  sectionLabel,
  onBackToPortal,
  onAuthenticated,
}: AdminLoginPanelProps) {
  const { loading, login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const normalizedEmail = email.trim();
    if (!normalizedEmail) {
      setError('Enter your admin email.');
      return;
    }
    if (!password) {
      setError('Enter your admin password.');
      return;
    }

    setSubmitting(true);
    const res = await login(normalizedEmail, password);
    setSubmitting(false);

    if (!res.ok) {
      setError(res.error || 'Admin sign-in failed.');
      return;
    }

    setPassword('');
    onAuthenticated();
  };

  return (
    <div className="max-w-md mx-auto mt-10 bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="px-6 py-5 border-b border-slate-200 flex items-start gap-3">
        <div className="w-9 h-9 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
          <Lock className="w-4 h-4 text-slate-700" />
        </div>
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900">
            {loading ? 'Checking access...' : 'Warehouse Admin Sign-In'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {`${sectionLabel} is restricted to warehouse admins. Sign in with your Firebase admin account.`}
          </p>
        </div>
      </div>

      {loading ? (
        <div className="px-6 py-10 text-center text-xs text-slate-500">
          Verifying admin session...
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="px-6 py-5 space-y-4">
          <div>
            <label
              htmlFor="admin-email-input"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Admin Email
            </label>
            <input
              id="admin-email-input"
              type="email"
              autoFocus
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError('');
              }}
              placeholder="admin@example.com"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label
              htmlFor="admin-password-input"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Admin Password
            </label>
            <input
              id="admin-password-input"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError('');
              }}
              placeholder="Enter admin password"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {error && (
            <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {submitting ? 'Signing in...' : 'Sign In as Admin'}
          </button>

          <div className="pt-1 space-y-2 border-t border-slate-100">
            <p className="text-[11px] text-slate-500 text-center">
              Partner stores do not need to sign in to place or track orders.
            </p>
            <button
              type="button"
              onClick={onBackToPortal}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium text-blue-700 hover:text-blue-900 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Go to Store Order Portal (No Sign-In)
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
