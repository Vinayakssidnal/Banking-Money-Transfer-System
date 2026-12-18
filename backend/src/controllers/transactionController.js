export function createTransactionController(bankService) {
  return {
    async listTransactions(req, res, next) {
      try {
        const direction =
          typeof req.query.direction === 'string' ? req.query.direction.toUpperCase() : undefined;
        const transactions = await bankService.listTransactions(req.user.accountId, direction);
        res.json({ transactions });
      } catch (err) {
        next(err);
      }
    },
  };
}
