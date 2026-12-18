import { Router } from 'express';
import { requireAuth } from '../middleware/authMiddleware.js';

export function createTransactionRoutes(transactionController) {
  const router = Router();

  router.use(requireAuth);
  router.get('/', transactionController.listTransactions);

  return router;
}
