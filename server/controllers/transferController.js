import { z } from 'zod';
import { ValidationError } from '../errors.js';

const transferSchema = z.object({
  fromAccountId: z.number().int().positive(),
  toAccountId: z.number().int().positive(),
  amount: z.number().finite().positive('Transfer amount must be greater than zero'),
  description: z.string().max(200).optional(),
});

export function createTransferController(bankService) {
  return {
    transferMoney(req, res, next) {
      try {
        const parsed = transferSchema.safeParse(req.body);
        if (!parsed.success) {
          const message = parsed.error.errors.map((e) => e.message).join('; ');
          throw new ValidationError(message);
        }
        const result = bankService.transferMoney(parsed.data);
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    },
  };
}
