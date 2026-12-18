import { useState } from 'react';
import { AlertCircle, Landmark, LogIn, UserPlus } from 'lucide-react';
import { login, registerAccount } from '../../lib/api.js';

const DEMO_USERS = [
  { name: 'Alice Johnson', email: 'alice@vaultflow.dev', password: 'Password123!' },
  { name: 'Bob Martinez', email: 'bob@vaultflow.dev', password: 'Password123!' },
  { name: 'Carol Chen', email: 'carol@vaultflow.dev', password: 'Password123!' },
];

export function AuthPage({ onAuthenticated }) {
  const [mode, setMode] = useState('login');
  const [holderName, setHolderName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [initialBalance, setInitialBalance] = useState('1000.00');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (mode === 'login') {
        const res = await login(email.trim(), password);
        onAuthenticated(res.account);
      } else {
        const parsedBalance = Number(initialBalance);
        if (!Number.isFinite(parsedBalance) || parsedBalance < 0) {
          throw new Error('Opening balance must be a valid non-negative number.');
        }
        const res = await registerAccount({
          holderName: holderName.trim(),
          email: email.trim(),
          password,
          initialBalance: parsedBalance,
        });
        onAuthenticated(res.account);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDemoLogin(demo) {
    setError(null);
    setSubmitting(true);
    try {
      const res = await login(demo.email, demo.password);
      onAuthenticated(res.account);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-10">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
          <Landmark className="h-6 w-6" />
        </div>
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">VaultFlow</h1>
          <p className="text-xs text-slate-500">Online Banking &amp; Money Transfer</p>
        </div>
      </div>

      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`rounded-lg py-2 text-xs font-semibold transition ${
              mode === 'login'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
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
            className={`rounded-lg py-2 text-xs font-semibold transition ${
              mode === 'register'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {mode === 'register' && (
            <div>
              <label htmlFor="holderName" className="block text-xs font-medium text-slate-700">
                Full Name
              </label>
              <input
                id="holderName"
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={holderName}
                onChange={(e) => setHolderName(e.target.value)}
                placeholder="e.g. Priya Sharma"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 shadow-xs focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label htmlFor="email" className="block text-xs font-medium text-slate-700">
              Email Address
            </label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 shadow-xs focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-xs font-medium text-slate-700">
              Password
            </label>
            <input
              id="password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 shadow-xs focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
            />
          </div>

          {mode === 'register' && (
            <div>
              <label htmlFor="initialBalance" className="block text-xs font-medium text-slate-700">
                Opening Balance (USD)
              </label>
              <div className="relative mt-1">
                <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-sm text-slate-400">
                  $
                </span>
                <input
                  id="initialBalance"
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={initialBalance}
                  onChange={(e) => setInitialBalance(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 py-2.5 pr-3.5 pl-7 text-sm text-slate-900 shadow-xs focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {mode === 'login' ? (
              <>
                <LogIn className="h-4 w-4" />
                {submitting ? 'Signing in...' : 'Sign In'}
              </>
            ) : (
              <>
                <UserPlus className="h-4 w-4" />
                {submitting ? 'Creating Account...' : 'Create Bank Account'}
              </>
            )}
          </button>
        </form>

        {mode === 'login' && (
          <div className="mt-6 border-t border-slate-100 pt-4">
            <p className="text-center text-xs font-medium text-slate-500">
              Quick Demo Login (Password: <span className="font-mono">Password123!</span>)
            </p>
            <div className="mt-2.5 grid grid-cols-3 gap-2">
              {DEMO_USERS.map((demo) => (
                <button
                  key={demo.email}
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleDemoLogin(demo)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-2 py-2 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-50"
                >
                  {demo.name.split(' ')[0]}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
