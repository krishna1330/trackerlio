import { CommonModule } from '@angular/common';
import type { OnInit } from '@angular/core';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { ViewWillEnter } from '@ionic/angular';
import {
  IonContent,
  IonIcon,
  IonModal,
  IonRefresher,
  IonRefresherContent,
  IonSpinner,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  addOutline,
  alertCircleOutline,
  calendarOutline,
  checkmarkOutline,
  chevronBackOutline,
  chevronForwardOutline,
  closeOutline,
  copyOutline,
  layersOutline,
  removeOutline,
  sparklesOutline,
  statsChartOutline,
} from 'ionicons/icons';

import { HeaderComponent } from '../../common/components/header/header.component';
import { PeriodSwipeDirective } from '../../common/directives/period-swipe.directive';
import { ConfirmDialogService } from '../../common/services/confirm-dialog.service';
import { ToastService } from '../../common/services/toast.service';
import type { ScheduleHabitItemDTO } from '../database-queries/habit.query';
import { HabitQueryService } from '../database-queries/habit.query';
import type { Habit, HabitSchedule } from '../models/habit.types';
import { addDaysToDateString, formatLocalDate } from '../models/habit.types';

export interface PlanHabitOption {
  habit: Habit;
  alreadyScheduled: boolean;
  selected: boolean;
  targetValue: number | null;
}

@Component({
  selector: 'app-daily-habits',
  templateUrl: './daily-habits.page.html',
  styleUrls: ['./daily-habits.page.scss'],
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    HeaderComponent,
    PeriodSwipeDirective,
    IonContent,
    IonIcon,
    IonModal,
    IonRefresher,
    IonRefresherContent,
    IonSpinner,
  ],
})
export class DailyHabitsPage implements OnInit, ViewWillEnter {
  private readonly habitQuery = inject(HabitQueryService);
  private readonly toastService = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  readonly todayDate = formatLocalDate(new Date());
  readonly yesterdayDate = addDaysToDateString(this.todayDate, -1);
  readonly tomorrowDate = addDaysToDateString(this.todayDate, 1);

  readonly selectedDate = signal<string>(this.todayDate);
  readonly weekSchedules = signal<HabitSchedule[]>([]);
  readonly activeHabits = signal<Habit[]>([]);
  readonly loading = signal<boolean>(true);
  readonly errorMessage = signal<string | null>(null);
  readonly busyCopy = signal<boolean>(false);

  // Plan Day Modal State
  readonly isPlanModalOpen = signal<boolean>(false);
  readonly isSubmittingPlan = signal<boolean>(false);
  readonly planOptions = signal<PlanHabitOption[]>([]);

  readonly schedules = computed(() => {
    const targetDate = this.selectedDate();
    return this.weekSchedules().filter((s) => s.schedule_date === targetDate);
  });

  readonly weeklyDoneByHabit = computed(() => {
    const counts = new Map<string, number>();
    for (const row of this.weekSchedules()) {
      if (row.is_completed) {
        counts.set(row.habit_id, (counts.get(row.habit_id) || 0) + 1);
      }
    }
    return counts;
  });

  readonly selectedDateDisplay = computed(() => {
    const dStr = this.selectedDate();
    if (dStr === this.todayDate) return 'Today';
    if (dStr === this.yesterdayDate) return 'Yesterday';
    if (dStr === this.tomorrowDate) return 'Tomorrow';

    const [y, m, d] = dStr.split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1);
    return dt.toLocaleDateString('en-IN', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  });

  readonly selectedDateFullSub = computed(() => {
    const [y, m, d] = this.selectedDate().split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1);
    return dt.toLocaleDateString('en-IN', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  });

  readonly totalScheduled = computed(() => this.schedules().length);
  readonly completedCount = computed(
    () => this.schedules().filter((s) => s.is_completed).length
  );
  readonly pendingCount = computed(() => this.totalScheduled() - this.completedCount());
  readonly completionPercent = computed(() => {
    const total = this.totalScheduled();
    if (total === 0) return 0;
    return Math.round((this.completedCount() / total) * 100);
  });

  readonly selectedPlanCount = computed(
    () => this.planOptions().filter((o) => o.selected && !o.alreadyScheduled).length
  );

  constructor() {
    addIcons({
      addOutline,
      alertCircleOutline,
      calendarOutline,
      checkmarkOutline,
      chevronBackOutline,
      chevronForwardOutline,
      closeOutline,
      copyOutline,
      layersOutline,
      removeOutline,
      sparklesOutline,
      statsChartOutline,
    });
  }

  ngOnInit(): void {
    void this.loadDayData();
  }

  ionViewWillEnter(): void {
    void this.loadDayData();
  }

  async loadDayData(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);

    const { startDate, endDate } = this.getWeekBounds(this.selectedDate());
    const [schedRes, habRes] = await Promise.all([
      this.habitQuery.getSchedulesInRange(startDate, endDate),
      this.habitQuery.getHabits(true),
    ]);

    if (schedRes.error) {
      this.errorMessage.set(schedRes.error);
      this.weekSchedules.set([]);
    } else {
      this.weekSchedules.set(schedRes.data);
    }

    if (!habRes.error) {
      this.activeHabits.set(habRes.data);
    }

    this.loading.set(false);
  }

  async handleRefresh(event: CustomEvent): Promise<void> {
    await this.loadDayData();
    (event.target as HTMLIonRefresherElement).complete();
  }

  setDate(dateStr: string): void {
    if (dateStr && dateStr !== this.selectedDate()) {
      this.selectedDate.set(dateStr);
      void this.loadDayData();
    }
  }

  stepDate(deltaDays: number): void {
    this.selectedDate.set(addDaysToDateString(this.selectedDate(), deltaDays));
    void this.loadDayData();
  }

  getHabit(schedule: HabitSchedule): Habit | null {
    return schedule.habit || schedule.habits || null;
  }

  getTargetValue(schedule: HabitSchedule): number {
    const habit = this.getHabit(schedule);
    return Number(schedule.target_value ?? habit?.default_target_value ?? 0);
  }

  getWeeklyDoneCount(habitId: string): number {
    return this.weeklyDoneByHabit().get(habitId) || 0;
  }

  isWeeklyGoalMet(habit: Habit): boolean {
    return this.getWeeklyDoneCount(habit.id) >= (habit.weekly_goal_days || 7);
  }

  getStepDelta(schedule: HabitSchedule): number {
    const habit = this.getHabit(schedule);
    const target = this.getTargetValue(schedule);
    const unit = (habit?.unit || '').trim().toLowerCase();

    if (unit === 'l' || unit === 'liter' || unit === 'liters' || unit === 'ltr') {
      return 0.5;
    }
    if (target >= 1000) {
      return 500;
    }
    if (unit.includes('min') && target >= 15) {
      return 15;
    }
    if (target >= 100) {
      return 25;
    }
    if (target >= 10) {
      return 5;
    }
    return 1;
  }

  async onToggleComplete(schedule: HabitSchedule): Promise<void> {
    const habit = this.getHabit(schedule);
    const nextDone = !schedule.is_completed;
    const target = this.getTargetValue(schedule);

    let nextLogged = Number(schedule.logged_value || 0);
    if (habit?.habit_type === 'target' && target > 0) {
      nextLogged = nextDone ? Math.max(nextLogged, target) : 0;
    }

    const { data, error } = await this.habitQuery.updateScheduleProgress(schedule.id, {
      is_completed: nextDone,
      logged_value: nextLogged,
      completed_at: nextDone ? new Date().toISOString() : null,
    });

    if (error) {
      await this.toastService.show(`Error: ${error}`, 'danger');
      return;
    }

    if (data) {
      this.replaceScheduleRow(data);
    }
  }

  async onStepLoggedValue(schedule: HabitSchedule, direction: -1 | 1): Promise<void> {
    const step = this.getStepDelta(schedule);
    const target = this.getTargetValue(schedule);
    const currentLogged = Number(schedule.logged_value || 0);
    const nextLogged = Math.max(0, Math.round((currentLogged + direction * step) * 100) / 100);
    const nextDone = target > 0 ? nextLogged >= target : schedule.is_completed;

    const { data, error } = await this.habitQuery.updateScheduleProgress(schedule.id, {
      logged_value: nextLogged,
      is_completed: nextDone,
      completed_at: nextDone ? schedule.completed_at || new Date().toISOString() : null,
    });

    if (error) {
      await this.toastService.show(`Error: ${error}`, 'danger');
      return;
    }

    if (data) {
      this.replaceScheduleRow(data);
      if (nextDone && !schedule.is_completed) {
        const name = this.getHabit(schedule)?.habit_name || 'Habit';
        await this.toastService.show(`${name} goal completed!`, 'success');
      }
    }
  }

  async onInlineLoggedBlur(schedule: HabitSchedule, event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const raw = input.value.trim();
    const parsed = raw === '' ? 0 : Number(raw);

    if (Number.isNaN(parsed) || parsed < 0) {
      input.value = String(schedule.logged_value || 0);
      return;
    }

    const nextLogged = Math.round(parsed * 100) / 100;
    const currentLogged = Number(schedule.logged_value || 0);
    if (nextLogged === currentLogged) {
      return;
    }

    const target = this.getTargetValue(schedule);
    const nextDone = target > 0 ? nextLogged >= target : schedule.is_completed;

    const { data, error } = await this.habitQuery.updateScheduleProgress(schedule.id, {
      logged_value: nextLogged,
      is_completed: nextDone,
      completed_at: nextDone ? schedule.completed_at || new Date().toISOString() : null,
    });

    if (error) {
      input.value = String(currentLogged);
      await this.toastService.show(`Error: ${error}`, 'danger');
      return;
    }

    if (data) {
      this.replaceScheduleRow(data);
    }
  }

  async onInlineTargetBlur(schedule: HabitSchedule, event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const parsed = Number(input.value);
    const currentTarget = this.getTargetValue(schedule);

    if (Number.isNaN(parsed) || parsed <= 0) {
      input.value = String(currentTarget);
      await this.toastService.show('Target must be greater than 0.', 'warning');
      return;
    }

    const nextTarget = Math.round(parsed * 100) / 100;
    if (nextTarget === currentTarget) {
      return;
    }

    const logged = Number(schedule.logged_value || 0);
    const nextDone = logged >= nextTarget;

    const { data, error } = await this.habitQuery.updateScheduleProgress(schedule.id, {
      target_value: nextTarget,
      is_completed: nextDone,
      completed_at: nextDone ? schedule.completed_at || new Date().toISOString() : null,
    });

    if (error) {
      input.value = String(currentTarget);
      await this.toastService.show(`Error: ${error}`, 'danger');
      return;
    }

    if (data) {
      this.replaceScheduleRow(data);
      await this.toastService.show('Daily target updated!', 'success');
    }
  }

  onInlineKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      (event.target as HTMLInputElement).blur();
    }
  }

  async onRemoveFromDay(schedule: HabitSchedule): Promise<void> {
    const name = this.getHabit(schedule)?.habit_name || 'this habit';
    const confirmed = await this.confirmDialog.confirm({
      eyebrow: 'REMOVE FROM DAY',
      title: 'Remove Scheduled Habit?',
      message: `Remove "${name}" from ${this.selectedDateDisplay()}? Your master habit in the library stays untouched.`,
      confirmText: 'Remove',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!confirmed) return;

    const { success, error } = await this.habitQuery.removeSchedule(schedule.id);
    if (success) {
      this.weekSchedules.update((list) => list.filter((s) => s.id !== schedule.id));
      await this.toastService.show(`Removed "${name}" from day plan.`, 'success');
    } else {
      await this.toastService.show(`Error: ${error}`, 'danger');
    }
  }

  openPlanModal(): void {
    const scheduledIds = new Set(this.schedules().map((s) => s.habit_id));
    const options: PlanHabitOption[] = this.activeHabits().map((h) => ({
      habit: h,
      alreadyScheduled: scheduledIds.has(h.id),
      selected: false,
      targetValue: h.habit_type === 'target' ? h.default_target_value : null,
    }));

    this.planOptions.set(options);
    this.isPlanModalOpen.set(true);
  }

  closePlanModal(): void {
    this.isPlanModalOpen.set(false);
  }

  togglePlanOption(habitId: string): void {
    this.planOptions.update((opts) =>
      opts.map((opt) =>
        opt.habit.id === habitId && !opt.alreadyScheduled
          ? { ...opt, selected: !opt.selected }
          : opt
      )
    );
  }

  selectAllUnscheduled(): void {
    const hasUnselected = this.planOptions().some((o) => !o.alreadyScheduled && !o.selected);
    this.planOptions.update((opts) =>
      opts.map((o) => (o.alreadyScheduled ? o : { ...o, selected: hasUnselected }))
    );
  }

  async onSubmitPlan(): Promise<void> {
    const selected = this.planOptions().filter((o) => o.selected && !o.alreadyScheduled);
    if (selected.length === 0) {
      await this.toastService.show('Select at least one habit to schedule.', 'warning');
      return;
    }

    const items: ScheduleHabitItemDTO[] = selected.map((o) => ({
      habit_id: o.habit.id,
      schedule_date: this.selectedDate(),
      target_value:
        o.habit.habit_type === 'target'
          ? Number(o.targetValue ?? o.habit.default_target_value ?? 0)
          : null,
    }));

    this.isSubmittingPlan.set(true);
    const { error } = await this.habitQuery.scheduleHabitsForDate(items);
    this.isSubmittingPlan.set(false);

    if (error) {
      await this.toastService.show(`Error: ${error}`, 'danger');
      return;
    }

    await this.toastService.show(
      `Scheduled ${items.length} ${items.length === 1 ? 'habit' : 'habits'} for ${this.selectedDateDisplay()}!`,
      'success'
    );
    this.closePlanModal();
    await this.loadDayData();
  }

  async onCopyPreviousDayPlan(): Promise<void> {
    const prevDate = addDaysToDateString(this.selectedDate(), -1);
    this.busyCopy.set(true);

    const { data: prevRows, error: fetchError } =
      await this.habitQuery.getSchedulesByDate(prevDate);

    if (fetchError) {
      this.busyCopy.set(false);
      await this.toastService.show(`Error: ${fetchError}`, 'danger');
      return;
    }

    if (prevRows.length === 0) {
      this.busyCopy.set(false);
      await this.toastService.show('No habits were scheduled on the previous day.', 'warning');
      return;
    }

    const existingIds = new Set(this.schedules().map((s) => s.habit_id));
    const items: ScheduleHabitItemDTO[] = prevRows
      .filter((row) => !existingIds.has(row.habit_id))
      .map((row) => ({
        habit_id: row.habit_id,
        schedule_date: this.selectedDate(),
        target_value: row.target_value,
      }));

    if (items.length === 0) {
      this.busyCopy.set(false);
      await this.toastService.show(
        'All habits from the previous day are already scheduled!',
        'warning'
      );
      return;
    }

    const { error: saveError } = await this.habitQuery.scheduleHabitsForDate(items);
    this.busyCopy.set(false);

    if (saveError) {
      await this.toastService.show(`Error: ${saveError}`, 'danger');
      return;
    }

    await this.toastService.show(
      `Copied ${items.length} ${items.length === 1 ? 'habit' : 'habits'} to ${this.selectedDateDisplay()}!`,
      'success'
    );
    await this.loadDayData();
  }

  private replaceScheduleRow(updated: HabitSchedule): void {
    this.weekSchedules.update((list) =>
      list.map((item) => (item.id === updated.id ? updated : item))
    );
  }

  private getWeekBounds(dateStr: string): { startDate: string; endDate: string } {
    const [y, m, d] = dateStr.split('-').map(Number);
    const base = new Date(y, (m || 1) - 1, d || 1);
    const dayOfWeek = base.getDay();
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;

    const start = new Date(base);
    start.setDate(base.getDate() + diffToMonday);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);

    return {
      startDate: formatLocalDate(start),
      endDate: formatLocalDate(end),
    };
  }
}
