import { Injectable, inject } from '@angular/core';

import { SupabaseService } from '../../common/services/supabase.service';
import type { Expense, Category, Account } from '../models/database.types';

export interface CreateExpenseDTO {
  expense_name: string;
  amount: number;
  expense_date?: string;
  category_id: string;
  account_id: string;
  comments?: string | null;
  is_active?: boolean;
}

export interface UpdateExpenseDTO {
  expense_name?: string;
  amount?: number;
  expense_date?: string;
  category_id?: string;
  account_id?: string;
  comments?: string | null;
  is_active?: boolean;
}

export interface ExpenseFilterOptions {
  categoryId?: string;
  accountId?: string;
  onlyActive?: boolean;
}

export interface QueryResult<T> {
  data: T | null;
  error: string | null;
}

export interface QueryListResult<T> {
  data: T[];
  count: number;
  error: string | null;
}

export interface MonthlyExpenseSummary {
  total: number;
  count: number;
  average: number;
}

export interface RepeatMonthOption {
  value: number;
  label: string;
}

export interface RecurringExpenseResult {
  addedCount: number;
  skippedCount: number;
  error: string | null;
}

export const REPEAT_MONTH_OPTIONS: RepeatMonthOption[] = [
  { value: 0, label: 'No Repeat (One-time)' },
  { value: 1, label: 'Next 1 Month' },
  { value: 2, label: 'Next 2 Months' },
  { value: 3, label: 'Next 3 Months' },
  { value: 6, label: 'Next 6 Months' },
  { value: 9, label: 'Next 9 Months' },
  { value: 12, label: 'Next 12 Months' },
];

@Injectable({
  providedIn: 'root',
})
export class ExpenseQueryService {
  private readonly supabase = inject(SupabaseService);

  /**
   * Helper to compute start & end ISO dates for a given year & month (1-12)
   */
  private getMonthDateBounds(year: number, month: number): { startDate: string; endDate: string } {
    const paddedMonth = String(month).padStart(2, '0');
    const startDate = `${year}-${paddedMonth}-01`;
    const lastDay = new Date(year, month, 0).getDate();
    const endDate = `${year}-${paddedMonth}-${String(lastDay).padStart(2, '0')}`;
    return { startDate, endDate };
  }

  /**
   * Fetch expenses for a specific year and month (or entire year when month === 0),
   * including related category and account details.
   */
  async getExpensesByMonth(
    year: number,
    month: number,
    options: ExpenseFilterOptions = { onlyActive: true }
  ): Promise<QueryListResult<Expense>> {
    const startDate =
      month === 0 ? `${year}-01-01` : this.getMonthDateBounds(year, month).startDate;
    const endDate =
      month === 0 ? `${year}-12-31` : this.getMonthDateBounds(year, month).endDate;

    try {
      // Primary query: attempts to join categories and accounts tables
      let query = this.supabase.client
        .from('expenses')
        .select('*, categories(category_name), accounts(account_name)')
        .gte('expense_date', startDate)
        .lte('expense_date', endDate)
        .order('expense_date', { ascending: false });

      if (options.onlyActive) {
        query = query.or('is_active.is.null,is_active.eq.true');
      }

      if (options.categoryId) {
        query = query.eq('category_id', options.categoryId);
      }

      if (options.accountId) {
        query = query.eq('account_id', options.accountId);
      }

      const { data, error } = await query;

      if (error) {
        // Fallback: If joined table query encounters a relation naming mismatch, execute direct select
        let fallbackQuery = this.supabase.client
          .from('expenses')
          .select('*')
          .gte('expense_date', startDate)
          .lte('expense_date', endDate)
          .order('expense_date', { ascending: false });

        if (options.onlyActive) {
          fallbackQuery = fallbackQuery.or('is_active.is.null,is_active.eq.true');
        }

        if (options.categoryId) {
          fallbackQuery = fallbackQuery.eq('category_id', options.categoryId);
        }

        if (options.accountId) {
          fallbackQuery = fallbackQuery.eq('account_id', options.accountId);
        }

        const { data: fallbackData, error: fallbackError } = await fallbackQuery;

        if (fallbackError) {
          return { data: [], count: 0, error: fallbackError.message };
        }

        const list = (fallbackData as Expense[]) || [];
        return { data: list, count: list.length, error: null };
      }

      const list = (data as Expense[]) || [];
      return { data: list, count: list.length, error: null };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown database error occurred';
      return { data: [], count: 0, error: message };
    }
  }

  /**
   * Retrieve a single expense by ID
   */
  async getExpenseById(id: string): Promise<QueryResult<Expense>> {
    try {
      const { data, error } = await this.supabase.client
        .from('expenses')
        .select('*, categories(category_name), accounts(account_name)')
        .eq('id', id)
        .single();

      if (error) {
        return { data: null, error: error.message };
      }

      return { data: data as Expense, error: null };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to retrieve expense';
      return { data: null, error: message };
    }
  }

  /**
   * Add N months to a YYYY-MM-DD string, clamping the day to the target month's last valid day.
   */
  private addMonthsClamped(baseDateStr: string, monthsToAdd: number): string {
    const [yStr, mStr, dStr] = baseDateStr.split('-');
    const baseYear = Number(yStr);
    const baseMonthIndex = Number(mStr) - 1;
    const baseDay = Number(dStr);

    const totalMonths = baseYear * 12 + baseMonthIndex + monthsToAdd;
    const targetYear = Math.floor(totalMonths / 12);
    const targetMonthIndex = totalMonths % 12;
    const maxDayInMonth = new Date(targetYear, targetMonthIndex + 1, 0).getDate();
    const targetDay = Math.min(baseDay, maxDayInMonth);

    return `${targetYear}-${String(targetMonthIndex + 1).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`;
  }

  /**
   * Format today's local date as YYYY-MM-DD
   */
  private getTodayIsoDate(): string {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }

  /**
   * Fetch account name, available_balance, and credit card flag
   */
  private async getAccountBalanceInfo(
    accountId: string
  ): Promise<{ name: string; balance: number; isCreditCard: boolean; error: string | null }> {
    const { data, error } = await this.supabase.client
      .from('accounts')
      .select('id, account_name, available_balance, is_credit_card')
      .eq('id', accountId)
      .single();

    if (error || !data) {
      return {
        name: 'selected account',
        balance: 0,
        isCreditCard: false,
        error: error?.message || 'Selected account not found',
      };
    }

    return {
      name: String(data.account_name || 'selected account'),
      balance: Number(data.available_balance || 0),
      isCreditCard: Boolean(data.is_credit_card),
      error: null,
    };
  }

  private buildInsufficientBalanceMessage(accountName: string, availableBalance: number): string {
    const formatted = availableBalance.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return `Amount is not present in ${accountName} (Available: ₹${formatted}). Please add income or please change your account.`;
  }

  /**
   * Adjust an account's available_balance by delta (negative = deduct, positive = refund)
   */
  private async adjustAccountBalance(accountId: string, delta: number): Promise<string | null> {
    if (!accountId || !Number.isFinite(delta) || delta === 0) {
      return null;
    }

    const info = await this.getAccountBalanceInfo(accountId);
    if (info.error) {
      return info.error;
    }

    const updatedBalance = Math.round((info.balance + delta) * 100) / 100;
    const currentUser = this.supabase.currentUser();

    const { error: updateError } = await this.supabase.client
      .from('accounts')
      .update({
        available_balance: updatedBalance,
        modified_by: currentUser?.id,
      })
      .eq('id', accountId);

    if (updateError) {
      return updateError.message;
    }

    return null;
  }

  /**
   * Create a new expense record (blocks if selected account has insufficient balance and deducts amount)
   */
  async createExpense(expense: CreateExpenseDTO): Promise<QueryResult<Expense>> {
    try {
      const amount = Number(expense.amount || 0);
      const accountInfo = await this.getAccountBalanceInfo(expense.account_id);
      if (accountInfo.error) {
        return { data: null, error: accountInfo.error };
      }

      if (!accountInfo.isCreditCard && accountInfo.balance < amount) {
        return {
          data: null,
          error: this.buildInsufficientBalanceMessage(accountInfo.name, accountInfo.balance),
        };
      }

      const currentUser = this.supabase.currentUser();
      const payload: Partial<Expense> = {
        ...expense,
        is_active: expense.is_active ?? true,
        created_by: currentUser?.id,
        modified_by: currentUser?.id,
      };

      const { data, error } = await this.supabase.client
        .from('expenses')
        .insert(payload)
        .select('*, categories(category_name), accounts(account_name)')
        .single();

      if (error) {
        return { data: null, error: error.message };
      }

      const balanceError = await this.adjustAccountBalance(expense.account_id, -amount);
      if (balanceError) {
        return { data: data as Expense, error: balanceError };
      }

      return { data: data as Expense, error: null };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to create expense';
      return { data: null, error: message };
    }
  }

  /**
   * Create an expense for the base month plus the next `repeatMonths` months,
   * automatically skipping any target month that already contains an identical active expense.
   * Validates & deducts current/past due occurrences from the account balance.
   */
  async createRecurringExpenses(
    baseExpense: CreateExpenseDTO,
    repeatMonths: number
  ): Promise<RecurringExpenseResult> {
    try {
      const todayStr = this.getTodayIsoDate();
      const baseDate = baseExpense.expense_date || todayStr;

      const normalizedMonths = Math.min(Math.max(Math.floor(repeatMonths), 1), 120);
      const targetDates = Array.from({ length: normalizedMonths + 1 }, (_, i) =>
        this.addMonthsClamped(baseDate, i)
      );

      const firstDate = targetDates[0];
      const lastDate = targetDates[targetDates.length - 1];
      const [firstYear, firstMonth] = firstDate.split('-').map(Number);
      const [lastYear, lastMonth] = lastDate.split('-').map(Number);

      const { startDate } = this.getMonthDateBounds(firstYear, firstMonth);
      const { endDate } = this.getMonthDateBounds(lastYear, lastMonth);

      const { data: existingRows, error: fetchError } = await this.supabase.client
        .from('expenses')
        .select('expense_name, amount, expense_date, category_id, account_id')
        .gte('expense_date', startDate)
        .lte('expense_date', endDate)
        .eq('category_id', baseExpense.category_id)
        .eq('account_id', baseExpense.account_id)
        .or('is_active.is.null,is_active.eq.true');

      if (fetchError) {
        return { addedCount: 0, skippedCount: 0, error: fetchError.message };
      }

      const normalizedName = baseExpense.expense_name.trim().toLowerCase();
      const targetAmount = Number(baseExpense.amount);
      const existingMonthKeys = new Set<string>();

      for (const row of existingRows || []) {
        const rowName = String(row.expense_name || '')
          .trim()
          .toLowerCase();
        const rowAmount = Number(row.amount);
        const rowDate = String(row.expense_date || '');
        if (rowName === normalizedName && rowAmount === targetAmount && rowDate.length >= 7) {
          existingMonthKeys.add(rowDate.slice(0, 7));
        }
      }

      const datesToInsert = targetDates.filter((d) => !existingMonthKeys.has(d.slice(0, 7)));
      const skippedCount = targetDates.length - datesToInsert.length;

      if (datesToInsert.length === 0) {
        return { addedCount: 0, skippedCount, error: null };
      }

      const currentMonthKey = todayStr.slice(0, 7);
      const dueDates = datesToInsert.filter((d) => d.slice(0, 7) <= currentMonthKey);
      const dueTotal = targetAmount * dueDates.length;

      if (dueTotal > 0) {
        const accountInfo = await this.getAccountBalanceInfo(baseExpense.account_id);
        if (accountInfo.error) {
          return { addedCount: 0, skippedCount: 0, error: accountInfo.error };
        }
        if (!accountInfo.isCreditCard && accountInfo.balance < dueTotal) {
          return {
            addedCount: 0,
            skippedCount: 0,
            error: this.buildInsufficientBalanceMessage(accountInfo.name, accountInfo.balance),
          };
        }
      }

      const currentUser = this.supabase.currentUser();
      const payloads: Partial<Expense>[] = datesToInsert.map((dateStr) => ({
        ...baseExpense,
        expense_date: dateStr,
        is_active: baseExpense.is_active ?? true,
        created_by: currentUser?.id,
        modified_by: currentUser?.id,
      }));

      const { error: insertError } = await this.supabase.client.from('expenses').insert(payloads);

      if (insertError) {
        return { addedCount: 0, skippedCount: 0, error: insertError.message };
      }

      if (dueTotal > 0) {
        const balanceError = await this.adjustAccountBalance(baseExpense.account_id, -dueTotal);
        if (balanceError) {
          return { addedCount: payloads.length, skippedCount, error: balanceError };
        }
      }

      return { addedCount: payloads.length, skippedCount, error: null };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to create recurring expenses';
      return { addedCount: 0, skippedCount: 0, error: message };
    }
  }

  /**
   * Update an existing expense by ID, validating and syncing account balance changes
   */
  async updateExpense(id: string, updates: UpdateExpenseDTO): Promise<QueryResult<Expense>> {
    try {
      const { data: existingRow } = await this.supabase.client
        .from('expenses')
        .select('id, account_id, amount, is_active')
        .eq('id', id)
        .single();

      const oldAccountId = existingRow ? String(existingRow.account_id) : '';
      const oldAmount = existingRow ? Number(existingRow.amount || 0) : 0;
      const wasActive = existingRow ? existingRow.is_active !== false : false;
      const newAccountId = updates.account_id ?? oldAccountId;
      const newAmount = updates.amount !== undefined ? Number(updates.amount) : oldAmount;

      if (wasActive && newAccountId) {
        if (oldAccountId === newAccountId) {
          const extraNeeded = newAmount - oldAmount;
          if (extraNeeded > 0) {
            const accountInfo = await this.getAccountBalanceInfo(newAccountId);
            if (accountInfo.error) {
              return { data: null, error: accountInfo.error };
            }
            if (!accountInfo.isCreditCard && accountInfo.balance < extraNeeded) {
              return {
                data: null,
                error: this.buildInsufficientBalanceMessage(accountInfo.name, accountInfo.balance),
              };
            }
          }
        } else {
          const newAccountInfo = await this.getAccountBalanceInfo(newAccountId);
          if (newAccountInfo.error) {
            return { data: null, error: newAccountInfo.error };
          }
          if (!newAccountInfo.isCreditCard && newAccountInfo.balance < newAmount) {
            return {
              data: null,
              error: this.buildInsufficientBalanceMessage(newAccountInfo.name, newAccountInfo.balance),
            };
          }
        }
      }

      const currentUser = this.supabase.currentUser();
      const payload: Partial<Expense> = {
        ...updates,
        modified_by: currentUser?.id,
      };

      const { data, error } = await this.supabase.client
        .from('expenses')
        .update(payload)
        .eq('id', id)
        .select('*, categories(category_name), accounts(account_name)')
        .single();

      if (error) {
        return { data: null, error: error.message };
      }

      if (wasActive && newAccountId) {
        if (oldAccountId === newAccountId) {
          const delta = newAmount - oldAmount;
          if (delta !== 0) {
            await this.adjustAccountBalance(newAccountId, -delta);
          }
        } else {
          if (oldAccountId) {
            await this.adjustAccountBalance(oldAccountId, oldAmount);
          }
          await this.adjustAccountBalance(newAccountId, -newAmount);
        }
      }

      return { data: data as Expense, error: null };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to update expense';
      return { data: null, error: message };
    }
  }

  /**
   * Delete an expense (supports soft-delete by default or permanent removal) and refund account balance if due
   */
  async deleteExpense(id: string, softDelete: boolean = true): Promise<{ success: boolean; error: string | null }> {
    try {
      const { data: existingRow } = await this.supabase.client
        .from('expenses')
        .select('id, account_id, amount, expense_date, is_active')
        .eq('id', id)
        .single();

      if (softDelete) {
        const { error } = await this.supabase.client
          .from('expenses')
          .update({ is_active: false })
          .eq('id', id);

        if (error) {
          return { success: false, error: error.message };
        }
      } else {
        const { error } = await this.supabase.client
          .from('expenses')
          .delete()
          .eq('id', id);

        if (error) {
          return { success: false, error: error.message };
        }
      }

      const currentMonthKey = this.getTodayIsoDate().slice(0, 7);
      if (
        existingRow &&
        existingRow.is_active !== false &&
        existingRow.account_id &&
        String(existingRow.expense_date || '').slice(0, 7) <= currentMonthKey
      ) {
        await this.adjustAccountBalance(String(existingRow.account_id), Number(existingRow.amount || 0));
      }

      return { success: true, error: null };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to delete expense';
      return { success: false, error: message };
    }
  }

  /**
   * Fetch all expenses under a specific category
   */
  async getExpensesByCategory(categoryId: string): Promise<QueryListResult<Expense>> {
    try {
      const { data, error } = await this.supabase.client
        .from('expenses')
        .select('*, categories(category_name), accounts(account_name)')
        .eq('category_id', categoryId)
        .or('is_active.is.null,is_active.eq.true')
        .order('expense_date', { ascending: false });

      if (error) {
        const { data: fallbackData, error: fallbackError } = await this.supabase.client
          .from('expenses')
          .select('*')
          .eq('category_id', categoryId)
          .or('is_active.is.null,is_active.eq.true')
          .order('expense_date', { ascending: false });

        if (fallbackError) {
          return { data: [], count: 0, error: fallbackError.message };
        }
        const fallbackList = (fallbackData as Expense[]) || [];
        return { data: fallbackList, count: fallbackList.length, error: null };
      }

      const list = (data as Expense[]) || [];
      return { data: list, count: list.length, error: null };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to fetch expenses by category';
      return { data: [], count: 0, error: message };
    }
  }

  /**
   * Fetch all expenses paid via a specific account for a given year and month (month = 0 for all months in that year)
   */
  async getExpensesByAccount(
    accountId: string,
    year: number,
    month: number
  ): Promise<QueryListResult<Expense>> {
    const startDate =
      month === 0 ? `${year}-01-01` : this.getMonthDateBounds(year, month).startDate;
    const endDate =
      month === 0 ? `${year}-12-31` : this.getMonthDateBounds(year, month).endDate;

    try {
      const { data, error } = await this.supabase.client
        .from('expenses')
        .select('*, categories(category_name), accounts(account_name)')
        .eq('account_id', accountId)
        .gte('expense_date', startDate)
        .lte('expense_date', endDate)
        .or('is_active.is.null,is_active.eq.true')
        .order('expense_date', { ascending: false });

      if (error) {
        const { data: fallbackData, error: fallbackError } = await this.supabase.client
          .from('expenses')
          .select('*')
          .eq('account_id', accountId)
          .gte('expense_date', startDate)
          .lte('expense_date', endDate)
          .or('is_active.is.null,is_active.eq.true')
          .order('expense_date', { ascending: false });

        if (fallbackError) {
          return { data: [], count: 0, error: fallbackError.message };
        }
        const fallbackList = (fallbackData as Expense[]) || [];
        return { data: fallbackList, count: fallbackList.length, error: null };
      }

      const list = (data as Expense[]) || [];
      return { data: list, count: list.length, error: null };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to fetch expenses by account';
      return { data: [], count: 0, error: message };
    }
  }

  /**
   * Get all active categories for dropdowns/filters
   */
  async getCategories(): Promise<QueryListResult<Category>> {
    try {
      const { data, error } = await this.supabase.client
        .from('categories')
        .select('*')
        .or('is_active.is.null,is_active.eq.true')
        .order('category_name', { ascending: true });

      if (error) {
        return { data: [], count: 0, error: error.message };
      }

      const list = (data as Category[]) || [];
      return { data: list, count: list.length, error: null };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to fetch categories';
      return { data: [], count: 0, error: message };
    }
  }

  /**
   * Fetch lightweight amount + date entries across an arbitrary date window for graphs
   */
  async getExpenseTrendEntries(
    startDate: string,
    endDate: string
  ): Promise<QueryListResult<{ amount: number; date: string }>> {
    try {
      const pageSize = 1000;
      const rows: { amount: number; date: string }[] = [];
      let offset = 0;

      while (true) {
        const { data, error } = await this.supabase.client
          .from('expenses')
          .select('amount, expense_date')
          .gte('expense_date', startDate)
          .lte('expense_date', endDate)
          .or('is_active.is.null,is_active.eq.true')
          .order('expense_date', { ascending: true })
          .range(offset, offset + pageSize - 1);

        if (error) {
          return { data: [], count: 0, error: error.message };
        }

        const batch = (data || []) as { amount: number; expense_date: string }[];
        for (const item of batch) {
          rows.push({
            amount: Number(item.amount || 0),
            date: item.expense_date,
          });
        }

        if (batch.length < pageSize) break;
        offset += pageSize;
      }

      return { data: rows, count: rows.length, error: null };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to load expense trends';
      return { data: [], count: 0, error: message };
    }
  }

  /**
   * Get all active accounts for dropdowns/filters
   */
  async getAccounts(): Promise<QueryListResult<Account>> {
    try {
      const { data, error } = await this.supabase.client
        .from('accounts')
        .select('*')
        .or('is_active.is.null,is_active.eq.true')
        .order('account_name', { ascending: true });

      if (error) {
        return { data: [], count: 0, error: error.message };
      }

      const list = (data as Account[]) || [];
      return { data: list, count: list.length, error: null };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to fetch accounts';
      return { data: [], count: 0, error: message };
    }
  }
}
