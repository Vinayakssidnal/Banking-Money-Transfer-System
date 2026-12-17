import { Router } from 'express';
import { requireAuth } from '../middleware/authMiddleware.js';

export function createTransferRoutes(transferController) {
  const router = Router();

  router.use(requireAuth);
  router.post('/', transferController.transferMoney);

  return router;
}
