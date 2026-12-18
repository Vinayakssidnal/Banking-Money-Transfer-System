import { UnauthorizedError } from '../errors.js';
import { verifyToken } from '../utils/auth.js';

export function requireAuth(req, _res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next(new UnauthorizedError('Authentication required. Please log in.'));
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const payload = verifyToken(token);
  if (!payload || !payload.accountId) {
    next(new UnauthorizedError('Invalid or expired session token. Please log in again.'));
    return;
  }

  req.user = {
    accountId: payload.accountId,
    email: payload.email,
    holderName: payload.holderName,
  };
  next();
}
