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
1. On the **Sign In** screen, use a **Quick Demo Login** button (`Alice`, `Bob`, or `Carol`, password `Password123!`) or switch to **Create Account** to register a new user with an opening balance.
2. On your dashboard, view your **Available Balance** and **Transaction History**.
3. In **Send Money**, choose a **Recipient Account** (e.g., `Bob Martinez`), enter `300.00`, and click **Send Transfer**.
   - Your balance updates immediately and the outgoing `DEBIT` appears at the top of **Transaction History**.
4. Attempt to transfer an amount exceeding your available balance:
   - The transfer is blocked with an insufficient balance error and your balance remains unchanged.
5. Click **Log Out** and sign in as the recipient (`Bob`) to verify the incoming `CREDIT` and updated balance.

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

# 2. Transfer $300 from Priya to Rohan (account 2)
curl -s -X POST http://localhost:3001/api/transfers \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"toAccountId":2,"amount":300,"description":"Invoice #101"}'

# 3. Attempt overdraft (returns HTTP 422 INSUFFICIENT_FUNDS)
curl -s -X POST http://localhost:3001/api/transfers \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"toAccountId":2,"amount":5000}'
```

---

## API Reference

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Health check |
| `POST` | `/api/auth/register` | Public | Register user & create bank account (`holderName`, `email`, `password`, `initialBalance`) |
| `POST` | `/api/auth/login` | Public | Sign in and receive Bearer token (`email`, `password`) |
| `GET` | `/api/auth/me` | Bearer | Get logged-in user's account & transactions |
| `GET` | `/api/accounts/me` | Bearer | Get logged-in user's account & transactions |
| `GET` | `/api/accounts/recipients` | Bearer | List other accounts available to receive transfers |
| `GET` | `/api/transactions` | Bearer | List logged-in user's transaction history |
| `POST` | `/api/transfers` | Bearer | Execute atomic transfer from logged-in user (`toAccountId`, `amount`, `description?`) |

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
