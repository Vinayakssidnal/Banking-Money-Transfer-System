import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { createAccountController } from './controllers/accountController.js';
import { createAuthController } from './controllers/authController.js';
import { createDepositController } from './controllers/depositController.js';
import { createTransactionController } from './controllers/transactionController.js';
import { createTransferController } from './controllers/transferController.js';
import { createDatabase } from './db.js';
import { errorHandler } from './middleware/errorHandler.js';
import { createAccountRoutes } from './routes/accountRoutes.js';
import { createAuthRoutes } from './routes/authRoutes.js';
import { createDepositRoutes } from './routes/depositRoutes.js';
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
  const depositController = createDepositController(bankService);
  const transactionController = createTransactionController(bankService);
  const transferController = createTransferController(bankService);

  app.use('/api/auth', createAuthRoutes(authController));
  app.use('/api/accounts', createAccountRoutes(accountController));
  app.use('/api/deposits', createDepositRoutes(depositController));
  app.use('/api/transactions', createTransactionRoutes(transactionController));
  app.use('/api/transfers', createTransferRoutes(transferController));

  // Serve compiled frontend build when present (e.g. unified Render/Railway deployment)
  const frontendDistDir = path.resolve(process.cwd(), '..', 'frontend', 'dist');
  if (fs.existsSync(frontendDistDir)) {
    app.use(express.static(frontendDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        return next();
      }
      res.sendFile(path.join(frontendDistDir, 'index.html'));
    });
  }

  app.use(errorHandler);

  return {
    app,
    bankService,
    close: () => db.close(),
  };
}
