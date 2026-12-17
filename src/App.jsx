import { useCallback, useEffect, useState } from 'react';
import { ArrowRightLeft, Landmark, RefreshCw, Users, Wallet } from 'lucide-react';
import { fetchAccounts, fetchTransactions } from './api/client.js';
import { AccountList } from './components/AccountList.jsx';
import { CreateAccountModal } from './components/CreateAccountModal.jsx';
import { TransactionList } from './components/TransactionList.jsx';
import { TransferForm } from './components/TransferForm.jsx';
import { formatCurrency } from './utils/format.js';

export default function App() {
  const [accounts, setAccounts] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [selectedAccountId, setSelectedAccountId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  const loadData = useCallback(async (accountFilterId) => {
    try {
      setError(null);
      const [accountsData, transactionsData] = await Promise.all([
        fetchAccounts(),
        fetchTransactions(accountFilterId ?? undefined),
      ]);
      setAccounts(accountsData);
      setTransactions(transactionsData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load banking data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData(selectedAccountId);
  }, [loadData, selectedAccountId]);

  function handleAccountCreated(account) {
    setAccounts((prev) => [account, ...prev]);
    void loadData(selectedAccountId);
  }

  function handleTransferComplete(result) {
    setAccounts((prev) =>
      prev.map((acc) => {
        if (acc.id === result.fromAccount.id) return result.fromAccount;
        if (acc.id === result.toAccount.id) return result.toAccount;
        return acc;
      }),
    );

    if (selectedAccountId === null) {
      setTransactions(result.transactions);
    } else {
      void loadData(selectedAccountId);
    }
  }

  const totalBalance = accounts.reduce((sum, acc) => sum + acc.balance, 0);
  const selectedAccount = accounts.find((a) => a.id === selectedAccountId) ?? null;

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
              <p className="text-xs text-slate-500">Banking &amp; Money Transfer System</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadData(selectedAccountId)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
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
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">Total System Liquidity</span>
              <Wallet className="h-4 w-4 text-indigo-600" />
            </div>
            <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
              {formatCurrency(totalBalance)}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">Active Accounts</span>
              <Users className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
              {accounts.length}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">
                {selectedAccount ? 'Filtered Ledger Entries' : 'Total Ledger Entries'}
              </span>
              <ArrowRightLeft className="h-4 w-4 text-amber-600" />
            </div>
            <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
              {transactions.length}
            </p>
          </div>
        </div>

        {loading ? (
          <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
            Loading accounts and ledger...
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-5">
              <TransferForm
                accounts={accounts}
                onTransferComplete={handleTransferComplete}
              />
              <AccountList
                accounts={accounts}
                selectedAccountId={selectedAccountId}
                onSelectAccount={setSelectedAccountId}
                onOpenCreateModal={() => setIsCreateModalOpen(true)}
              />
            </div>

            <div className="lg:col-span-7">
              <TransactionList
                transactions={transactions}
                selectedAccount={selectedAccount}
                onClearFilter={() => setSelectedAccountId(null)}
              />
            </div>
          </div>
        )}
      </main>

      <CreateAccountModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onCreated={handleAccountCreated}
      />
    </div>
  );
}
