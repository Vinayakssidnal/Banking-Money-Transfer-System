import { Router } from 'express';
import { requireAuth } from '../middleware/authMiddleware.js';

export function createDepositRoutes(depositController) {
  const router = Router();

  router.use(requireAuth);
  router.post('/', depositController.depositMoney);

  return router;
}
