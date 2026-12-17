import { z } from 'zod';
import { ValidationError } from '../errors.js';

const createAccountSchema = z.object({
  holderName: z.string().trim().min(2, 'Holder name must be at least 2 characters').max(100),
  initialBalance: z.number().finite().min(0, 'Initial balance cannot be negative'),
});

export function createAccountController(bankService) {
  return {
    listAccounts(_req, res, next) {
      try {
        const accounts = bankService.listAccounts();
        res.json({ accounts });
      } catch (err) {
        next(err);
      }
    },

    createAccount(req, res, next) {
      try {
        const parsed = createAccountSchema.safeParse(req.body);
        if (!parsed.success) {
          const message = parsed.error.errors.map((e) => e.message).join('; ');
          throw new ValidationError(message);
        }
        const account = bankService.createAccount(parsed.data);
        res.status(201).json({ account });
      } catch (err) {
        next(err);
      }
    },

    getAccountById(req, res, next) {
      try {
        const id = Number(req.params.id);
        const account = bankService.getAccountById(id);
        const transactions = bankService.listTransactions(id);
        res.json({ account, transactions });
      } catch (err) {
        next(err);
      }
    },

    getAccountTransactions(req, res, next) {
      try {
        const id = Number(req.params.id);
        const transactions = bankService.listTransactions(id);
        res.json({ transactions });
      } catch (err) {
        next(err);
      }
    },
  };
}
