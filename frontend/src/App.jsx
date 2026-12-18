import { useCallback, useEffect, useState } from 'react';
import { AuthPage } from './features/auth/AuthPage.jsx';
import { DashboardPage } from './features/dashboard/DashboardPage.jsx';
import { fetchMe, fetchRecipients, getStoredToken, logout } from './lib/api.js';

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

  function handleAccountUpdated(updatedAccount, updatedTransactions) {
    setAccount(updatedAccount);
    setTransactions(updatedTransactions);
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

  return (
    <DashboardPage
      account={account}
      transactions={transactions}
      recipients={recipients}
      error={error}
      onRefresh={() => void loadDashboard()}
      onLogout={handleLogout}
      onAccountUpdated={handleAccountUpdated}
    />
  );
}
