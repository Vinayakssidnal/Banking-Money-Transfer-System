import { CreditCard, Plus } from 'lucide-react';
import { formatCurrency } from '../utils/format.js';

export function AccountList({
  accounts,
  selectedAccountId,
  onSelectAccount,
  onOpenCreateModal,
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Bank Accounts</h2>
          <p className="text-xs text-slate-500">
            Click an account to filter its transaction history
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenCreateModal}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          New Account
        </button>
      </div>

      {accounts.length === 0 ? (
        <div className="mt-5 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center">
          <CreditCard className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-2 text-sm font-medium text-slate-700">No bank accounts yet</p>
          <p className="mt-1 text-xs text-slate-500">
            Create at least two accounts to start transferring funds.
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-2.5">
          {accounts.map((account) => {
            const isSelected = selectedAccountId === account.id;
            return (
              <button
                key={account.id}
                type="button"
                onClick={() => onSelectAccount(isSelected ? null : account.id)}
                className={`flex w-full items-center justify-between rounded-xl border p-3.5 text-left transition ${
                  isSelected
                    ? 'border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-500/15'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/80'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold text-slate-900">
                      {account.holderName}
                    </span>
                    {isSelected && (
                      <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                        Filtered
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 font-mono text-xs text-slate-500">
                    {account.accountNumber}
                  </p>
                </div>

                <div className="text-right">
                  <p className="text-sm font-bold tabular-nums text-slate-900">
                    {formatCurrency(account.balance)}
                  </p>
                  <p className="text-[11px] text-slate-400">Available</p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
