import { z } from 'zod';
import { ValidationError } from '../errors.js';

const registerSchema = z.object({
  holderName: z.string().trim().min(2, 'Holder name must be at least 2 characters').max(100),
  email: z.string().trim().email('Please enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters').max(100),
  initialBalance: z.number().finite().min(0, 'Initial balance cannot be negative').optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export function createAuthController(bankService) {
  return {
    async register(req, res, next) {
      try {
        const parsed = registerSchema.safeParse(req.body);
        if (!parsed.success) {
          const message = parsed.error.errors.map((e) => e.message).join('; ');
          throw new ValidationError(message);
        }
        const result = await bankService.registerAccount(parsed.data);
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    },

    async login(req, res, next) {
      try {
        const parsed = loginSchema.safeParse(req.body);
        if (!parsed.success) {
          const message = parsed.error.errors.map((e) => e.message).join('; ');
          throw new ValidationError(message);
        }
        const result = await bankService.login(parsed.data);
        res.json(result);
      } catch (err) {
        next(err);
      }
    },

    async me(req, res, next) {
      try {
        const [account, transactions] = await Promise.all([
          bankService.getAccountById(req.user.accountId),
          bankService.listTransactions(req.user.accountId),
        ]);
        res.json({ account, transactions });
      } catch (err) {
        next(err);
      }
    },
  };
}
