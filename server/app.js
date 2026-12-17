import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { createAccountController } from './controllers/accountController.js';
import { createAuthController } from './controllers/authController.js';
import { createTransactionController } from './controllers/transactionController.js';
import { createTransferController } from './controllers/transferController.js';
import { createDatabase } from './db.js';
import { errorHandler } from './middleware/errorHandler.js';
import { createAccountRoutes } from './routes/accountRoutes.js';
import { createAuthRoutes } from './routes/authRoutes.js';
import { createTransactionRoutes } from './routes/transactionRoutes.js';
import { createTransferRoutes } from './routes/transferRoutes.js';
import { BankService } from './services/bankService.js';

export function createApp(options = {}) {
  const db = createDatabase(options.dbPath);
  const bankService = new BankService(db);

  if (options.seedDemo) {
    bankService.seedDemoDataIfEmpty();
  }

  const app = express();
  app.use(
    helmet({
      contentSecurityPolicy: false,
    }),
  );
  app.use(cors());
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  const authController = createAuthController(bankService);
  const accountController = createAccountController(bankService);
  const transactionController = createTransactionController(bankService);
  const transferController = createTransferController(bankService);

  app.use('/api/auth', createAuthRoutes(authController));
  app.use('/api/accounts', createAccountRoutes(accountController));
  app.use('/api/transactions', createTransactionRoutes(transactionController));
  app.use('/api/transfers', createTransferRoutes(transferController));

  // Serve compiled Vite frontend in production
  const clientDistDir = path.join(process.cwd(), 'dist', 'client');
  if (fs.existsSync(clientDistDir)) {
    app.use(express.static(clientDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        return next();
      }
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  app.use(errorHandler);

  return {
    app,
    bankService,
    close: () => db.close(),
  };
}
