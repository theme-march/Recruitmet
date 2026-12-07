/** The one list of payment methods offered everywhere a payment is recorded or edited. */
export const PAYMENT_METHODS = ["Cash at Office", "Bank Transfer / Deposit", "bKash / Nagad / MFS", "Bank Cheque", "Office Accounts"] as const;
export const DEFAULT_PAYMENT_METHOD = PAYMENT_METHODS[0];
