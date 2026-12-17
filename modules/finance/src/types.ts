import type { BaseEntity } from "@life-os/kernel";

export const MODULE_ID = "finance";
export const ACCOUNT_ENTITY = "finance-account";
export const SAVINGS_ENTITY = "savings";
export const OBLIGATION_ENTITY = "obligation";
/** The built-in life area «الإدارة المالية الشخصية» (by id, never by name). */
export const MONEY_AREA = "money";

/**
 * Amounts are whole numbers of the currency's smallest unit (centimes for DZD):
 * no floating-point drift in sums. `toMinor`/`fromMinor` convert at the edges.
 */
export type Minor = number;

export type AccountKind = "cash" | "bank" | "wallet";
export const ACCOUNT_KIND_LABEL: Record<AccountKind, { label: string; icon: string }> = {
  cash: { label: "نقد", icon: "wallet" },
  bank: { label: "حساب بنكي", icon: "landmark" },
  wallet: { label: "محفظة إلكترونية", icon: "card" },
};

export interface Account extends BaseEntity {
  name: string;
  kind: AccountKind;
  /** balance when the account was added */
  opening: Minor;
  archived: boolean;
  order: number;
  note: string;
}

export type CategoryKind = "income" | "expense";
export interface Category extends BaseEntity {
  name: string;
  kind: CategoryKind;
  archived: boolean;
  order: number;
}

/**
 * One movement of money. Only `income` and `expense` are income/spending;
 * `transfer` (account → account), `saving` (account ↔ savings pot) and
 * `settlement` (money lent/borrowed/repaid) move money without counting as
 * either (ADR-0019).
 */
export type TxKind = "income" | "expense" | "transfer" | "saving" | "settlement";
export interface Transaction extends BaseEntity {
  kind: TxKind;
  amount: Minor;
  /** local day */
  date: string;
  /** income: the account credited; expense/transfer: the account debited; saving/settlement: the account side, if any */
  accountId: string | null;
  /** transfer only */
  toAccountId: string | null;
  /** income/expense only */
  categoryId: string | null;
  /** saving/settlement: "in" = money comes into the account, "out" = leaves it */
  direction: "in" | "out" | null;
  savingsId: string | null;
  obligationId: string | null;
  note: string;
}

export interface Budget extends BaseEntity {
  /** "YYYY-MM" */
  month: string;
  categoryId: string;
  amount: Minor;
}

/** A savings pot; its balance is the sum of its `saving` movements. Goals link to it. */
export interface Savings extends BaseEntity {
  name: string;
  target: Minor | null;
  archived: boolean;
  order: number;
  note: string;
}

/** lent = owed to me; borrowed = I owe */
export type ObligationDirection = "lent" | "borrowed";
export const OBLIGATION_LABEL: Record<ObligationDirection, string> = { lent: "مستحق لي", borrowed: "مستحق عليّ" };
export interface Obligation extends BaseEntity {
  direction: ObligationDirection;
  party: string;
  amount: Minor;
  /** local day it started */
  date: string;
  dueDate: string | null;
  note: string;
  /** closed by hand (forgiven, settled outside the app…); otherwise settled when payments reach the amount */
  closedAt: string | null;
}

export interface FinanceSettings {
  id: "settings";
  /** ISO 4217 code shown on amounts; changing it relabels, it does not convert */
  currency: string;
  areaId: string | null;
}

declare module "@life-os/kernel" {
  interface KernelEvents {
    "finance.transaction.recorded": { transactionId: string; kind: TxKind; amount: Minor; date: string };
  }
}
