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
  const { configured, loading, setupAdmin, login } = useAuth();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isSetup = !loading && !configured;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (isSetup) {
      if (password.length < 8) {
        setError('Choose a password with at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setSubmitting(true);
      const res = await setupAdmin(password);
      setSubmitting(false);
      if (!res.ok) {
        setError(res.error || 'Setup failed.');
        return;
      }
      setPassword('');
      setConfirmPassword('');
      onAuthenticated();
      return;
    }

    if (!password) {
      setError('Enter your admin password.');
      return;
    }
    setSubmitting(true);
    const res = await login(password);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Incorrect admin password.');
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
            {loading
              ? 'Checking access...'
              : isSetup
                ? 'Set Up Warehouse Admin Password'
                : 'Warehouse Admin Sign-In'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isSetup
              ? 'Create your admin password to unlock Overview, Inventory, Order Details, and Store Status Notifications.'
              : `${sectionLabel} is restricted to warehouse admins. Sign in to continue.`}
          </p>
        </div>
      </div>

      {loading ? (
        <div className="px-6 py-10 text-center text-xs text-slate-500">
          Verifying admin status...
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="px-6 py-5 space-y-4">
          <div>
            <label
              htmlFor="admin-password-input"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              {isSetup ? 'New Admin Password' : 'Admin Password'}
            </label>
            <input
              id="admin-password-input"
              type="password"
              autoFocus
              autoComplete={isSetup ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError('');
              }}
              placeholder={isSetup ? 'At least 8 characters' : 'Enter admin password'}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {isSetup && (
            <div>
              <label
                htmlFor="admin-password-confirm"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Confirm Admin Password
              </label>
              <input
                id="admin-password-confirm"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Re-enter password"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          )}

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
            {submitting
              ? isSetup
                ? 'Saving password...'
                : 'Signing in...'
              : isSetup
                ? 'Create Admin Password & Unlock'
                : 'Sign In as Admin'}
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
