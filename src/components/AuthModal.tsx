import { useState } from 'react';
import { X } from 'lucide-react';
import { api, ApiClientError, setAuthToken } from '../lib/api.ts';
import type { AuthUser } from '../server/types.ts';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthenticated: (user: AuthUser) => void;
}

export function AuthModal({ isOpen, onClose, onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result =
        mode === 'login'
          ? await api.login({ email: email.trim(), password })
          : await api.register({
              email: email.trim(),
              password,
              fullName: fullName.trim(),
              phone: phone.trim() || undefined,
            });
      setAuthToken(result.token);
      onAuthenticated(result.user);
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Unable to complete authentication. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 dark:bg-black/75 p-4">
      <div className="w-full max-w-md rounded-xl border border-[#E5E5E0] bg-white p-6 shadow-xl dark:border-[#262C33] dark:bg-[#15191C]">
        <div className="flex items-center justify-between border-b border-[#E5E5E0] dark:border-[#262C33] pb-4">
          <h2 className="font-display text-xl font-bold text-[#111315] dark:text-[#F3F4F2]">
            {mode === 'login' ? 'Sign in to DRIVORA' : 'Create Driver Account'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close authentication modal"
            className="rounded-lg p-1.5 text-[#525860] hover:bg-[#F3F3EF] hover:text-[#111315] dark:text-[#A3AAB2] dark:hover:bg-[#1E242A] dark:hover:text-[#F3F4F2] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 flex gap-1 rounded-lg bg-[#F3F3EF] dark:bg-[#1B2025] p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`flex-1 rounded-md py-2 text-xs font-medium transition-colors cursor-pointer ${
              mode === 'login'
                ? 'bg-white text-[#111315] shadow-sm dark:bg-[#262D34] dark:text-[#F3F4F2]'
                : 'text-[#525860] hover:text-[#111315] dark:text-[#A3AAB2] dark:hover:text-[#F3F4F2]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`flex-1 rounded-md py-2 text-xs font-medium transition-colors cursor-pointer ${
              mode === 'register'
                ? 'bg-white text-[#111315] shadow-sm dark:bg-[#262D34] dark:text-[#F3F4F2]'
                : 'text-[#525860] hover:text-[#111315] dark:text-[#A3AAB2] dark:hover:text-[#F3F4F2]'
            }`}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {mode === 'register' && (
            <>
              <div>
                <label className="block text-xs font-medium text-[#374151] dark:text-[#CBD2D9] mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nimal Perera"
                  className="w-full rounded-lg border border-[#D4D4CE] bg-white px-3.5 py-2.5 text-sm text-[#111315] placeholder:text-[#737982] focus:border-[#0F5E4D] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:placeholder:text-[#7A848E] dark:focus:border-[#34C69F] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#374151] dark:text-[#CBD2D9] mb-1">Sri Lanka / WhatsApp Phone</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+94 77 123 4567"
                  className="w-full rounded-lg border border-[#D4D4CE] bg-white px-3.5 py-2.5 text-sm text-[#111315] placeholder:text-[#737982] focus:border-[#0F5E4D] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:placeholder:text-[#7A848E] dark:focus:border-[#34C69F] focus:outline-none"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-medium text-[#374151] dark:text-[#CBD2D9] mb-1">Email Address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="driver@example.com"
              className="w-full rounded-lg border border-[#D4D4CE] bg-white px-3.5 py-2.5 text-sm text-[#111315] placeholder:text-[#737982] focus:border-[#0F5E4D] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:placeholder:text-[#7A848E] dark:focus:border-[#34C69F] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#374151] dark:text-[#CBD2D9] mb-1">Password</label>
            <input
              type="password"
              required
              minLength={mode === 'register' ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter your password'}
              className="w-full rounded-lg border border-[#D4D4CE] bg-white px-3.5 py-2.5 text-sm text-[#111315] placeholder:text-[#737982] focus:border-[#0F5E4D] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:placeholder:text-[#7A848E] dark:focus:border-[#34C69F] focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B] dark:border-[#7F1D1D] dark:bg-[#450A0A]/45 dark:text-[#FCA5A5]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-[#0F5E4D] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#0A4538] disabled:opacity-50 transition-colors cursor-pointer"
          >
            {loading ? 'Processing...' : mode === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </form>
      </div>
    </div>
  );
}
