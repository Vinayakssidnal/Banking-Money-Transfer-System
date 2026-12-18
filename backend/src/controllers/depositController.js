import { z } from 'zod';
import { ValidationError } from '../errors.js';

const depositSchema = z.object({
  amount: z.number().finite().positive('Deposit amount must be greater than zero'),
  description: z.string().max(200).optional(),
});

export function createDepositController(bankService) {
  return {
    async depositMoney(req, res, next) {
      try {
        const parsed = depositSchema.safeParse(req.body);
        if (!parsed.success) {
          const message = parsed.error.errors.map((e) => e.message).join('; ');
          throw new ValidationError(message);
        }
        const result = await bankService.depositMoney({
          accountId: req.user.accountId,
          amount: parsed.data.amount,
          description: parsed.data.description,
        });
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    },
  };
}
