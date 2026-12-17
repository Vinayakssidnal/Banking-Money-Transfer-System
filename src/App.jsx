import { useCallback, useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Landmark, LogOut, RefreshCw, Wallet } from 'lucide-react';
import {
  fetchMe,
  fetchRecipients,
  getStoredToken,
  logout,
} from './api/client.js';
import { AuthPage } from './components/AuthPage.jsx';
import { TransactionList } from './components/TransactionList.jsx';
import { TransferForm } from './components/TransferForm.jsx';
import { formatCurrency } from './utils/format.js';

export default function App() {
  const [account, setAccount] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [recipients, setRecipients] = useState([]);
  const [checkingSession, setCheckingSession] = useState(() => Boolean(getStoredToken()));
  const [error, setError] = useState(null);

  const loadDashboard = useCallback(async () => {
    try {
      setError(null);
      const [meData, recipientsData] = await Promise.all([fetchMe(), fetchRecipients()]);
      setAccount(meData.account);
      setTransactions(meData.transactions);
      setRecipients(recipientsData);
    } catch (err) {
      if (err?.status === 401) {
        logout();
        setAccount(null);
      } else {
        setError(err instanceof Error ? err.message : 'Failed to load account data.');
      }
    } finally {
      setCheckingSession(false);
    }
  }, []);

  useEffect(() => {
    if (getStoredToken()) {
      void loadDashboard();
    }
  }, [loadDashboard]);

  function handleAuthenticated(loggedInAccount) {
    setAccount(loggedInAccount);
    void loadDashboard();
  }

  function handleLogout() {
    logout();
    setAccount(null);
    setTransactions([]);
    setRecipients([]);
  }

  function handleTransferComplete(result) {
    setAccount(result.fromAccount);
    setTransactions(result.transactions);
  }

  if (checkingSession) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Restoring your banking session...
      </div>
    );
  }

  if (!account) {
    return <AuthPage onAuthenticated={handleAuthenticated} />;
  }

  const totalSent = transactions
    .filter((t) => t.fromAccountId === account.id)
    .reduce((sum, t) => sum + t.amount, 0);

  const totalReceived = transactions
    .filter((t) => t.toAccountId === account.id)
    .reduce((sum, t) => sum + t.amount, 0);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
              <Landmark className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900">VaultFlow</h1>
              <p className="text-xs text-slate-500">
                {account.holderName} · <span className="font-mono">{account.accountNumber}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadDashboard()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              Log Out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {error && (
          <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        {/* KPI Summary Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-600 to-indigo-700 p-5 text-white shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-indigo-100">Available Balance</span>
              <Wallet className="h-4 w-4 text-indigo-200" />
            </div>
            <p className="mt-2 text-2xl font-bold tabular-nums">
              {formatCurrency(account.balance)}
            </p>
            <p className="mt-1 font-mono text-[11px] text-indigo-200">{account.accountNumber}</p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">Total Credits &amp; Deposits</span>
              <ArrowDownLeft className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="mt-2 text-2xl font-bold tabular-nums text-emerald-600">
              +{formatCurrency(totalReceived)}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">Total Transfers Sent</span>
              <ArrowUpRight className="h-4 w-4 text-rose-600" />
            </div>
            <p className="mt-2 text-2xl font-bold tabular-nums text-rose-600">
              -{formatCurrency(totalSent)}
            </p>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <TransferForm
              currentAccount={account}
              recipients={recipients}
              onTransferComplete={handleTransferComplete}
            />
          </div>

          <div className="lg:col-span-7">
            <TransactionList transactions={transactions} currentAccount={account} />
          </div>
        </div>
      </main>
    </div>
  );
}
