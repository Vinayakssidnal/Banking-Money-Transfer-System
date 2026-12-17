import { useEffect, useState } from 'react';
import { AlertCircle, ArrowRightLeft, CheckCircle2 } from 'lucide-react';
import { transferMoney } from '../api/client.js';
import { formatCurrency } from '../utils/format.js';

export function TransferForm({ currentAccount, recipients, onTransferComplete }) {
  const [toId, setToId] = useState('');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);

  useEffect(() => {
    if (recipients.length > 0 && !recipients.some((r) => String(r.id) === toId)) {
      setToId(String(recipients[0].id));
    }
  }, [recipients, toId]);

  const parsedAmount = Number(amount);
  const exceedsBalance =
    Number.isFinite(parsedAmount) && parsedAmount > currentAccount.balance;

  function applyPercentage(pct) {
    const val = Math.floor(currentAccount.balance * pct * 100) / 100;
    setAmount(val.toFixed(2));
    setError(null);
    setSuccessMessage(null);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    if (!toId) {
      setError('Please select a recipient account.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Please enter a valid transfer amount greater than $0.00.');
      return;
    }
    if (exceedsBalance) {
      setError(
        `Insufficient funds: your available balance is ${formatCurrency(currentAccount.balance)}.`,
      );
      return;
    }

    setSubmitting(true);
    try {
      const result = await transferMoney({
        toAccountId: Number(toId),
        amount: parsedAmount,
        description: description.trim() || undefined,
      });

      setAmount('');
      setDescription('');
      setSuccessMessage(
        `Sent ${formatCurrency(result.transaction.amount)} to ${result.toAccount.holderName}.`,
      );
      onTransferComplete(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transfer failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex items-center gap-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
          <ArrowRightLeft className="h-4 w-4" />
        </div>
        <div>
          <h2 className="text-base font-semibold text-slate-900">Send Money</h2>
          <p className="text-xs text-slate-500">
            From {currentAccount.holderName} ({currentAccount.accountNumber})
          </p>
        </div>
      </div>

      {recipients.length === 0 ? (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
          No other user accounts exist yet. Register a second account to send a transfer.
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {successMessage && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-700">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}

          <div>
            <label htmlFor="toAccount" className="block text-xs font-medium text-slate-700">
              Recipient Account
            </label>
            <select
              id="toAccount"
              value={toId}
              onChange={(e) => {
                setToId(e.target.value);
                setError(null);
              }}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-xs focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
            >
              {recipients.map((recipient) => (
                <option key={recipient.id} value={recipient.id}>
                  {recipient.holderName} ({recipient.accountNumber})
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="transferAmount" className="block text-xs font-medium text-slate-700">
                Amount (USD)
              </label>
              <div className="flex items-center gap-1">
                {[
                  { label: '25%', pct: 0.25 },
                  { label: '50%', pct: 0.5 },
                  { label: 'Max', pct: 1 },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => applyPercentage(item.pct)}
                    className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-200"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="relative mt-1">
              <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-sm text-slate-400">
                $
              </span>
              <input
                id="transferAmount"
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setError(null);
                }}
                placeholder="0.00"
                className={`w-full rounded-xl border py-2.5 pr-3.5 pl-7 text-sm shadow-xs focus:ring-2 focus:outline-none ${
                  exceedsBalance
                    ? 'border-rose-400 text-rose-700 focus:border-rose-500 focus:ring-rose-500/20'
                    : 'border-slate-300 text-slate-900 focus:border-indigo-500 focus:ring-indigo-500/20'
                }`}
              />
            </div>
            {exceedsBalance && (
              <p className="mt-1 text-xs font-medium text-rose-600">
                Exceeds your available balance ({formatCurrency(currentAccount.balance)}).
              </p>
            )}
          </div>

          <div>
            <label htmlFor="description" className="block text-xs font-medium text-slate-700">
              Reference / Note (optional)
            </label>
            <input
              id="description"
              type="text"
              maxLength={200}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Invoice payment, Rent split"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 shadow-xs focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || exceedsBalance}
            className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? 'Processing Transfer...' : 'Send Transfer'}
          </button>
        </form>
      )}
    </section>
  );
}
