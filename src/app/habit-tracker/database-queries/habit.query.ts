import { Injectable, inject } from '@angular/core';

import { SupabaseService } from '../../common/services/supabase.service';
import type { Habit, HabitSchedule, HabitType } from '../models/habit.types';

export interface CreateHabitDTO {
  habit_name: string;
  description?: string | null;
  habit_type: HabitType;
  default_target_value?: number | null;
  unit?: string | null;
  weekly_goal_days: number;
  color: string;
  is_active?: boolean;
}

export interface UpdateHabitDTO {
  habit_name?: string;
  description?: string | null;
  habit_type?: HabitType;
  default_target_value?: number | null;
  unit?: string | null;
  weekly_goal_days?: number;
  color?: string;
  is_active?: boolean;
}

export interface ScheduleHabitItemDTO {
  habit_id: string;
  schedule_date: string;
  target_value: number | null;
  notes?: string | null;
}

export interface UpdateScheduleProgressDTO {
  target_value?: number | null;
  logged_value?: number;
  is_completed?: boolean;
  completed_at?: string | null;
  notes?: string | null;
}

@Injectable({
  providedIn: 'root',
})
export class HabitQueryService {
  private readonly supabase = inject(SupabaseService);

  async getHabits(activeOnly = false): Promise<{ data: Habit[]; error: string | null }> {
    const userId = this.supabase.currentUser()?.id;
    if (!userId) return { data: [], error: 'Not authenticated' };

    let query = this.supabase.client
      .from('habits')
      .select('*')
      .eq('user_id', userId)
      .order('is_active', { ascending: false })
      .order('created_at', { ascending: true });

    if (activeOnly) {
      query = query.eq('is_active', true);
    }

    const { data, error } = await query;
    if (error) {
      return { data: [], error: error.message };
    }
    return { data: (data as Habit[]) || [], error: null };
  }

  async createHabit(
    dto: CreateHabitDTO
  ): Promise<{ data: Habit | null; error: string | null }> {
    const userId = this.supabase.currentUser()?.id;
    if (!userId) return { data: null, error: 'Not authenticated' };

    const isTarget = dto.habit_type === 'target';
    const { data, error } = await this.supabase.client
      .from('habits')
      .insert([
        {
          user_id: userId,
          habit_name: dto.habit_name.trim(),
          description: dto.description?.trim() || null,
          habit_type: dto.habit_type,
          default_target_value: isTarget ? Number(dto.default_target_value || 0) : null,
          unit: isTarget ? dto.unit?.trim() || null : null,
          weekly_goal_days: Math.min(7, Math.max(1, Number(dto.weekly_goal_days || 7))),
          color: dto.color || '#7c3aed',
          is_active: dto.is_active ?? true,
          created_by: userId,
          modified_by: userId,
        },
      ])
      .select()
      .single();

    if (error) {
      return { data: null, error: error.message };
    }
    return { data: data as Habit, error: null };
  }

  async updateHabit(
    id: string,
    updates: UpdateHabitDTO
  ): Promise<{ data: Habit | null; error: string | null }> {
    const userId = this.supabase.currentUser()?.id;
    if (!userId) return { data: null, error: 'Not authenticated' };

    const payload: Record<string, unknown> = {
      ...updates,
      modified_at: new Date().toISOString(),
      modified_by: userId,
    };

    if (updates.habit_type === 'boolean') {
      payload['default_target_value'] = null;
      payload['unit'] = null;
    }

    const { data, error } = await this.supabase.client
      .from('habits')
      .update(payload)
      .eq('id', id)
      .eq('user_id', userId)
      .select()
      .single();

    if (error) {
      return { data: null, error: error.message };
    }
    return { data: data as Habit, error: null };
  }

  async deleteHabit(id: string): Promise<{ success: boolean; error: string | null }> {
    const userId = this.supabase.currentUser()?.id;
    if (!userId) return { success: false, error: 'Not authenticated' };

    const { error } = await this.supabase.client
      .from('habits')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);

    if (error) {
      return { success: false, error: error.message };
    }
    return { success: true, error: null };
  }

  async getSchedulesByDate(
    scheduleDate: string
  ): Promise<{ data: HabitSchedule[]; error: string | null }> {
    const userId = this.supabase.currentUser()?.id;
    if (!userId) return { data: [], error: 'Not authenticated' };

    const { data, error } = await this.supabase.client
      .from('habit_schedules')
      .select('*, habit:habits(*)')
      .eq('user_id', userId)
      .eq('schedule_date', scheduleDate)
      .order('is_completed', { ascending: true })
      .order('created_at', { ascending: true });

    if (error) {
      return { data: [], error: error.message };
    }
    return { data: (data as HabitSchedule[]) || [], error: null };
  }

  async getSchedulesInRange(
    startDate: string,
    endDate: string
  ): Promise<{ data: HabitSchedule[]; error: string | null }> {
    const userId = this.supabase.currentUser()?.id;
    if (!userId) return { data: [], error: 'Not authenticated' };

    const pageSize = 1000;
    const allRows: HabitSchedule[] = [];
    let offset = 0;

    while (true) {
      const { data, error } = await this.supabase.client
        .from('habit_schedules')
        .select('*, habit:habits(*)')
        .eq('user_id', userId)
        .gte('schedule_date', startDate)
        .lte('schedule_date', endDate)
        .order('schedule_date', { ascending: true })
        .order('created_at', { ascending: true })
        .range(offset, offset + pageSize - 1);

      if (error) {
        return { data: [], error: error.message };
      }

      const batch = (data as HabitSchedule[]) || [];
      allRows.push(...batch);
      if (batch.length < pageSize) {
        break;
      }
      offset += pageSize;
    }

    return { data: allRows, error: null };
  }

  async scheduleHabitsForDate(
    items: ScheduleHabitItemDTO[]
  ): Promise<{ data: HabitSchedule[]; error: string | null }> {
    const userId = this.supabase.currentUser()?.id;
    if (!userId) return { data: [], error: 'Not authenticated' };
    if (items.length === 0) return { data: [], error: null };

    const nowIso = new Date().toISOString();
    const rows = items.map((item) => ({
      habit_id: item.habit_id,
      user_id: userId,
      schedule_date: item.schedule_date,
      target_value: item.target_value,
      logged_value: 0,
      is_completed: false,
      completed_at: null,
      notes: item.notes?.trim() || null,
      created_by: userId,
      modified_by: userId,
      modified_at: nowIso,
    }));

    const { data, error } = await this.supabase.client
      .from('habit_schedules')
      .upsert(rows, { onConflict: 'habit_id,schedule_date', ignoreDuplicates: true })
      .select('*, habit:habits(*)');

    if (error) {
      return { data: [], error: error.message };
    }
    return { data: (data as HabitSchedule[]) || [], error: null };
  }

  async updateScheduleProgress(
    scheduleId: string,
    updates: UpdateScheduleProgressDTO
  ): Promise<{ data: HabitSchedule | null; error: string | null }> {
    const userId = this.supabase.currentUser()?.id;
    if (!userId) return { data: null, error: 'Not authenticated' };

    const { data, error } = await this.supabase.client
      .from('habit_schedules')
      .update({
        ...updates,
        modified_at: new Date().toISOString(),
        modified_by: userId,
      })
      .eq('id', scheduleId)
      .eq('user_id', userId)
      .select('*, habit:habits(*)')
      .single();

    if (error) {
      return { data: null, error: error.message };
    }
    return { data: data as HabitSchedule, error: null };
  }

  async removeSchedule(
    scheduleId: string
  ): Promise<{ success: boolean; error: string | null }> {
    const userId = this.supabase.currentUser()?.id;
    if (!userId) return { success: false, error: 'Not authenticated' };

    const { error } = await this.supabase.client
      .from('habit_schedules')
      .delete()
      .eq('id', scheduleId)
      .eq('user_id', userId);

    if (error) {
      return { success: false, error: error.message };
    }
    return { success: true, error: null };
  }
}
