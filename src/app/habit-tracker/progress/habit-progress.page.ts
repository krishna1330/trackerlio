import { CommonModule } from '@angular/common';
import type { OnInit } from '@angular/core';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ViewWillEnter } from '@ionic/angular';
import {
  IonContent,
  IonIcon,
  IonRefresher,
  IonRefresherContent,
  IonSpinner,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  alertCircleOutline,
  calendarOutline,
  checkmarkOutline,
  chevronBackOutline,
  chevronForwardOutline,
  closeOutline,
  flameOutline,
  layersOutline,
  statsChartOutline,
  trophyOutline,
} from 'ionicons/icons';

import { HeaderComponent } from '../../common/components/header/header.component';
import { PeriodSwipeDirective } from '../../common/directives/period-swipe.directive';
import { ToastService } from '../../common/services/toast.service';
import { HabitQueryService } from '../database-queries/habit.query';
import type { Habit, HabitSchedule } from '../models/habit.types';
import { addDaysToDateString, formatLocalDate } from '../models/habit.types';

export type ProgressRangeMode = 'week' | 'twoWeeks' | 'month';

export interface MatrixDayColumn {
  dateStr: string;
  shortDay: string;
  singleLetterDay: string;
  dayNum: string;
  isToday: boolean;
  isPast: boolean;
}

export interface HabitMatrixCell {
  dateStr: string;
  shortDay: string;
  dayNum: string;
  isToday: boolean;
  status: 'none' | 'pending' | 'missed' | 'done';
  schedule: HabitSchedule | null;
  tooltip: string;
}

export interface HabitProgressRow {
  habit: Habit;
  cells: HabitMatrixCell[];
  doneCount: number;
  missedCount: number;
  pendingCount: number;
  scheduledCount: number;
  completionRate: number;
  doneBarPercent: number;
  missedBarPercent: number;
  periodGoalDays: number;
  goalProgressPercent: number;
  goalMet: boolean;
  streakInPeriod: number;
  avgTargetPercent: number | null;
}

const WEEKDAY_HEADERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const;

@Component({
  selector: 'app-habit-progress',
  templateUrl: './habit-progress.page.html',
  styleUrls: ['./habit-progress.page.scss'],
  imports: [
    CommonModule,
    RouterLink,
    HeaderComponent,
    PeriodSwipeDirective,
    IonContent,
    IonIcon,
    IonRefresher,
    IonRefresherContent,
    IonSpinner,
  ],
})
export class HabitProgressPage implements OnInit, ViewWillEnter {
  private readonly habitQuery = inject(HabitQueryService);
  private readonly toastService = inject(ToastService);

  readonly weekdayHeaders = WEEKDAY_HEADERS;
  readonly todayDate = formatLocalDate(new Date());
  readonly rangeMode = signal<ProgressRangeMode>('week');
  readonly anchorDate = signal<string>(this.todayDate);

  readonly habits = signal<Habit[]>([]);
  readonly schedules = signal<HabitSchedule[]>([]);
  readonly loading = signal<boolean>(true);
  readonly errorMessage = signal<string | null>(null);

  readonly dateBounds = computed(() => {
    const mode = this.rangeMode();
    const anchor = this.anchorDate();
    const [y, m, d] = anchor.split('-').map(Number);
    const base = new Date(y, (m || 1) - 1, d || 1);

    if (mode === 'week') {
      // Monday-based week
      const dayOfWeek = base.getDay();
      const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
      const start = new Date(base);
      start.setDate(base.getDate() + diffToMonday);
      const end = new Date(start);
      end.setDate(start.getDate() + 6);
      return { startDate: formatLocalDate(start), endDate: formatLocalDate(end) };
    }

    if (mode === 'twoWeeks') {
      const end = new Date(base);
      const start = new Date(base);
      start.setDate(base.getDate() - 13);
      return { startDate: formatLocalDate(start), endDate: formatLocalDate(end) };
    }

    // Full calendar month containing anchorDate
    const start = new Date(y, (m || 1) - 1, 1);
    const end = new Date(y, m || 1, 0);
    return { startDate: formatLocalDate(start), endDate: formatLocalDate(end) };
  });

  readonly dayColumns = computed<MatrixDayColumn[]>(() => {
    const { startDate, endDate } = this.dateBounds();
    const cols: MatrixDayColumn[] = [];
    let cursor = startDate;

    while (cursor <= endDate) {
      const [y, m, d] = cursor.split('-').map(Number);
      const dt = new Date(y, (m || 1) - 1, d || 1);
      const weekdayShort = dt.toLocaleDateString('en-IN', { weekday: 'short' });
      cols.push({
        dateStr: cursor,
        shortDay: weekdayShort.slice(0, 2),
        singleLetterDay: weekdayShort.slice(0, 1),
        dayNum: String(d),
        isToday: cursor === this.todayDate,
        isPast: cursor < this.todayDate,
      });
      cursor = addDaysToDateString(cursor, 1);
    }

    return cols;
  });

  /**
   * Empty grid spacer slots before the 1st of the month so Month mode aligns
   * accurately to a Monday-first 7-column calendar without horizontal overflow.
   */
  readonly leadingOffsetSlots = computed<number[]>(() => {
    if (this.rangeMode() !== 'month') {
      return [];
    }
    const { startDate } = this.dateBounds();
    const [y, m, d] = startDate.split('-').map(Number);
    const firstDay = new Date(y, (m || 1) - 1, d || 1).getDay();
    const mondayOffset = firstDay === 0 ? 6 : firstDay - 1;
    return Array.from({ length: mondayOffset }, (_, idx) => idx);
  });

  readonly rangeLabel = computed(() => {
    const { startDate, endDate } = this.dateBounds();
    if (this.rangeMode() === 'month') {
      const [y, m] = startDate.split('-').map(Number);
      return new Date(y, (m || 1) - 1, 1).toLocaleDateString('en-IN', {
        month: 'long',
        year: 'numeric',
      });
    }

    const fmt = (dateStr: string): string => {
      const [y, m, d] = dateStr.split('-').map(Number);
      return new Date(y, (m || 1) - 1, d || 1).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
      });
    };
    return `${fmt(startDate)} – ${fmt(endDate)}`;
  });

  readonly matrixRows = computed<HabitProgressRow[]>(() => {
    const cols = this.dayColumns();
    const mode = this.rangeMode();
    const totalDaysInWindow = Math.max(cols.length, 1);
    const schedList = this.schedules();
    const byKey = new Map<string, HabitSchedule>();

    for (const s of schedList) {
      byKey.set(`${s.habit_id}__${s.schedule_date}`, s);
    }

    return this.habits().map((habit) => {
      let doneCount = 0;
      let missedCount = 0;
      let pendingCount = 0;
      let scheduledCount = 0;
      let targetRatioSum = 0;
      let targetRatioDays = 0;

      const cells: HabitMatrixCell[] = cols.map((col) => {
        const sched = byKey.get(`${habit.id}__${col.dateStr}`) || null;
        if (!sched) {
          return {
            dateStr: col.dateStr,
            shortDay: col.shortDay,
            dayNum: col.dayNum,
            isToday: col.isToday,
            status: 'none',
            schedule: null,
            tooltip: `${habit.habit_name} • ${col.dateStr}: Not scheduled`,
          };
        }

        scheduledCount += 1;

        if (habit.habit_type === 'target') {
          const targetVal = Number(
            sched.target_value ?? habit.default_target_value ?? 0
          );
          if (targetVal > 0) {
            const pct = Math.min(
              100,
              Math.round((Number(sched.logged_value || 0) / targetVal) * 100)
            );
            targetRatioSum += pct;
            targetRatioDays += 1;
          }
        }

        if (sched.is_completed) {
          doneCount += 1;
          const targetTxt =
            habit.habit_type === 'target'
              ? ` (${sched.logged_value}/${sched.target_value ?? habit.default_target_value ?? 0} ${habit.unit || ''})`
              : '';
          return {
            dateStr: col.dateStr,
            shortDay: col.shortDay,
            dayNum: col.dayNum,
            isToday: col.isToday,
            status: 'done',
            schedule: sched,
            tooltip: `${habit.habit_name} • ${col.dateStr}: Completed${targetTxt}`,
          };
        }

        if (col.isPast) {
          missedCount += 1;
          return {
            dateStr: col.dateStr,
            shortDay: col.shortDay,
            dayNum: col.dayNum,
            isToday: col.isToday,
            status: 'missed',
            schedule: sched,
            tooltip: `${habit.habit_name} • ${col.dateStr}: Missed`,
          };
        }

        pendingCount += 1;
        return {
          dateStr: col.dateStr,
          shortDay: col.shortDay,
          dayNum: col.dayNum,
          isToday: col.isToday,
          status: 'pending',
          schedule: sched,
          tooltip: `${habit.habit_name} • ${col.dateStr}: Pending`,
        };
      });

      const completionRate =
        scheduledCount > 0 ? Math.round((doneCount / scheduledCount) * 100) : 0;

      const doneBarPercent =
        scheduledCount > 0 ? Math.round((doneCount / scheduledCount) * 100) : 0;
      const missedBarPercent =
        scheduledCount > 0
          ? Math.min(100 - doneBarPercent, Math.round((missedCount / scheduledCount) * 100))
          : 0;

      const weeklyGoal = Math.min(7, Math.max(1, habit.weekly_goal_days || 7));
      const periodGoalDays =
        mode === 'week'
          ? weeklyGoal
          : mode === 'twoWeeks'
            ? weeklyGoal * 2
            : Math.min(
                totalDaysInWindow,
                Math.max(1, Math.round(weeklyGoal * (totalDaysInWindow / 7)))
              );

      const goalProgressPercent = Math.min(
        100,
        Math.round((doneCount / Math.max(1, periodGoalDays)) * 100)
      );

      let streakInPeriod = 0;
      let currentStreak = 0;
      for (const cell of cells) {
        if (cell.status === 'done') {
          currentStreak += 1;
          if (currentStreak > streakInPeriod) {
            streakInPeriod = currentStreak;
          }
        } else if (cell.status === 'missed' || cell.status === 'pending') {
          currentStreak = 0;
        }
      }

      const avgTargetPercent =
        habit.habit_type === 'target' && targetRatioDays > 0
          ? Math.round(targetRatioSum / targetRatioDays)
          : null;

      return {
        habit,
        cells,
        doneCount,
        missedCount,
        pendingCount,
        scheduledCount,
        completionRate,
        doneBarPercent,
        missedBarPercent,
        periodGoalDays,
        goalProgressPercent,
        goalMet: doneCount >= periodGoalDays,
        streakInPeriod,
        avgTargetPercent,
      };
    });
  });

  readonly totalScheduledInRange = computed(() =>
    this.matrixRows().reduce((sum, r) => sum + r.scheduledCount, 0)
  );

  readonly totalDoneInRange = computed(() =>
    this.matrixRows().reduce((sum, r) => sum + r.doneCount, 0)
  );

  readonly overallCompletionRate = computed(() => {
    const total = this.totalScheduledInRange();
    return total > 0 ? Math.round((this.totalDoneInRange() / total) * 100) : 0;
  });

  readonly goalsMetCount = computed(
    () => this.matrixRows().filter((r) => r.goalMet).length
  );

  readonly bestStreakDays = computed(() =>
    this.matrixRows().reduce(
      (best, row) => Math.max(best, row.streakInPeriod),
      0
    )
  );

  constructor() {
    addIcons({
      alertCircleOutline,
      calendarOutline,
      checkmarkOutline,
      chevronBackOutline,
      chevronForwardOutline,
      closeOutline,
      flameOutline,
      layersOutline,
      statsChartOutline,
      trophyOutline,
    });
  }

  ngOnInit(): void {
    void this.loadProgress();
  }

  ionViewWillEnter(): void {
    void this.loadProgress();
  }

  async loadProgress(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);

    const { startDate, endDate } = this.dateBounds();
    const [habRes, schedRes] = await Promise.all([
      this.habitQuery.getHabits(true),
      this.habitQuery.getSchedulesInRange(startDate, endDate),
    ]);

    if (habRes.error) {
      this.errorMessage.set(habRes.error);
      this.habits.set([]);
    } else {
      this.habits.set(habRes.data);
    }

    if (schedRes.error) {
      this.errorMessage.set(schedRes.error);
      this.schedules.set([]);
    } else {
      this.schedules.set(schedRes.data);
    }

    this.loading.set(false);
  }

  async handleRefresh(event: CustomEvent): Promise<void> {
    await this.loadProgress();
    (event.target as HTMLIonRefresherElement).complete();
  }

  setRangeMode(mode: ProgressRangeMode): void {
    if (this.rangeMode() !== mode) {
      this.rangeMode.set(mode);
      this.anchorDate.set(this.todayDate);
      void this.loadProgress();
    }
  }

  stepRange(delta: -1 | 1): void {
    const mode = this.rangeMode();
    if (mode === 'month') {
      const [y, m] = this.anchorDate().split('-').map(Number);
      const dt = new Date(y, (m || 1) - 1 + delta, 1);
      this.anchorDate.set(formatLocalDate(dt));
    } else {
      const step = mode === 'week' ? 7 : 14;
      this.anchorDate.set(addDaysToDateString(this.anchorDate(), delta * step));
    }
    void this.loadProgress();
  }

  async onToggleCell(habit: Habit, cell: HabitMatrixCell): Promise<void> {
    if (!cell.schedule) return;

    const nextDone = !cell.schedule.is_completed;
    const target = Number(
      cell.schedule.target_value ?? habit.default_target_value ?? 0
    );
    const nextLogged =
      habit.habit_type === 'target' && target > 0
        ? nextDone
          ? Math.max(Number(cell.schedule.logged_value || 0), target)
          : 0
        : cell.schedule.logged_value;

    const { data, error } = await this.habitQuery.updateScheduleProgress(
      cell.schedule.id,
      {
        is_completed: nextDone,
        logged_value: nextLogged,
        completed_at: nextDone ? new Date().toISOString() : null,
      }
    );

    if (error) {
      await this.toastService.show(`Error: ${error}`, 'danger');
      return;
    }

    if (data) {
      this.schedules.update((list) =>
        list.map((s) => (s.id === data.id ? data : s))
      );
    }
  }
}
