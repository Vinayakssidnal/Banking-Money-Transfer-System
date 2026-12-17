import { Router } from 'express';

export function createTransferRoutes(transferController) {
  const router = Router();

  router.post('/', transferController.transferMoney);

  return router;
}
