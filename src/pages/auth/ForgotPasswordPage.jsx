import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, ArrowLeft, ArrowRight } from 'lucide-react';
import { api } from '../../lib/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api.post('/auth/forgot-password', { email });
      setSubmitted(true);
    } catch (err) {
      setError(err?.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-mist-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-mist-300 shadow-card p-6 sm:p-8">
        <Link to="/login" className="inline-flex items-center gap-1.5 text-xs font-semibold text-grey-600 hover:text-black mb-5">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to sign in
        </Link>
        <h1 className="font-display text-2xl font-bold text-black">Forgot password?</h1>
        <p className="text-sm text-grey-600 mt-1">
          Enter your email address and we&apos;ll send you a link to reset your password.
        </p>

        {submitted ? (
          <div className="mt-6 rounded-lg border border-brand-200 bg-brand-50 p-4 text-sm text-brand-800">
            If an account exists for <span className="font-semibold">{email}</span>, we sent a password reset link.
          </div>
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-4">
            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-grey-700 mb-1.5">Email</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-grey-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full h-11 pl-10 pr-3 rounded-md border border-mist-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>
            </div>
            <button type="submit" disabled={loading} className="btn-primary w-full justify-center h-11">
              {loading ? 'Sending…' : 'Send reset link'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
