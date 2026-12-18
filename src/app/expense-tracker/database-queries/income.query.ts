import { Injectable, inject } from '@angular/core';

import { SupabaseService } from '../../common/services/supabase.service';
import type { Account, Income } from '../models/database.types';

export interface CreateIncomeDTO {
  income_source: string;
  amount: number;
  income_date?: string;
  account_id: string;
  comments?: string | null;
  is_active?: boolean;
}

export interface UpdateIncomeDTO {
  income_source?: string;
  amount?: number;
  income_date?: string;
  account_id?: string;
  comments?: string | null;
  is_active?: boolean;
}

export interface IncomeFilterOptions {
  accountId?: string;
  onlyActive?: boolean;
}

export interface IncomeQueryResult<T> {
  data: T | null;
  error: string | null;
  warning?: string | null;
}

export interface IncomeQueryListResult<T> {
  data: T[];
  count: number;
  error: string | null;
}

@Injectable({
  providedIn: 'root',
})
export class IncomeQueryService {
  private readonly supabase = inject(SupabaseService);

  private getMonthDateBounds(year: number, month: number): { startDate: string; endDate: string } {
    const paddedMonth = String(month).padStart(2, '0');
    const startDate = `${year}-${paddedMonth}-01`;
    const lastDay = new Date(year, month, 0).getDate();
    const endDate = `${year}-${paddedMonth}-${String(lastDay).padStart(2, '0')}`;
    return { startDate, endDate };
  }

  private async resolveCurrentUserId(): Promise<string | null> {
    const signalUser = this.supabase.currentUser();
    if (signalUser?.id) return signalUser.id;
    const {
      data: { user },
    } = await this.supabase.client.auth.getUser();
    return user?.id ?? null;
  }

  /**
   * Fetch incomes for a specific year and month (1-12, or 0 for all months in that year),
   * including related account details.
   */
  async getIncomesByMonth(
    year: number,
    month: number,
    options: IncomeFilterOptions = { onlyActive: true }
  ): Promise<IncomeQueryListResult<Income>> {
    const startDate =
      month === 0 ? `${year}-01-01` : this.getMonthDateBounds(year, month).startDate;
    const endDate =
      month === 0 ? `${year}-12-31` : this.getMonthDateBounds(year, month).endDate;

    try {
      let query = this.supabase.client
        .from('incomes')
        .select('*, accounts(account_name)')
        .gte('income_date', startDate)
        .lte('income_date', endDate)
        .order('income_date', { ascending: false });

      if (options.onlyActive) {
        query = query.or('is_active.is.null,is_active.eq.true');
      }

      if (options.accountId) {
        query = query.eq('account_id', options.accountId);
      }

      const { data, error } = await query;

      if (error) {
        let fallbackQuery = this.supabase.client
          .from('incomes')
          .select('*')
          .gte('income_date', startDate)
          .lte('income_date', endDate)
          .order('income_date', { ascending: false });

        if (options.onlyActive) {
          fallbackQuery = fallbackQuery.or('is_active.is.null,is_active.eq.true');
        }

        if (options.accountId) {
          fallbackQuery = fallbackQuery.eq('account_id', options.accountId);
        }

        const { data: fallbackData, error: fallbackError } = await fallbackQuery;

        if (fallbackError) {
          return { data: [], count: 0, error: fallbackError.message };
        }

        const list = (fallbackData as Income[]) || [];
        return { data: list, count: list.length, error: null };
      }

      const list = (data as Income[]) || [];
      return { data: list, count: list.length, error: null };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown database error occurred';
      return { data: [], count: 0, error: message };
    }
  }

  private async adjustAccountBalance(accountId: string, delta: number): Promise<string | null> {
    if (!accountId || !Number.isFinite(delta) || delta === 0) {
      return null;
    }

    const { data: accountRow, error: fetchError } = await this.supabase.client
      .from('accounts')
      .select('id, available_balance')
      .eq('id', accountId)
      .single();

    if (fetchError || !accountRow) {
      return fetchError?.message || 'Target account not found';
    }

    const currentBalance = Number(accountRow.available_balance || 0);
    const updatedBalance = Math.round((currentBalance + delta) * 100) / 100;
    const userId = await this.resolveCurrentUserId();

    const { error: updateError } = await this.supabase.client
      .from('accounts')
      .update({
        available_balance: updatedBalance,
        ...(userId ? { modified_by: userId } : {}),
      })
      .eq('id', accountId);

    if (updateError) {
      return updateError.message;
    }

    return null;
  }

  /**
   * Create a new income record in `public.incomes` and add its amount to the target account balance.
   */
  async createIncome(income: CreateIncomeDTO): Promise<IncomeQueryResult<Income>> {
    try {
      const userId = await this.resolveCurrentUserId();
      if (!userId) {
        return { data: null, error: 'You must be signed in to add an income.' };
      }

      const payload: Partial<Income> = {
        ...income,
        user_id: userId,
        is_active: income.is_active ?? true,
        created_by: userId,
        modified_by: userId,
      };

      const { data, error } = await this.supabase.client
        .from('incomes')
        .insert(payload)
        .select('*, accounts(account_name)')
        .single();

      if (error) {
        return { data: null, error: error.message };
      }

      const created = data as Income;
      const balanceError =
        created.is_active !== false
          ? await this.adjustAccountBalance(created.account_id, Number(created.amount || 0))
          : null;

      return { data: created, error: null, warning: balanceError };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to create income';
      return { data: null, error: message };
    }
  }

  /**
   * Update an existing income record by `income_id` and sync the difference to account balance(s).
   */
  async updateIncome(incomeId: string, updates: UpdateIncomeDTO): Promise<IncomeQueryResult<Income>> {
    try {
      const { data: existingRow } = await this.supabase.client
        .from('incomes')
        .select('income_id, account_id, amount, is_active')
        .eq('income_id', incomeId)
        .single();

      const userId = await this.resolveCurrentUserId();
      const payload: Partial<Income> = {
        ...updates,
        modified_at: new Date().toISOString(),
        ...(userId ? { modified_by: userId } : {}),
      };

      const { data, error } = await this.supabase.client
        .from('incomes')
        .update(payload)
        .eq('income_id', incomeId)
        .select('*, accounts(account_name)')
        .single();

      if (error) {
        return { data: null, error: error.message };
      }

      let balanceError: string | null = null;
      if (existingRow && existingRow.is_active !== false) {
        const oldAccountId = String(existingRow.account_id);
        const oldAmount = Number(existingRow.amount || 0);
        const newAccountId = updates.account_id ?? oldAccountId;
        const newAmount = updates.amount !== undefined ? Number(updates.amount) : oldAmount;

        if (oldAccountId === newAccountId) {
          const delta = newAmount - oldAmount;
          balanceError = await this.adjustAccountBalance(newAccountId, delta);
        } else {
          const revertErr = await this.adjustAccountBalance(oldAccountId, -oldAmount);
          const creditErr = await this.adjustAccountBalance(newAccountId, newAmount);
          balanceError = revertErr || creditErr;
        }
      }

      return { data: data as Income, error: null, warning: balanceError };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to update income';
      return { data: null, error: message };
    }
  }

  /**
   * Delete an income record by `income_id` (soft-delete by default) and deduct its amount from the account balance.
   */
  async deleteIncome(
    incomeId: string,
    softDelete: boolean = true
  ): Promise<{ success: boolean; error: string | null; warning?: string | null }> {
    try {
      const { data: existingRow } = await this.supabase.client
        .from('incomes')
        .select('income_id, account_id, amount, is_active')
        .eq('income_id', incomeId)
        .single();

      if (softDelete) {
        const userId = await this.resolveCurrentUserId();
        const { error } = await this.supabase.client
          .from('incomes')
          .update({
            is_active: false,
            modified_at: new Date().toISOString(),
            ...(userId ? { modified_by: userId } : {}),
          })
          .eq('income_id', incomeId);

        if (error) {
          return { success: false, error: error.message };
        }
      } else {
        const { error } = await this.supabase.client
          .from('incomes')
          .delete()
          .eq('income_id', incomeId);

        if (error) {
          return { success: false, error: error.message };
        }
      }

      let balanceError: string | null = null;
      if (existingRow && existingRow.is_active !== false) {
        balanceError = await this.adjustAccountBalance(
          String(existingRow.account_id),
          -Number(existingRow.amount || 0)
        );
      }

      return { success: true, error: null, warning: balanceError };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to delete income';
      return { success: false, error: message };
    }
  }

  /**
   * Fetch lightweight amount + date entries across an arbitrary date window for graphs
   */
  async getIncomeTrendEntries(
    startDate: string,
    endDate: string
  ): Promise<IncomeQueryListResult<{ amount: number; date: string }>> {
    try {
      const pageSize = 1000;
      const rows: { amount: number; date: string }[] = [];
      let offset = 0;

      while (true) {
        const { data, error } = await this.supabase.client
          .from('incomes')
          .select('amount, income_date')
          .gte('income_date', startDate)
          .lte('income_date', endDate)
          .or('is_active.is.null,is_active.eq.true')
          .order('income_date', { ascending: true })
          .range(offset, offset + pageSize - 1);

        if (error) {
          return { data: [], count: 0, error: error.message };
        }

        const batch = (data || []) as { amount: number; income_date: string }[];
        for (const item of batch) {
          rows.push({
            amount: Number(item.amount || 0),
            date: item.income_date,
          });
        }

        if (batch.length < pageSize) break;
        offset += pageSize;
      }

      return { data: rows, count: rows.length, error: null };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to load income trends';
      return { data: [], count: 0, error: message };
    }
  }

  /**
   * Get all active accounts for account dropdown & name resolution
   */
  async getAccounts(): Promise<IncomeQueryListResult<Account>> {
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
      const message = err instanceof Error ? err.message : 'Failed to load accounts';
      return { data: [], count: 0, error: message };
    }
  }
}
