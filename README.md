# VaultFlow — Banking Money Transfer System

A production-grade banking and money transfer web application built with **Node.js (v24) + Express.js**, **PostgreSQL 16 (`pg`)**, and **React 19 + Vite + Tailwind CSS**, engineered for atomic money transfers, deadlock-free `SELECT ... FOR UPDATE` locking, strict overdraft protection, and clean separation of `backend/` and `frontend/`.

---

## Features

- **User Authentication & Personal Bank Account:** Register (`/api/auth/register`) to automatically provision a 12-digit personal bank account with an optional opening deposit, or sign in (`/api/auth/login`) with `scrypt` password hashing and HMAC-signed Bearer tokens. Includes 1-click **Quick Demo Login** buttons (`Alice`, `Bob`, `Carol`, password `Password123!`).
- **Personal Dashboard:** Displays **Overall Balance** (with copyable 12-digit account number), **Monthly Spent** (current calendar month outgoing transfers), **Quick Actions** (**Add Money** and **Send Money** modals), and **Transaction History**.
- **Add Money (`POST /api/deposits`):** Credits the authenticated user's account atomically and records a `DEPOSIT` ledger entry with `balanceAfter`.
- **Send Money (`POST /api/transfers`):** Derives `fromAccountId` strictly from the authenticated user's token, resolves the recipient by **email or 12-digit account number**, blocks self-transfers (`400`) and overdrafts (`422 INSUFFICIENT_FUNDS`), and executes inside a PostgreSQL `BEGIN ... COMMIT` transaction with deterministic ascending-ID `SELECT ... FOR UPDATE` row locks.
- **Ledger Filtering & CSV Export:** Filter transaction history by direction (`ALL`, `DEPOSIT`, `CREDIT`, `DEBIT`) and export rows to CSV.

---

## Tech Stack & Architecture

| Layer | Technology |
|---|---|
| Frontend (`frontend/`) | React 19, Vite, JavaScript/JSX, Tailwind CSS v4, Lucide Icons |
| Backend (`backend/`) | Node.js 24, Express.js, JavaScript (ESM), `pg`, Zod, Helmet, CORS |
| Database | PostgreSQL 16 (`pg` connection pool, `BIGINT` integer-cents accounting, `CHECK` constraints, `SELECT ... FOR UPDATE` row locks) |
| Testing | Node.js built-in test runner (`node --test`) + Supertest |

```text
Banking-Money-Transfer-System/
├── backend/                     # Node.js + Express.js REST API & tests
│   ├── src/
│   │   ├── controllers/         # auth, account, deposit, transaction, transfer
│   │   ├── routes/              # Express Router modules
│   │   ├── services/            # BankService (atomic PostgreSQL transactions)
│   │   ├── middleware/          # requireAuth, errorHandler
│   │   ├── utils/               # scrypt password hashing & HMAC token utils
│   │   ├── app.js               # Express app factory
│   │   ├── db.js                # PostgreSQL pool & schema initialization
│   │   └── index.js             # Server entry point
│   ├── tests/bank.test.js       # Integration test suite
│   ├── Dockerfile
│   └── package.json
├── frontend/                    # React + Vite + Tailwind CSS SPA
│   ├── src/
│   │   ├── features/auth/       # Login & Register UI + Demo Quick Login
│   │   ├── features/dashboard/  # DashboardPage, AddMoneyDialog, SendMoneyDialog, TransactionList
│   │   └── lib/                 # API client & currency/date formatters
│   ├── Dockerfile
│   └── package.json
├── docker-compose.yml
├── render.yaml
└── package.json                 # Root workspace scripts
```

---

## Setup & Running Locally

### Prerequisites
- **Node.js v22.5+ / v24+**
- **PostgreSQL 16+** (local or via `docker compose up -d postgres`)
- **npm 10+**

### 1. Start PostgreSQL & Configure Environment
```bash
docker compose up -d postgres
```
Set `DATABASE_URL=postgresql://vaultflow:vaultflow@localhost:5432/vaultflow` (see `.env.example`).

### 2. Install Dependencies
```bash
npm run install:all
```

### 3. Migrate Existing SQLite Data (Optional)
If upgrading from an existing SQLite `bank.db`, migrate all accounts and transactions idempotently:
```bash
npm --prefix backend run migrate:sqlite -- --sqlite ./data/bank.db
```

### 2. Run in Development Mode
Starts both the Express API (`http://localhost:3001`) and Vite frontend (`http://localhost:5173`):
```bash
npm run dev
```
Open `http://localhost:5173` in your browser. On first launch, 3 demo accounts (`alice@vaultflow.dev`, `bob@vaultflow.dev`, `carol@vaultflow.dev`, password `Password123!`) and 2 sample transfers are seeded automatically (`SEED_DEMO=false` disables seeding).

### 3. Run Backend Tests
```bash
npm test
```

### 4. Production Build & Start
```bash
npm run build
npm start
```
The Express server serves both `/api/*` and the compiled `frontend/dist` SPA on `http://localhost:3001`.

---

## Sample Usage & Test Flow

### UI Walkthrough
1. On the **Sign In** screen, click **Alice** under Quick Demo Login (or switch to **Create Account** to register a new user).
2. On the dashboard, click **Send Money**, enter `bob@vaultflow.dev` (or click the **Bob Martinez** chip), enter `250.00`, and submit.
   - Your **Overall Balance** updates immediately and the outgoing `DEBIT` entry appears at the top of **Transaction History** with your updated `Bal:`.
3. Try sending an amount greater than your balance:
   - The transfer is blocked with an insufficient balance error and your balance stays unchanged.
4. Click **Add Money** to deposit funds into your account and see the `DEPOSIT` entry appear immediately.
5. Click **Log Out** and sign in as **Bob** to verify the incoming `CREDIT` and updated balance.

### API Smoke Test (`curl`)
```bash
# 1. Register two user accounts
ALICE=$(curl -s -X POST http://localhost:3001/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"holderName":"Priya Sharma","email":"priya@example.com","password":"Password123!","initialBalance":1000}')
TOKEN=$(node -e "console.log(JSON.parse(process.argv[1]).token)" "$ALICE")

curl -s -X POST http://localhost:3001/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"holderName":"Rohan Verma","email":"rohan@example.com","password":"Password123!","initialBalance":250}'

# 2. Transfer $300 from Priya to Rohan by email
curl -s -X POST http://localhost:3001/api/transfers \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"recipientIdentifier":"rohan@example.com","amount":300,"description":"Invoice #101"}'

# 3. Attempt overdraft (returns HTTP 422 INSUFFICIENT_FUNDS)
curl -s -X POST http://localhost:3001/api/transfers \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"recipientIdentifier":"rohan@example.com","amount":5000}'
```

---

## API Reference

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Health check |
| `POST` | `/api/auth/register` | Public | Register user & provision 12-digit bank account |
| `POST` | `/api/auth/login` | Public | Sign in and receive Bearer token |
| `GET` | `/api/auth/me` | Bearer | Get authenticated user's account & transactions |
| `GET` | `/api/accounts/me` | Bearer | Get authenticated user's account & transactions |
| `GET` | `/api/accounts/recipients` | Bearer | List other registered accounts for quick recipient lookup |
| `POST` | `/api/deposits` | Bearer | Add money to authenticated user's account |
| `GET` | `/api/transactions` | Bearer | List transactions (optional `?direction=DEPOSIT\|CREDIT\|DEBIT`) |
| `POST` | `/api/transfers` | Bearer | Atomic transfer (`recipientIdentifier` or `toAccountId`, `amount`, `description?`) |

---

## Security & Transactional Integrity

- **Password & Token Security:** `crypto.scryptSync` per-user salted password hashing, `crypto.timingSafeEqual` verification, and HMAC-SHA256 signed Bearer tokens with 24-hour expiration. In `NODE_ENV=production`, startup fails fast unless `JWT_SECRET` is set to a strong non-placeholder secret (`>= 16` chars).
- **Rate Limiting & Headers:** In-memory sliding-window rate limiter on `/api/auth/register` and `/api/auth/login` (`429 RATE_LIMIT_EXCEEDED`), Helmet security headers, and strict `CORS_ORIGIN` enforcement in production.
- **Deadlock-Free ACID Transfers:** `transferMoney` acquires a `pg` client, executes `BEGIN`, locks both accounts in ascending ID order (`SELECT ... FOR UPDATE`), validates balances, asserts `rowCount === 1` on both debit/credit updates, inserts the ledger record, and executes `COMMIT` (or `ROLLBACK` on any error).

---

## Repository & Deployment

- **GitHub Repository:** https://github.com/Vinayakssidnal/Banking-Money-Transfer-System
- **Live Application URL:** _Pending Render authorization/deploy (ready via `render.yaml`)_

### Render (uses `render.yaml`)
- **Build Command:** `npm run install:all && npm run build`
- **Start Command:** `npm start`
- **Environment Variables:** `NODE_ENV=production`, `DATABASE_URL` (from Render PostgreSQL), `PGSSL=true`, `SEED_DEMO=false`, `JWT_SECRET` (auto-generated), optional `CORS_ORIGIN`.

### Docker Compose
```bash
docker compose up --build
```
