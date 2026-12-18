export function createTransactionController(bankService) {
  return {
    listTransactions(req, res, next) {
      try {
        const direction =
          typeof req.query.direction === 'string' ? req.query.direction.toUpperCase() : undefined;
        const transactions = bankService.listTransactions(req.user.accountId, direction);
        res.json({ transactions });
      } catch (err) {
        next(err);
      }
    },
  };
}
