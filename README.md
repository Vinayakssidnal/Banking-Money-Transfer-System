# VaultFlow — Banking Money Transfer System

A production-grade full-stack web application for creating bank accounts, viewing account balances and transaction histories, and executing atomic money transfers between accounts.

## Tech Stack

- **Runtime & Backend:** Node.js (v24+), Express.js, JavaScript (ESM), Zod, Helmet
- **Database:** SQLite via Node.js built-in `node:sqlite` (`DatabaseSync`) with WAL mode and `BEGIN IMMEDIATE` atomic transactions
- **Frontend:** React 19, JavaScript/JSX, Vite, Tailwind CSS v4, Lucide Icons
- **Testing:** Node.js built-in test runner (`node --test`) + Supertest

## Core Features

1. **Create User Bank Accounts:** Create accounts with holder name and opening balance (recorded as an `INITIAL_DEPOSIT` ledger entry when > $0.00).
2. **View Balances & Transaction History:** Real-time KPI summary, per-account balance cards, and filterable transaction ledger.
3. **Transfer Money Between Accounts:** Instant atomic transfers with optional reference notes and quick-fill percentage helpers (`25%`, `50%`, `Max`).
4. **Overdraft Prevention:** Both client-side guards and server-side atomic balance checks (`422 INSUFFICIENT_FUNDS`) prevent transfers exceeding available balance.
5. **Live Ledger Updates:** Balances and the transaction history list update immediately after every transfer.

## Engineering Highlights

- **Integer-Cents Accounting:** All monetary values are stored and computed in integer cents (`balance_cents`, `amount_cents`) to eliminate IEEE-754 floating-point rounding errors.
- **ACID Transfers:** Transfers execute inside SQLite `BEGIN IMMEDIATE ... COMMIT` transactions with `CHECK (balance_cents >= 0)` database constraints, preventing race conditions and negative balances.
- **Single-Port Production Build:** In production, the Node.js Express server serves both `/api/*` endpoints and the compiled React SPA from `dist/client`.

---

## Setup & Running Locally

### Prerequisites
- **Node.js v22.5+ / v24+** (uses built-in `node:sqlite`)
- **npm 10+**

### 1. Install Dependencies
```bash
npm install
```

### 2. Run in Development Mode
Starts the Express API server (`http://localhost:3001`) and Vite dev server (`http://localhost:5173`) concurrently:
```bash
npm run dev
```
Open `http://localhost:5173` in your browser. On first launch, 3 sample accounts and 2 sample transfers are seeded automatically (`SEED_DEMO=false` disables seeding).

### 3. Run Tests
```bash
npm test
```

### 4. Production Build & Start
```bash
npm run build
npm start
```
The unified production server runs at `http://localhost:3001`.

---

## Sample Usage & Test Flow

### UI Walkthrough
1. Click **New Account** to create two accounts (e.g., `Priya Sharma` with `$1,000.00` and `Rohan Verma` with `$250.00`).
2. In **Transfer Money**, select `Priya Sharma` as **From Account**, `Rohan Verma` as **To Account**, enter `300.00`, and click **Send Transfer**.
   - Verify `Priya Sharma` drops to `$700.00`, `Rohan Verma` rises to `$550.00`, and the new transfer appears at the top of **Transaction History**.
3. Attempt to transfer `999.00` from `Priya Sharma` (exceeding `$700.00`):
   - Verify the transfer is blocked with an insufficient balance error and both balances remain unchanged.
4. Click any account card in **Bank Accounts** to filter the ledger to that account's debits and credits.

### API Smoke Test (`curl`)
```bash
# 1. Create two accounts
curl -s -X POST http://localhost:3001/api/accounts \
  -H "Content-Type: application/json" \
  -d '{"holderName":"Priya Sharma","initialBalance":1000}'

curl -s -X POST http://localhost:3001/api/accounts \
  -H "Content-Type: application/json" \
  -d '{"holderName":"Rohan Verma","initialBalance":250}'

# 2. Transfer $300 from account 1 to account 2
curl -s -X POST http://localhost:3001/api/transfers \
  -H "Content-Type: application/json" \
  -d '{"fromAccountId":1,"toAccountId":2,"amount":300,"description":"Invoice #101"}'

# 3. Attempt overdraft (returns HTTP 422 INSUFFICIENT_FUNDS)
curl -s -X POST http://localhost:3001/api/transfers \
  -H "Content-Type: application/json" \
  -d '{"fromAccountId":1,"toAccountId":2,"amount":5000}'
```

---

## API Reference

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Health check |
| `GET` | `/api/accounts` | List all bank accounts |
| `POST` | `/api/accounts` | Create a new bank account (`holderName`, `initialBalance`) |
| `GET` | `/api/accounts/:id` | Get account details and its transactions |
| `GET` | `/api/accounts/:id/transactions` | Get transaction history for an account |
| `GET` | `/api/transactions` | List all transactions (optional `?accountId=`) |
| `POST` | `/api/transfers` | Execute atomic transfer (`fromAccountId`, `toAccountId`, `amount`, `description?`) |

---

## Deployment

### Render / Railway (Node.js Service)
- **Build Command:** `npm install && npm run build`
- **Start Command:** `npm start`
- **Environment Variables:**
  - `PORT` (provided automatically by host, defaults to `3001`)
  - `DATABASE_PATH` (optional, e.g., `/var/data/bank.db` when using a persistent disk)

### Docker
```bash
docker build -t vaultflow-bank .
docker run -p 3001:3001 -v vaultflow_data:/app/data vaultflow-bank
```
