const TOKEN_KEY = 'vaultflow_token';
const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '';

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

async function requestJson(url, options = {}) {
  const token = getStoredToken();
  const headers = {
    'Content-Type': 'application/json',
    ...options.headers,
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${url}`, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message = data?.error?.message ?? `Request failed with status ${response.status}`;
    const code = data?.error?.code;
    throw new ApiError(message, response.status, code);
  }

  return data;
}

export async function login(email, password) {
  const data = await requestJson('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  setStoredToken(data.token);
  return data;
}

export async function registerAccount(payload) {
  const data = await requestJson('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  setStoredToken(data.token);
  return data;
}

export async function fetchMe() {
  return requestJson('/api/accounts/me');
}

export async function fetchRecipients() {
  const data = await requestJson('/api/accounts/recipients');
  return data.recipients;
}

export async function depositMoney(payload) {
  return requestJson('/api/deposits', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function transferMoney(payload) {
  return requestJson('/api/transfers', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function logout() {
  setStoredToken(null);
}
