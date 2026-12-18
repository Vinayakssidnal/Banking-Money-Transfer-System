import { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Download, History, Landmark } from 'lucide-react';
import { formatCurrency, formatTimestamp } from '../../lib/format.js';

const FILTERS = [
  { key: 'ALL', label: 'All' },
  { key: 'DEPOSIT', label: 'Deposits' },
  { key: 'CREDIT', label: 'Received' },
  { key: 'DEBIT', label: 'Sent' },
];

export function DashboardTransactionList({ transactions, currentAccount }) {
  const [filter, setFilter] = useState('ALL');

  const filtered =
    filter === 'ALL' ? transactions : transactions.filter((tx) => tx.direction === filter);

  function exportCsv() {
    const header = ['Reference ID', 'Direction', 'Counterparty', 'Description', 'Amount', 'Balance After', 'Date'];
    const rows = filtered.map((tx) => [
      tx.referenceId,
      tx.direction,
      tx.direction === 'DEPOSIT'
        ? 'Self Deposit'
        : tx.direction === 'DEBIT'
          ? tx.toHolderName
          : tx.fromHolderName,
      `"${String(tx.description ?? '').replace(/"/g, '""')}"`,
      tx.direction === 'DEBIT' ? `-${tx.amount.toFixed(2)}` : tx.amount.toFixed(2),
      tx.balanceAfter !== null ? tx.balanceAfter.toFixed(2) : '',
      tx.createdAt,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vaultflow-transactions-${currentAccount.accountNumber}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
            <History className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">Transaction History</h2>
            <p className="text-xs text-slate-500">
              Showing {filtered.length} of {transactions.length} record(s)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl bg-slate-100 p-1">
            {FILTERS.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setFilter(item.key)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  filter === item.key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {filtered.length > 0 && (
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-10 text-center">
          <History className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-2 text-sm font-medium text-slate-700">No transactions found</p>
          <p className="mt-1 text-xs text-slate-500">
            Use Add Money or Send Money above to create a transaction.
          </p>
        </div>
      ) : (
        <div className="mt-4 divide-y divide-slate-100">
          {filtered.map((tx) => {
            const isDeposit = tx.direction === 'DEPOSIT';
            const isDebit = tx.direction === 'DEBIT';

            const badgeBg = isDebit
              ? 'bg-rose-50 text-rose-600'
              : 'bg-emerald-50 text-emerald-600';
            const amountColor = isDebit ? 'text-rose-600' : 'text-emerald-600';
            const amountPrefix = isDebit ? '-' : '+';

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
                          ? 'Add Money'
                          : isDebit
                            ? `Sent to ${tx.toHolderName}`
                            : `Received from ${tx.fromHolderName}`}
                      </span>
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-600">
                        {tx.direction}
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
                  {tx.balanceAfter !== null && (
                    <p className="text-[11px] text-slate-400">
                      Bal: {formatCurrency(tx.balanceAfter)}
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
