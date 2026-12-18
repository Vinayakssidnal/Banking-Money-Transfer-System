import { Router } from 'express';
import { requireAuth } from '../middleware/authMiddleware.js';

export function createAccountRoutes(accountController) {
  const router = Router();

  router.use(requireAuth);
  router.get('/me', accountController.getMyAccount);
  router.get('/recipients', accountController.listRecipients);

  return router;
}
