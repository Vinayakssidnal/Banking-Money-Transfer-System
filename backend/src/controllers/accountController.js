export function createAccountController(bankService) {
  return {
    async getMyAccount(req, res, next) {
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

    async listRecipients(req, res, next) {
      try {
        const recipients = await bankService.listRecipients(req.user.accountId);
        res.json({ recipients });
      } catch (err) {
        next(err);
      }
    },
  };
}
