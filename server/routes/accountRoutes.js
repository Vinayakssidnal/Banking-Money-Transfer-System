import { Router } from 'express';

export function createAccountRoutes(accountController) {
  const router = Router();

  router.get('/', accountController.listAccounts);
  router.post('/', accountController.createAccount);
  router.get('/:id', accountController.getAccountById);
  router.get('/:id/transactions', accountController.getAccountTransactions);

  return router;
}
