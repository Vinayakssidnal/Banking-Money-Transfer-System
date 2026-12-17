export function createTransactionController(bankService) {
  return {
    listTransactions(req, res, next) {
      try {
        const transactions = bankService.listTransactions(req.user.accountId);
        res.json({ transactions });
      } catch (err) {
        next(err);
      }
    },
  };
}
