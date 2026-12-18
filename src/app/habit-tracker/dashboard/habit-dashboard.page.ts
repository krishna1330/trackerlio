import { CommonModule } from '@angular/common';
import type { OnInit } from '@angular/core';
import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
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
  addOutline,
  alertCircleOutline,
  analyticsOutline,
  barChartOutline,
  calendarOutline,
  checkmarkCircleOutline,
  checkmarkOutline,
  chevronBackOutline,
  chevronForwardOutline,
  flameOutline,
  layersOutline,
  pulseOutline,
  statsChartOutline,
  trophyOutline,
  trendingDownOutline,
  trendingUpOutline,
} from 'ionicons/icons';

import { HeaderComponent } from '../../common/components/header/header.component';
import { PeriodSwipeDirective } from '../../common/directives/period-swipe.directive';
import { ToastService } from '../../common/services/toast.service';
import { HabitQueryService } from '../database-queries/habit.query';
import type { Habit, HabitSchedule } from '../models/habit.types';
import { addDaysToDateString, formatLocalDate } from '../models/habit.types';

export type HabitDashboardMode = 'week' | 'month' | 'year';
export type HabitInsightTab = 'consistency' | 'goals' | 'today';
export type ChartStyleMode = 'line' | 'bar';
export type HeatmapIntensityLevel = 'none' | 'zero' | 'l1' | 'l2' | 'l3' | 'l4';

export interface DailyHabitDetailItem {
  id: string;
  habitName: string;
  color: string;
  isCompleted: boolean;
  isTarget: boolean;
  loggedValue: number;
  targetValue: number;
  unit: string;
}

export interface HeatmapDayCell {
  dateStr: string;
  dayNum: string;
  shortWeekday: string;
  formattedDate: string;
  relativeLabel: string | null;
  scheduledCount: number;
  completedCount: number;
  ratePercent: number;
  level: HeatmapIntensityLevel;
  isToday: boolean;
  isSpacer: boolean;
  items: DailyHabitDetailItem[];
}

export interface HeatmapMonthCluster {
  key: string;
  label: string;
  yearLabel: string;
  columns: HeatmapDayCell[][];
}

export interface HeatmapTooltipState {
  cell: HeatmapDayCell;
  left: number;
  top: number;
  placeBelow: boolean;
}

export interface ConsistencyBar {
  key: string;
  label: string;
  showAxisLabel: boolean;
  fullLabel: string;
  scheduledCount: number;
  completedCount: number;
  loggedCount: number;
  ratePercent: number;
  heightPercent: number;
  isAllDone: boolean;
  isCurrent: boolean;
}

export interface TrendPlotPoint {
  bar: ConsistencyBar;
  x: number;
  y: number;
  hasData: boolean;
}

export interface TrendGraphModel {
  points: TrendPlotPoint[];
  linePath: string;
  areaPath: string;
  direction: 'up' | 'down' | 'steady' | 'neutral';
  deltaPercent: number;
  statusLabel: string;
  scheduledPointsCount: number;
}

export interface MiniWeekDot {
  dateStr: string;
  dayLetter: string;
  state: 'done' | 'pending' | 'missed' | 'none';
}

export interface HabitGoalDashboardRow {
  habit: Habit;
  doneCount: number;
  scheduledCount: number;
  targetDaysInPeriod: number;
  goalPercent: number;
  goalMet: boolean;
  avgTargetAchievement: number | null;
  miniWeekDots: MiniWeekDot[];
}

export interface TodayHabitStatusRow {
  habit: Habit;
  schedule: HabitSchedule | null;
  status: 'completed' | 'in_progress' | 'not_logged' | 'unscheduled';
  targetValue: number;
  loggedValue: number;
  progressPercent: number;
}

@Component({
  selector: 'app-habit-dashboard',
  templateUrl: './habit-dashboard.page.html',
  styleUrls: ['./habit-dashboard.page.scss'],
  imports: [
    CommonModule,
    HeaderComponent,
    PeriodSwipeDirective,
    IonContent,
    IonIcon,
    IonRefresher,
    IonRefresherContent,
    IonSpinner,
  ],
})
export class HabitDashboardPage implements OnInit, ViewWillEnter {
  private readonly habitQuery = inject(HabitQueryService);
  private readonly toastService = inject(ToastService);
  private readonly router = inject(Router);

  readonly todayDate = formatLocalDate(new Date());
  readonly periodMode = signal<HabitDashboardMode>('week');
  readonly anchorDate = signal<string>(this.todayDate);
  readonly activeTab = signal<HabitInsightTab>('consistency');
  readonly chartStyle = signal<ChartStyleMode>('line');
  readonly hoveredHeatmap = signal<HeatmapTooltipState | null>(null);
  readonly pinnedHeatmapDate = signal<string | null>(null);
  readonly activeBar = signal<ConsistencyBar | null>(null);

  readonly habits = signal<Habit[]>([]);
  readonly periodSchedules = signal<HabitSchedule[]>([]);
  readonly thisWeekSchedules = signal<HabitSchedule[]>([]);
  readonly loading = signal<boolean>(true);
  readonly errorMessage = signal<string | null>(null);

  readonly periodBounds = computed(() => {
    const mode = this.periodMode();
    const anchor = this.anchorDate();
    const [y, m, d] = anchor.split('-').map(Number);

    if (mode === 'week') {
      const bounds = this.getWeekBounds(anchor);
      return { ...bounds, daysInPeriod: 7 };
    }

    if (mode === 'year') {
      const end = new Date(y, (m || 1) - 1, d || 1);
      const start = new Date(y - 1, (m || 1) - 1, d || 1);
      const daysInPeriod =
        Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
      return {
        startDate: formatLocalDate(start),
        endDate: formatLocalDate(end),
        daysInPeriod,
      };
    }

    const start = new Date(y, (m || 1) - 1, 1);
    const end = new Date(y, m || 1, 0);
    return {
      startDate: formatLocalDate(start),
      endDate: formatLocalDate(end),
      daysInPeriod: end.getDate(),
    };
  });

  readonly periodLabel = computed(() => {
    const bounds = this.periodBounds();
    const mode = this.periodMode();

    if (mode === 'month') {
      const [y, m] = bounds.startDate.split('-').map(Number);
      return new Date(y, (m || 1) - 1, 1).toLocaleDateString('en-IN', {
        month: 'long',
        year: 'numeric',
      });
    }

    if (mode === 'year') {
      const fmtYear = (dateStr: string): string => {
        const [y, m, d] = dateStr.split('-').map(Number);
        return new Date(y, (m || 1) - 1, d || 1).toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        });
      };
      return `${fmtYear(bounds.startDate)} – ${fmtYear(bounds.endDate)}`;
    }

    const fmt = (dateStr: string): string => {
      const [y, m, d] = dateStr.split('-').map(Number);
      return new Date(y, (m || 1) - 1, d || 1).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
      });
    };
    return `${fmt(bounds.startDate)} – ${fmt(bounds.endDate)}`;
  });

  private readonly schedulesByDate = computed(() => {
    const map = new Map<string, HabitSchedule[]>();
    for (const s of this.periodSchedules()) {
      const existing = map.get(s.schedule_date);
      if (existing) {
        existing.push(s);
      } else {
        map.set(s.schedule_date, [s]);
      }
    }
    return map;
  });

  readonly totalScheduledInPeriod = computed(() => this.periodSchedules().length);

  readonly totalCompletedInPeriod = computed(
    () => this.periodSchedules().filter((s) => s.is_completed).length
  );

  readonly totalLoggedInPeriod = computed(
    () =>
      this.periodSchedules().filter(
        (s) => s.is_completed || Number(s.logged_value || 0) > 0
      ).length
  );

  readonly missedInPeriod = computed(() => {
    return this.periodSchedules().filter(
      (s) => !s.is_completed && s.schedule_date < this.todayDate
    ).length;
  });

  readonly consistencyRate = computed(() => {
    const total = this.totalScheduledInPeriod();
    if (total === 0) return 0;
    return Math.round((this.totalCompletedInPeriod() / total) * 100);
  });

  // SVG Ring (r = 15.91549430918954 -> circumference = 100)
  readonly ringDashArray = computed(() => {
    const pct = this.consistencyRate();
    return `${pct} ${100 - pct}`;
  });

  // Today's Snapshot
  readonly todaySchedules = computed(() =>
    this.thisWeekSchedules().filter((s) => s.schedule_date === this.todayDate)
  );

  readonly todayScheduledCount = computed(() => this.todaySchedules().length);

  readonly todayCompletedCount = computed(
    () => this.todaySchedules().filter((s) => s.is_completed).length
  );

  readonly todayLoggedCount = computed(
    () =>
      this.todaySchedules().filter(
        (s) => s.is_completed || Number(s.logged_value || 0) > 0
      ).length
  );

  readonly todayNotLoggedCount = computed(
    () => this.todayScheduledCount() - this.todayLoggedCount()
  );

  readonly todayCompletionPercent = computed(() => {
    const total = this.todayScheduledCount();
    return total > 0 ? Math.round((this.todayCompletedCount() / total) * 100) : 0;
  });

  // Average weekly frequency target across active habits
  readonly avgWeeklyGoalDays = computed(() => {
    const list = this.habits();
    if (list.length === 0) return 0;
    const sum = list.reduce((acc, h) => acc + Number(h.weekly_goal_days || 7), 0);
    return Math.round((sum / list.length) * 10) / 10;
  });

  // Chart buckets: 7 days (Week), daily days (Month), or monthly buckets (Year)
  readonly consistencyBars = computed<ConsistencyBar[]>(() => {
    const bounds = this.periodBounds();
    const mode = this.periodMode();
    const byDate = this.schedulesByDate();

    if (mode === 'week' || mode === 'month') {
      const bars: ConsistencyBar[] = [];
      let cursor = bounds.startDate;
      let index = 0;

      while (cursor <= bounds.endDate) {
        const dayRows = byDate.get(cursor) || [];
        const scheduledCount = dayRows.length;
        const completedCount = dayRows.filter((s) => s.is_completed).length;
        const loggedCount = dayRows.filter(
          (s) => s.is_completed || Number(s.logged_value || 0) > 0
        ).length;
        const ratePercent =
          scheduledCount > 0 ? Math.round((completedCount / scheduledCount) * 100) : 0;

        const [y, m, d] = cursor.split('-').map(Number);
        const dt = new Date(y, (m || 1) - 1, d || 1);

        const isMonth = mode === 'month';
        const showAxisLabel =
          !isMonth ||
          d === 1 ||
          d % 5 === 0 ||
          cursor === bounds.endDate;

        bars.push({
          key: cursor,
          label: isMonth
            ? String(d)
            : dt.toLocaleDateString('en-IN', { weekday: 'short' }),
          showAxisLabel,
          fullLabel: dt.toLocaleDateString('en-IN', {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
          }),
          scheduledCount,
          completedCount,
          loggedCount,
          ratePercent,
          heightPercent: scheduledCount === 0 ? 4 : Math.max(ratePercent, 10),
          isAllDone: scheduledCount > 0 && completedCount === scheduledCount,
          isCurrent: cursor === this.todayDate,
        });

        cursor = addDaysToDateString(cursor, 1);
        index += 1;
        if (index > 40) break;
      }

      return bars;
    }

    // Year mode: monthly buckets spanning from startDate's month to endDate's month
    const list = this.periodSchedules();
    const [startY, startM] = bounds.startDate.split('-').map(Number);
    const [endY, endM] = bounds.endDate.split('-').map(Number);
    const buckets: ConsistencyBar[] = [];

    let curY = startY;
    let curM = startM;

    while (curY < endY || (curY === endY && curM <= endM)) {
      const monthKey = `${curY}-${String(curM).padStart(2, '0')}`;
      const rows = list.filter(
        (s) =>
          s.schedule_date >= bounds.startDate &&
          s.schedule_date <= bounds.endDate &&
          s.schedule_date.startsWith(monthKey)
      );

      const scheduledCount = rows.length;
      const completedCount = rows.filter((s) => s.is_completed).length;
      const loggedCount = rows.filter(
        (s) => s.is_completed || Number(s.logged_value || 0) > 0
      ).length;
      const ratePercent =
        scheduledCount > 0 ? Math.round((completedCount / scheduledCount) * 100) : 0;

      const dt = new Date(curY, curM - 1, 1);
      const shortMonth = dt.toLocaleDateString('en-IN', { month: 'short' });
      const shortYear = String(curY).slice(2);

      buckets.push({
        key: monthKey,
        label: curM === 1 || buckets.length === 0 ? `${shortMonth} '${shortYear}` : shortMonth,
        showAxisLabel: true,
        fullLabel: dt.toLocaleDateString('en-IN', {
          month: 'long',
          year: 'numeric',
        }),
        scheduledCount,
        completedCount,
        loggedCount,
        ratePercent,
        heightPercent: scheduledCount === 0 ? 4 : Math.max(ratePercent, 10),
        isAllDone: scheduledCount > 0 && completedCount === scheduledCount,
        isCurrent: this.todayDate.startsWith(monthKey),
      });

      curM += 1;
      if (curM > 12) {
        curM = 1;
        curY += 1;
      }
      if (buckets.length > 14) break;
    }

    return buckets;
  });

  // Smooth SVG Trajectory Graph (Line + Area + Trend Direction)
  readonly trendGraphModel = computed<TrendGraphModel>(() => {
    const bars = this.consistencyBars();
    const minX = 28;
    const maxX = 576;
    const topY = 18;
    const bottomY = 148;
    const usableH = bottomY - topY;
    const count = bars.length;

    const points: TrendPlotPoint[] = bars.map((bar, idx) => {
      const x =
        count <= 1
          ? (minX + maxX) / 2
          : minX + (idx / (count - 1)) * (maxX - minX);
      const y = bottomY - (bar.ratePercent / 100) * usableH;
      return {
        bar,
        x: Math.round(x * 10) / 10,
        y: Math.round(y * 10) / 10,
        hasData: bar.scheduledCount > 0,
      };
    });

    const activePoints = points.filter((p) => p.hasData);
    let linePath = '';
    let areaPath = '';

    if (activePoints.length === 1) {
      const pt = activePoints[0];
      linePath = `M ${pt.x} ${pt.y} L ${pt.x} ${pt.y}`;
    } else if (activePoints.length >= 2) {
      linePath = this.buildSmoothSvgPath(activePoints, topY, bottomY);
      const first = activePoints[0];
      const last = activePoints[activePoints.length - 1];
      areaPath = `${linePath} L ${last.x} ${bottomY} L ${first.x} ${bottomY} Z`;
    }

    let direction: TrendGraphModel['direction'] = 'neutral';
    let deltaPercent = 0;
    let statusLabel = 'Building baseline';

    if (activePoints.length >= 2) {
      const splitIdx = Math.floor(activePoints.length / 2);
      const earlier = activePoints.slice(0, splitIdx);
      const recent = activePoints.slice(splitIdx);

      const avg = (arr: TrendPlotPoint[]): number =>
        arr.reduce((sum, p) => sum + p.bar.ratePercent, 0) / arr.length;

      const earlierAvg = avg(earlier);
      const recentAvg = avg(recent);
      deltaPercent = Math.round(recentAvg - earlierAvg);

      if (deltaPercent >= 5) {
        direction = 'up';
        statusLabel = `Trending Up +${deltaPercent}%`;
      } else if (deltaPercent <= -5) {
        direction = 'down';
        statusLabel = `Dipping ${deltaPercent}%`;
      } else {
        direction = 'steady';
        statusLabel = `Steady (${Math.round(recentAvg)}% avg)`;
      }
    } else if (activePoints.length === 1) {
      statusLabel = `${activePoints[0].bar.ratePercent}% logged`;
    }

    return {
      points,
      linePath,
      areaPath,
      direction,
      deltaPercent,
      statusLabel,
      scheduledPointsCount: activePoints.length,
    };
  });

  // LeetCode-style Activity Heatmap Cell Map across the selected window
  private readonly heatmapCellsByDate = computed<Map<string, HeatmapDayCell>>(() => {
    const bounds = this.periodBounds();
    const byDate = this.schedulesByDate();
    const habitsById = new Map<string, Habit>();
    for (const h of this.habits()) {
      habitsById.set(h.id, h);
    }

    const yesterdayStr = addDaysToDateString(this.todayDate, -1);
    const tomorrowStr = addDaysToDateString(this.todayDate, 1);
    const map = new Map<string, HeatmapDayCell>();

    let cursor = bounds.startDate;
    let safety = 0;

    while (cursor <= bounds.endDate && safety < 375) {
      const daySchedules = byDate.get(cursor) || [];
      const scheduledCount = daySchedules.length;
      const completedCount = daySchedules.filter((s) => s.is_completed).length;
      const ratePercent =
        scheduledCount > 0 ? Math.round((completedCount / scheduledCount) * 100) : 0;

      let level: HeatmapIntensityLevel = 'none';
      if (scheduledCount > 0) {
        if (ratePercent === 0) level = 'zero';
        else if (ratePercent < 40) level = 'l1';
        else if (ratePercent < 70) level = 'l2';
        else if (ratePercent < 100) level = 'l3';
        else level = 'l4';
      }

      const [y, m, d] = cursor.split('-').map(Number);
      const dt = new Date(y, (m || 1) - 1, d || 1);

      const relativeLabel =
        cursor === this.todayDate
          ? 'Today'
          : cursor === yesterdayStr
            ? 'Yesterday'
            : cursor === tomorrowStr
              ? 'Tomorrow'
              : null;

      const items: DailyHabitDetailItem[] = daySchedules.map((s) => {
        const hab = s.habit || habitsById.get(s.habit_id);
        return {
          id: s.id,
          habitName: hab?.habit_name || 'Habit',
          color: hab?.color || '#7c3aed',
          isCompleted: s.is_completed,
          isTarget: hab?.habit_type === 'target',
          loggedValue: Number(s.logged_value || 0),
          targetValue: Number(s.target_value ?? hab?.default_target_value ?? 0),
          unit: hab?.unit || '',
        };
      });

      map.set(cursor, {
        dateStr: cursor,
        dayNum: String(d),
        shortWeekday: dt.toLocaleDateString('en-IN', { weekday: 'short' }),
        formattedDate: dt.toLocaleDateString('en-IN', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        }),
        relativeLabel,
        scheduledCount,
        completedCount,
        ratePercent,
        level,
        isToday: cursor === this.todayDate,
        isSpacer: false,
        items,
      });

      cursor = addDaysToDateString(cursor, 1);
      safety += 1;
    }

    return map;
  });

  readonly weekHeatmapCells = computed<HeatmapDayCell[]>(() => {
    const map = this.heatmapCellsByDate();
    return Array.from(map.values());
  });

  readonly monthCalendarGrid = computed<{
    leadingSpacers: number[];
    cells: HeatmapDayCell[];
  }>(() => {
    const cells = Array.from(this.heatmapCellsByDate().values());
    if (cells.length === 0 || this.periodMode() !== 'month') {
      return { leadingSpacers: [], cells: [] };
    }
    const [y, m, d] = cells[0].dateStr.split('-').map(Number);
    const firstWeekday = new Date(y, (m || 1) - 1, d || 1).getDay(); // 0=Sun..6=Sat
    return {
      leadingSpacers: Array.from({ length: firstWeekday }, (_, i) => i),
      cells,
    };
  });

  // Month & Year clusters shaped identically to LeetCode's staggered Sun–Sat contribution grid
  readonly heatmapMonthClusters = computed<HeatmapMonthCluster[]>(() => {
    const bounds = this.periodBounds();
    const cellMap = this.heatmapCellsByDate();
    const [startY, startM] = bounds.startDate.split('-').map(Number);
    const [endY, endM] = bounds.endDate.split('-').map(Number);
    const clusters: HeatmapMonthCluster[] = [];

    const makeSpacer = (key: string): HeatmapDayCell => ({
      dateStr: key,
      dayNum: '',
      shortWeekday: '',
      formattedDate: '',
      relativeLabel: null,
      scheduledCount: 0,
      completedCount: 0,
      ratePercent: 0,
      level: 'none',
      isToday: false,
      isSpacer: true,
      items: [],
    });

    let curY = startY;
    let curM = startM;

    while (curY < endY || (curY === endY && curM <= endM)) {
      const monthKey = `${curY}-${String(curM).padStart(2, '0')}`;
      const daysInMonth = new Date(curY, curM, 0).getDate();
      const columns: HeatmapDayCell[][] = [];
      let currentCol: HeatmapDayCell[] = [];

      for (let day = 1; day <= daysInMonth; day += 1) {
        const dateStr = `${monthKey}-${String(day).padStart(2, '0')}`;
        const cell = cellMap.get(dateStr);
        if (!cell) continue;

        const weekday = new Date(curY, curM - 1, day).getDay(); // 0=Sun..6=Sat

        if (currentCol.length === 0 && weekday > 0) {
          for (let pad = 0; pad < weekday; pad += 1) {
            currentCol.push(makeSpacer(`sp-${dateStr}-${pad}`));
          }
        }

        currentCol.push(cell);

        if (weekday === 6) {
          columns.push(currentCol);
          currentCol = [];
        }
      }

      if (currentCol.length > 0) {
        while (currentCol.length < 7) {
          currentCol.push(makeSpacer(`sp-end-${monthKey}-${currentCol.length}`));
        }
        columns.push(currentCol);
      }

      if (columns.length > 0) {
        const dt = new Date(curY, curM - 1, 1);
        clusters.push({
          key: monthKey,
          label: dt.toLocaleDateString('en-IN', { month: 'short' }),
          yearLabel: String(curY),
          columns,
        });
      }

      curM += 1;
      if (curM > 12) {
        curM = 1;
        curY += 1;
      }
      if (clusters.length > 14) break;
    }

    return clusters;
  });

  readonly heatmapStats = computed(() => {
    const cells = Array.from(this.heatmapCellsByDate().values());
    let totalCompletions = 0;
    let activeDays = 0;
    let maxStreak = 0;
    let currentStreak = 0;

    for (const c of cells) {
      totalCompletions += c.completedCount;
      if (c.completedCount > 0) {
        activeDays += 1;
        currentStreak += 1;
        if (currentStreak > maxStreak) maxStreak = currentStreak;
      } else {
        currentStreak = 0;
      }
    }

    return { totalCompletions, activeDays, maxStreak };
  });

  readonly inspectedHeatmapDay = computed<HeatmapDayCell | null>(() => {
    const map = this.heatmapCellsByDate();
    const pinnedKey = this.pinnedHeatmapDate();
    if (pinnedKey && map.has(pinnedKey)) {
      return map.get(pinnedKey) || null;
    }

    if (map.has(this.todayDate)) {
      return map.get(this.todayDate) || null;
    }

    const withData = Array.from(map.values()).filter((c) => c.scheduledCount > 0);
    return withData.length > 0 ? withData[withData.length - 1] : null;
  });

  // Habit Frequency & Period Achievement Breakdown
  readonly habitGoalRows = computed<HabitGoalDashboardRow[]>(() => {
    const mode = this.periodMode();
    const bounds = this.periodBounds();
    const periodList = this.periodSchedules();
    const currentWeekBounds = this.getWeekBounds(
      mode === 'week' ? this.anchorDate() : this.todayDate
    );
    const weekSource = mode === 'week' ? periodList : this.thisWeekSchedules();

    const miniDays: string[] = [];
    let c = currentWeekBounds.startDate;
    while (c <= currentWeekBounds.endDate) {
      miniDays.push(c);
      c = addDaysToDateString(c, 1);
    }

    return this.habits().map((habit) => {
      const habitPeriodRows = periodList.filter((s) => s.habit_id === habit.id);
      const scheduledCount = habitPeriodRows.length;
      const doneCount = habitPeriodRows.filter((s) => s.is_completed).length;

      const weeklyGoal = habit.weekly_goal_days || 7;
      const targetDaysInPeriod =
        mode === 'week'
          ? weeklyGoal
          : Math.min(
              bounds.daysInPeriod,
              Math.max(1, Math.round(weeklyGoal * (bounds.daysInPeriod / 7)))
            );

      const goalPercent =
        targetDaysInPeriod > 0
          ? Math.min(100, Math.round((doneCount / targetDaysInPeriod) * 100))
          : 0;

      let avgTargetAchievement: number | null = null;
      if (habit.habit_type === 'target' && scheduledCount > 0) {
        const pctSum = habitPeriodRows.reduce((acc, s) => {
          const target = Number(s.target_value ?? habit.default_target_value ?? 0);
          if (target <= 0) return acc + (s.is_completed ? 100 : 0);
          return acc + Math.min(100, (Number(s.logged_value || 0) / target) * 100);
        }, 0);
        avgTargetAchievement = Math.round(pctSum / scheduledCount);
      }

      const miniWeekDots: MiniWeekDot[] = miniDays.map((dateStr) => {
        const row = weekSource.find(
          (s) => s.habit_id === habit.id && s.schedule_date === dateStr
        );
        const [yr, mo, dy] = dateStr.split('-').map(Number);
        const dayLetter = new Date(yr, (mo || 1) - 1, dy || 1).toLocaleDateString(
          'en-IN',
          { weekday: 'narrow' }
        );

        if (!row) {
          return { dateStr, dayLetter, state: 'none' };
        }
        if (row.is_completed) {
          return { dateStr, dayLetter, state: 'done' };
        }
        return {
          dateStr,
          dayLetter,
          state: dateStr < this.todayDate ? 'missed' : 'pending',
        };
      });

      return {
        habit,
        doneCount,
        scheduledCount,
        targetDaysInPeriod,
        goalPercent,
        goalMet: doneCount >= targetDaysInPeriod,
        avgTargetAchievement,
        miniWeekDots,
      };
    });
  });

  readonly goalsMetCount = computed(
    () => this.habitGoalRows().filter((r) => r.goalMet).length
  );

  // Best consecutive completion streak inside the selected window
  readonly bestStreakDays = computed(() => {
    const periodList = this.periodSchedules();
    let best = 0;

    for (const habit of this.habits()) {
      const rows = periodList
        .filter((s) => s.habit_id === habit.id)
        .sort((a, b) => a.schedule_date.localeCompare(b.schedule_date));

      let run = 0;
      for (const r of rows) {
        if (r.is_completed) {
          run += 1;
          if (run > best) best = run;
        } else {
          run = 0;
        }
      }
    }

    return best;
  });

  // Today's Live Logging Checklist across ALL active habits
  readonly todayChecklistRows = computed<TodayHabitStatusRow[]>(() => {
    const todayMap = new Map<string, HabitSchedule>();
    for (const s of this.todaySchedules()) {
      todayMap.set(s.habit_id, s);
    }

    return this.habits().map((habit) => {
      const sched = todayMap.get(habit.id) || null;
      if (!sched) {
        return {
          habit,
          schedule: null,
          status: 'unscheduled',
          targetValue: Number(habit.default_target_value || 0),
          loggedValue: 0,
          progressPercent: 0,
        };
      }

      const targetValue = Number(sched.target_value ?? habit.default_target_value ?? 0);
      const loggedValue = Number(sched.logged_value || 0);
      const progressPercent =
        habit.habit_type === 'boolean'
          ? sched.is_completed
            ? 100
            : 0
          : targetValue > 0
            ? Math.min(100, Math.round((loggedValue / targetValue) * 100))
            : sched.is_completed
              ? 100
              : 0;

      const status: TodayHabitStatusRow['status'] = sched.is_completed
        ? 'completed'
        : loggedValue > 0
          ? 'in_progress'
          : 'not_logged';

      return {
        habit,
        schedule: sched,
        status,
        targetValue,
        loggedValue,
        progressPercent,
      };
    });
  });

  constructor() {
    addIcons({
      addOutline,
      alertCircleOutline,
      analyticsOutline,
      barChartOutline,
      calendarOutline,
      checkmarkCircleOutline,
      checkmarkOutline,
      chevronBackOutline,
      chevronForwardOutline,
      flameOutline,
      layersOutline,
      pulseOutline,
      statsChartOutline,
      trophyOutline,
      trendingDownOutline,
      trendingUpOutline,
    });
  }

  ngOnInit(): void {
    void this.loadDashboard();
  }

  ionViewWillEnter(): void {
    void this.loadDashboard();
  }

  async loadDashboard(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);

    const bounds = this.periodBounds();
    const thisWeek = this.getWeekBounds(this.todayDate);

    const [habRes, periodRes, weekRes] = await Promise.all([
      this.habitQuery.getHabits(true),
      this.habitQuery.getSchedulesInRange(bounds.startDate, bounds.endDate),
      this.habitQuery.getSchedulesInRange(thisWeek.startDate, thisWeek.endDate),
    ]);

    if (habRes.error) {
      this.errorMessage.set(habRes.error);
      this.habits.set([]);
    } else {
      this.habits.set(habRes.data);
    }

    if (periodRes.error) {
      this.errorMessage.set(periodRes.error);
      this.periodSchedules.set([]);
    } else {
      this.periodSchedules.set(periodRes.data);
    }

    if (!weekRes.error) {
      this.thisWeekSchedules.set(weekRes.data);
    }

    this.loading.set(false);
  }

  async handleRefresh(event: CustomEvent): Promise<void> {
    await this.loadDashboard();
    (event.target as HTMLIonRefresherElement).complete();
  }

  setPeriodMode(mode: HabitDashboardMode): void {
    if (this.periodMode() !== mode) {
      this.periodMode.set(mode);
      this.anchorDate.set(this.todayDate);
      this.activeBar.set(null);
      this.hoveredHeatmap.set(null);
      this.pinnedHeatmapDate.set(null);
      void this.loadDashboard();
    }
  }

  stepPeriod(delta: -1 | 1): void {
    this.activeBar.set(null);
    this.hoveredHeatmap.set(null);
    this.pinnedHeatmapDate.set(null);

    const mode = this.periodMode();
    if (mode === 'week') {
      this.anchorDate.set(addDaysToDateString(this.anchorDate(), delta * 7));
    } else if (mode === 'year') {
      const [y, m, d] = this.anchorDate().split('-').map(Number);
      const dt = new Date(y + delta, (m || 1) - 1, d || 1);
      this.anchorDate.set(formatLocalDate(dt));
    } else {
      const [y, m] = this.anchorDate().split('-').map(Number);
      const dt = new Date(y, (m || 1) - 1 + delta, 1);
      this.anchorDate.set(formatLocalDate(dt));
    }
    void this.loadDashboard();
  }

  setTab(tab: HabitInsightTab): void {
    this.activeTab.set(tab);
  }

  setChartStyle(style: ChartStyleMode): void {
    this.chartStyle.set(style);
  }

  onHeatmapHover(
    cell: HeatmapDayCell,
    event: MouseEvent | FocusEvent,
    stageEl: HTMLElement
  ): void {
    const target = event.currentTarget as HTMLElement | null;
    if (!target) return;

    const targetRect = target.getBoundingClientRect();
    const stageRect = stageEl.getBoundingClientRect();

    const rawCenter = targetRect.left - stageRect.left + targetRect.width / 2;
    const minHalf = Math.min(115, stageRect.width / 2 - 8);
    const maxCenter = Math.max(minHalf, stageRect.width - minHalf);
    const left = Math.max(minHalf, Math.min(maxCenter, rawCenter));

    const relTop = targetRect.top - stageRect.top;
    const placeBelow = relTop < 74;
    const top = placeBelow
      ? relTop + targetRect.height + 8
      : relTop - 8;

    this.hoveredHeatmap.set({ cell, left, top, placeBelow });
  }

  onHeatmapLeave(): void {
    this.hoveredHeatmap.set(null);
  }

  onHeatmapSelect(cell: HeatmapDayCell): void {
    this.pinnedHeatmapDate.update((curr) =>
      curr === cell.dateStr ? null : cell.dateStr
    );
  }

  onHoverBar(bar: ConsistencyBar | null): void {
    this.activeBar.set(bar);
  }

  toggleBarInspect(bar: ConsistencyBar): void {
    if (this.activeBar()?.key === bar.key) {
      this.activeBar.set(null);
    } else {
      this.activeBar.set(bar);
    }
  }

  async onToggleTodayRow(row: TodayHabitStatusRow): Promise<void> {
    if (!row.schedule) {
      await this.onAddHabitToToday(row.habit);
      return;
    }

    const nextDone = !row.schedule.is_completed;
    const nextLogged =
      row.habit.habit_type === 'target' && row.targetValue > 0
        ? nextDone
          ? Math.max(row.loggedValue, row.targetValue)
          : 0
        : row.loggedValue;

    const { error } = await this.habitQuery.updateScheduleProgress(row.schedule.id, {
      is_completed: nextDone,
      logged_value: nextLogged,
      completed_at: nextDone ? new Date().toISOString() : null,
    });

    if (error) {
      await this.toastService.show(`Error: ${error}`, 'danger');
      return;
    }

    await this.loadDashboard();
  }

  async onAddHabitToToday(habit: Habit): Promise<void> {
    const { error } = await this.habitQuery.scheduleHabitsForDate([
      {
        habit_id: habit.id,
        schedule_date: this.todayDate,
        target_value: habit.habit_type === 'target' ? habit.default_target_value : null,
      },
    ]);

    if (error) {
      await this.toastService.show(`Error: ${error}`, 'danger');
      return;
    }

    await this.toastService.show(`Added "${habit.habit_name}" to Today!`, 'success');
    await this.loadDashboard();
  }

  goToDailyPlanner(): void {
    this.router.navigate(['/habit-tracker/daily']);
  }

  goToHabitLibrary(): void {
    this.router.navigate(['/habit-tracker/habits']);
  }

  goToProgressMatrix(): void {
    this.router.navigate(['/habit-tracker/progress']);
  }

  private buildSmoothSvgPath(
    pts: TrendPlotPoint[],
    minY: number,
    maxY: number
  ): string {
    if (pts.length === 0) return '';
    if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;

    let d = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i += 1) {
      const p0 = pts[i === 0 ? 0 : i - 1];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[i + 2 < pts.length ? i + 2 : i + 1];

      const clampY = (val: number): number =>
        Math.round(Math.min(maxY, Math.max(minY, val)) * 10) / 10;

      const cp1x = Math.round((p1.x + (p2.x - p0.x) / 6) * 10) / 10;
      const cp1y = clampY(p1.y + (p2.y - p0.y) / 6);
      const cp2x = Math.round((p2.x - (p3.x - p1.x) / 6) * 10) / 10;
      const cp2y = clampY(p2.y - (p3.y - p1.y) / 6);

      d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
    }

    return d;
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
