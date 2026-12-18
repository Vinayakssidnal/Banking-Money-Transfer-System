import { useState } from 'react';
import {
  ArrowRightLeft,
  Check,
  Copy,
  Landmark,
  LogOut,
  PlusCircle,
  RefreshCw,
  TrendingDown,
  Wallet,
} from 'lucide-react';
import { formatCurrency } from '../../lib/format.js';
import { AddMoneyDialog } from './AddMoneyDialog.jsx';
import { DashboardTransactionList } from './DashboardTransactionList.jsx';
import { SendMoneyDialog } from './SendMoneyDialog.jsx';

export function DashboardPage({
  account,
  transactions,
  recipients,
  error,
  onRefresh,
  onLogout,
  onAccountUpdated,
}) {
  const [isAddMoneyOpen, setIsAddMoneyOpen] = useState(false);
  const [isSendMoneyOpen, setIsSendMoneyOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [toast, setToast] = useState(null);

  const now = new Date();
  const monthlySpent = transactions
    .filter((tx) => {
      if (tx.direction !== 'DEBIT') return false;
      const d = new Date(tx.createdAt);
      return d.getUTCFullYear() === now.getUTCFullYear() && d.getUTCMonth() === now.getUTCMonth();
    })
    .reduce((sum, tx) => sum + tx.amount, 0);

  function copyAccountNumber() {
    void navigator.clipboard?.writeText(account.accountNumber);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  function handleDepositComplete(result) {
    onAccountUpdated(result.account, result.transactions);
    setToast(`Added ${formatCurrency(result.transaction.amount)} to your account.`);
  }

  function handleTransferComplete(result) {
    onAccountUpdated(result.fromAccount, result.transactions);
    setToast(
      `Sent ${formatCurrency(result.transaction.amount)} to ${result.toAccount.holderName}.`,
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
              <Landmark className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900">VaultFlow</h1>
              <p className="text-xs text-slate-500">Welcome, {account.holderName}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              Log Out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        {toast && (
          <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            <span>{toast}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-xs font-semibold text-emerald-700 hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Balance, Monthly Spent & Quick Actions */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-600 to-indigo-700 p-5 text-white shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-indigo-100">Overall Balance</span>
              <Wallet className="h-4 w-4 text-indigo-200" />
            </div>
            <p className="mt-2 text-3xl font-bold tabular-nums">
              {formatCurrency(account.balance)}
            </p>
            <div className="mt-3 flex items-center gap-2">
              <span className="font-mono text-xs text-indigo-100">{account.accountNumber}</span>
              <button
                type="button"
                onClick={copyAccountNumber}
                className="inline-flex items-center gap-1 rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-white/25"
              >
                {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">Monthly Spent</span>
              <TrendingDown className="h-4 w-4 text-rose-500" />
            </div>
            <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
              {formatCurrency(monthlySpent)}
            </p>
            <p className="mt-1 text-xs text-slate-400">Outgoing transfers this month</p>
          </div>

          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <span className="text-xs font-medium text-slate-500">Quick Actions</span>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setIsAddMoneyOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
              >
                <PlusCircle className="h-4 w-4" />
                Add Money
              </button>
              <button
                type="button"
                onClick={() => setIsSendMoneyOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700"
              >
                <ArrowRightLeft className="h-4 w-4" />
                Send Money
              </button>
            </div>
          </div>
        </div>

        <DashboardTransactionList transactions={transactions} currentAccount={account} />
      </main>

      <AddMoneyDialog
        isOpen={isAddMoneyOpen}
        onClose={() => setIsAddMoneyOpen(false)}
        onDepositComplete={handleDepositComplete}
      />

      <SendMoneyDialog
        isOpen={isSendMoneyOpen}
        onClose={() => setIsSendMoneyOpen(false)}
        currentAccount={account}
        recipients={recipients}
        onTransferComplete={handleTransferComplete}
      />
    </div>
  );
}
