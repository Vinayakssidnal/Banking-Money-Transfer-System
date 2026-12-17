export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message = data?.error?.message ?? `Request failed with status ${response.status}`;
    const code = data?.error?.code;
    throw new ApiError(message, response.status, code);
  }

  return data;
}

export async function fetchAccounts() {
  const data = await requestJson('/api/accounts');
  return data.accounts;
}

export async function createAccount(holderName, initialBalance) {
  const data = await requestJson('/api/accounts', {
    method: 'POST',
    body: JSON.stringify({ holderName, initialBalance }),
  });
  return data.account;
}

export async function fetchTransactions(accountId) {
  const query = accountId !== undefined ? `?accountId=${accountId}` : '';
  const data = await requestJson(`/api/transactions${query}`);
  return data.transactions;
}

export async function transferMoney(payload) {
  return requestJson('/api/transfers', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
