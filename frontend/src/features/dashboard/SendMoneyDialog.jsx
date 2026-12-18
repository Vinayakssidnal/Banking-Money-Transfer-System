import { useEffect, useState } from 'react';
import { AlertCircle, ArrowRightLeft, X } from 'lucide-react';
import { transferMoney } from '../../lib/api.js';
import { formatCurrency } from '../../lib/format.js';

export function SendMoneyDialog({
  isOpen,
  onClose,
  currentAccount,
  recipients,
  onTransferComplete,
}) {
  const [recipientIdentifier, setRecipientIdentifier] = useState('');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (isOpen && recipients.length > 0 && !recipientIdentifier) {
      setRecipientIdentifier(recipients[0].email);
    }
  }, [isOpen, recipients, recipientIdentifier]);

  if (!isOpen) return null;

  const parsedAmount = Number(amount);
  const exceedsBalance =
    Number.isFinite(parsedAmount) && parsedAmount > currentAccount.balance;

  function applyPercentage(pct) {
    const val = Math.floor(currentAccount.balance * pct * 100) / 100;
    setAmount(val.toFixed(2));
    setError(null);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);

    if (!recipientIdentifier.trim()) {
      setError('Please enter or select a recipient email or 12-digit account number.');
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
        recipientIdentifier: recipientIdentifier.trim(),
        amount: parsedAmount,
        description: description.trim() || undefined,
      });

      setAmount('');
      setDescription('');
      onTransferComplete(result);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transfer failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="send-money-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2">
            <ArrowRightLeft className="h-5 w-5 text-indigo-600" />
            <div>
              <h2 id="send-money-title" className="text-lg font-semibold text-slate-900">
                Send Money
              </h2>
              <p className="text-xs text-slate-500">
                Available: {formatCurrency(currentAccount.balance)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label htmlFor="recipientInput" className="block text-xs font-medium text-slate-700">
              Recipient (Email or 12-Digit Account Number)
            </label>
            <input
              id="recipientInput"
              type="text"
              required
              list="recipient-suggestions"
              value={recipientIdentifier}
              onChange={(e) => {
                setRecipientIdentifier(e.target.value);
                setError(null);
              }}
              placeholder="e.g. bob@vaultflow.dev or 12-digit account #"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 shadow-xs focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
            />
            <datalist id="recipient-suggestions">
              {recipients.map((r) => (
                <option key={r.id} value={r.email}>
                  {r.holderName} ({r.accountNumber})
                </option>
              ))}
            </datalist>
            {recipients.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {recipients.slice(0, 3).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setRecipientIdentifier(r.email)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-600 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
                  >
                    {r.holderName}
                  </button>
                ))}
              </div>
            )}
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
                Exceeds available balance ({formatCurrency(currentAccount.balance)}).
              </p>
            )}
          </div>

          <div>
            <label htmlFor="transferNote" className="block text-xs font-medium text-slate-700">
              Note (optional)
            </label>
            <input
              id="transferNote"
              type="text"
              maxLength={200}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Monthly rent split"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 shadow-xs focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || exceedsBalance}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? 'Sending...' : 'Send Money'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
