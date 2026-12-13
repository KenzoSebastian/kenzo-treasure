/**
 * ==============================================================================
 * Kenzo Treasury — Shared Transaction Types (Fase B9)
 * ==============================================================================
 */

import type { Transaction, NewTransaction, TransactionMethod } from "@/db/schema";

export type { Transaction, NewTransaction, TransactionMethod };

/** Hasil `createTransaction`. */
export type CreateTransactionResult = Transaction & {
  /**
   * Nama bulan tujuan bila transaksi dari perangkat (`clientId`) dipindah ke pos bernama
   * sama di siklus lain, karena siklus asalnya sudah berganti (audit No 25 dan U4).
   */
  relocatedToMonth?: string;
};

export interface TransactionItem {
  id: string;
  userId: string;
  categoryId: string;
  categoryName?: string;
  categoryIcon?: string | null;
  amount: number;
  date: string;
  description: string;
  method: TransactionMethod;
  isDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}
