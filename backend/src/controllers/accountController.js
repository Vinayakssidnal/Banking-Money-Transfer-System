export function createAccountController(bankService) {
  return {
    getMyAccount(req, res, next) {
      try {
        const account = bankService.getAccountById(req.user.accountId);
        const transactions = bankService.listTransactions(req.user.accountId);
        res.json({ account, transactions });
      } catch (err) {
        next(err);
      }
    },

    listRecipients(req, res, next) {
      try {
        const recipients = bankService.listRecipients(req.user.accountId);
        res.json({ recipients });
      } catch (err) {
        next(err);
      }
    },
  };
}
