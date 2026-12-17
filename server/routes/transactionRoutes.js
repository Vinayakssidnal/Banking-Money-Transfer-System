import { Router } from 'express';

export function createTransactionRoutes(transactionController) {
  const router = Router();

  router.get('/', transactionController.listTransactions);

  return router;
}
