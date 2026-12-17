import { ArrowDownLeft, ArrowUpRight, FilterX, History, Landmark } from 'lucide-react';
import { formatCurrency, formatTimestamp } from '../utils/format.js';

export function TransactionList({ transactions, selectedAccount, onClearFilter }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
            <History className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {selectedAccount
                ? `Transactions — ${selectedAccount.holderName}`
                : 'Transaction History'}
            </h2>
            <p className="text-xs text-slate-500">
              {selectedAccount
                ? `${selectedAccount.accountNumber} · ${transactions.length} record(s)`
                : `All ledger activity · ${transactions.length} record(s)`}
            </p>
          </div>
        </div>

        {selectedAccount && (
          <button
            type="button"
            onClick={onClearFilter}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <FilterX className="h-3.5 w-3.5" />
            Show All Accounts
          </button>
        )}
      </div>

      {transactions.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-10 text-center">
          <History className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-2 text-sm font-medium text-slate-700">No transactions found</p>
          <p className="mt-1 text-xs text-slate-500">
            Completed transfers and opening deposits will appear here immediately.
          </p>
        </div>
      ) : (
        <div className="mt-4 divide-y divide-slate-100">
          {transactions.map((tx) => {
            const isDeposit = tx.type === 'INITIAL_DEPOSIT';
            const isDebit =
              selectedAccount !== null && tx.fromAccountId === selectedAccount.id;
            const isCredit =
              selectedAccount !== null && tx.toAccountId === selectedAccount.id;

            let badgeBg = 'bg-indigo-50 text-indigo-600';
            let amountColor = 'text-slate-900';
            let amountPrefix = '';

            if (isDeposit || isCredit) {
              badgeBg = 'bg-emerald-50 text-emerald-600';
              amountColor = 'text-emerald-600';
              amountPrefix = '+';
            } else if (isDebit) {
              badgeBg = 'bg-rose-50 text-rose-600';
              amountColor = 'text-rose-600';
              amountPrefix = '-';
            }

            return (
              <div
                key={tx.id}
                className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${badgeBg}`}
                  >
                    {isDeposit ? (
                      <Landmark className="h-4 w-4" />
                    ) : isDebit ? (
                      <ArrowUpRight className="h-4 w-4" />
                    ) : (
                      <ArrowDownLeft className="h-4 w-4" />
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {isDeposit
                          ? `Opening Deposit → ${tx.toHolderName}`
                          : `${tx.fromHolderName} → ${tx.toHolderName}`}
                      </span>
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-600">
                        {tx.type === 'INITIAL_DEPOSIT' ? 'DEPOSIT' : 'TRANSFER'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600">{tx.description}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                      {tx.referenceId} · {formatTimestamp(tx.createdAt)}
                    </p>
                  </div>
                </div>

                <div className="text-left sm:text-right">
                  <p className={`text-sm font-bold tabular-nums ${amountColor}`}>
                    {amountPrefix}
                    {formatCurrency(tx.amount)}
                  </p>
                  {!isDeposit && (
                    <p className="font-mono text-[11px] text-slate-400">
                      {tx.fromAccountNumber} → {tx.toAccountNumber}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
