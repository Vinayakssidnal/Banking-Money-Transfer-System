export function createTransactionController(bankService) {
  return {
    listTransactions(req, res, next) {
      try {
        const accountIdParam = req.query.accountId;
        const accountId = accountIdParam !== undefined ? Number(accountIdParam) : undefined;
        const transactions = bankService.listTransactions(accountId);
        res.json({ transactions });
      } catch (err) {
        next(err);
      }
    },
  };
}
