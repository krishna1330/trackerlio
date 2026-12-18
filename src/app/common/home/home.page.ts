import { CommonModule, DecimalPipe } from '@angular/common';
import type { OnInit } from '@angular/core';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import type { ViewWillEnter } from '@ionic/angular';
import { IonContent, IonIcon, IonSpinner } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  alertCircleOutline,
  analyticsOutline,
  arrowForwardOutline,
  checkmarkCircleOutline,
  checkmarkDoneOutline,
  chevronForwardOutline,
  eyeOffOutline,
  eyeOutline,
  lockClosedOutline,
  mailOutline,
  personOutline,
  pulseOutline,
  trendingDownOutline,
  trendingUpOutline,
  walletOutline,
} from 'ionicons/icons';

import { ExpenseQueryService } from '../../expense-tracker/database-queries/expense.query';
import { IncomeQueryService } from '../../expense-tracker/database-queries/income.query';
import { HabitQueryService } from '../../habit-tracker/database-queries/habit.query';
import type { HabitSchedule } from '../../habit-tracker/models/habit.types';
import { addDaysToDateString, formatLocalDate } from '../../habit-tracker/models/habit.types';
import { HeaderComponent } from '../components/header/header.component';
import { UserQueryService } from '../database-queries/user.query';
import { SupabaseService } from '../services/supabase.service';
import { ToastService } from '../services/toast.service';

export type HomeGraphHorizon = 'daily' | 'monthly' | 'yearly';

export interface FinanceBucketPoint {
  key: string;
  label: string;
  showAxisLabel: boolean;
  fullLabel: string;
  expenses: number;
  income: number;
  savings: number;
  dailyExpenseRaw?: number;
  x: number;
  expenseY: number;
  savingsY: number;
}

export interface FinanceChartModel {
  points: FinanceBucketPoint[];
  expenseLinePath: string;
  expenseAreaPath: string;
  savingsLinePath: string;
  savingsAreaPath: string;
  zeroY: number;
  hasNegativeSavings: boolean;
  yTicks: { y: number; label: string }[];
  totalExpenses: number;
  totalIncome: number;
  totalSavings: number;
  expenseTrendDirection: 'up' | 'down' | 'steady';
  expenseTrendLabel: string;
  savingsTrendDirection: 'up' | 'down' | 'steady';
  savingsTrendLabel: string;
}

export interface HabitConsistencyPoint {
  key: string;
  label: string;
  showAxisLabel: boolean;
  fullLabel: string;
  scheduledCount: number;
  completedCount: number;
  ratePercent: number;
  hasData: boolean;
  x: number;
  y: number;
  isCurrent: boolean;
}

export interface HabitConsistencyChartModel {
  points: HabitConsistencyPoint[];
  linePath: string;
  areaPath: string;
  overallRatePercent: number;
  totalCompleted: number;
  totalScheduled: number;
  trendDirection: 'up' | 'down' | 'steady' | 'neutral';
  trendLabel: string;
}

interface TrendEntry {
  amount: number;
  date: string;
}

@Component({
  selector: 'app-home',
  templateUrl: 'home.page.html',
  styleUrls: ['home.page.scss'],
  imports: [
    CommonModule,
    DecimalPipe,
    FormsModule,
    HeaderComponent,
    IonContent,
    IonSpinner,
    IonIcon,
  ],
})
export class HomePage implements OnInit, ViewWillEnter {
  readonly supabase = inject(SupabaseService);
  private readonly router = inject(Router);
  private readonly userQuery = inject(UserQueryService);
  private readonly toastService = inject(ToastService);
  private readonly expenseQuery = inject(ExpenseQueryService);
  private readonly incomeQuery = inject(IncomeQueryService);
  private readonly habitQuery = inject(HabitQueryService);

  // Auth State (Logged Out)
  readonly authMode = signal<'signin' | 'signup'>('signin');
  firstName = '';
  lastName = '';
  email = '';
  password = '';
  confirmPassword = '';
  showPassword = false;
  showConfirmPassword = false;
  readonly loadingAuth = signal<boolean>(false);
  readonly authMessage = signal<{ type: 'success' | 'error'; text: string } | null>(null);
  readonly authFieldErrors = signal<{
    firstName?: string;
    email?: string;
    password?: string;
    confirmPassword?: string;
  }>({});

  // Period Context
  private readonly now = new Date();
  readonly currentYear = this.now.getFullYear();
  readonly currentMonth = this.now.getMonth() + 1;
  readonly currentMonthLabel = this.now.toLocaleString('en-IN', {
    month: 'long',
    year: 'numeric',
  });
  readonly todayDate = formatLocalDate(this.now);
  readonly todayFullDateLabel = this.now.toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  // Main Graphs State
  readonly horizonMode = signal<HomeGraphHorizon>('monthly');
  readonly loadingOverview = signal<boolean>(true);
  readonly expenseEntries = signal<TrendEntry[]>([]);
  readonly incomeEntries = signal<TrendEntry[]>([]);
  readonly habitSchedules = signal<HabitSchedule[]>([]);

  readonly inspectedFinanceKey = signal<string | null>(null);
  readonly inspectedHabitKey = signal<string | null>(null);

  readonly greetingTitle = computed(() => {
    const hour = new Date().getHours();
    const prefix = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const profile = this.supabase.currentProfile();
    const user = this.supabase.currentUser();
    const name = (profile?.first_name || user?.user_metadata?.['first_name'] || '').trim();
    return name ? `${prefix}, ${name}` : prefix;
  });

  readonly horizonDateBounds = computed(() => {
    const mode = this.horizonMode();
    if (mode === 'daily') {
      const start = new Date(this.currentYear, this.currentMonth - 1, 1);
      const end = new Date(this.currentYear, this.currentMonth, 0);
      return {
        startDate: formatLocalDate(start),
        endDate: formatLocalDate(end),
        subtitle: this.currentMonthLabel,
      };
    }

    if (mode === 'monthly') {
      const start = new Date(this.currentYear, this.currentMonth - 12, 1);
      const end = new Date(this.currentYear, this.currentMonth, 0);
      return {
        startDate: formatLocalDate(start),
        endDate: formatLocalDate(end),
        subtitle: 'Last 12 Months',
      };
    }

    const start = new Date(this.currentYear - 4, 0, 1);
    const end = new Date(this.currentYear, 11, 31);
    return {
      startDate: formatLocalDate(start),
      endDate: formatLocalDate(end),
      subtitle: `${this.currentYear - 4} – ${this.currentYear}`,
    };
  });

  // -----------------------------------------------------------------
  // Finance Graph Model: Expenses vs Savings across Daily/Monthly/Yearly
  // -----------------------------------------------------------------
  readonly financeChartModel = computed<FinanceChartModel>(() => {
    const mode = this.horizonMode();
    const bounds = this.horizonDateBounds();
    const expenses = this.expenseEntries();
    const incomes = this.incomeEntries();

    const expByKey = new Map<string, number>();
    const incByKey = new Map<string, number>();

    const keyLen = mode === 'daily' ? 10 : mode === 'monthly' ? 7 : 4;
    for (const e of expenses) {
      const k = e.date.slice(0, keyLen);
      expByKey.set(k, (expByKey.get(k) || 0) + e.amount);
    }
    for (const inc of incomes) {
      const k = inc.date.slice(0, keyLen);
      incByKey.set(k, (incByKey.get(k) || 0) + inc.amount);
    }

    interface RawFinanceBucket {
      key: string;
      label: string;
      showAxisLabel: boolean;
      fullLabel: string;
      expenses: number;
      income: number;
      savings: number;
      dailyExpenseRaw?: number;
    }

    const rawBuckets: RawFinanceBucket[] = [];

    if (mode === 'daily') {
      // Plot Day 1 up to today (or end of month if no later dates) as cumulative MTD curves
      let cursor = bounds.startDate;
      const limitEnd = this.todayDate <= bounds.endDate ? this.todayDate : bounds.endDate;
      const totalDays =
        Math.max(
          1,
          Math.round(
            (new Date(limitEnd).getTime() - new Date(bounds.startDate).getTime()) / 86400000
          ) + 1
        );

      let runningExp = 0;
      let runningInc = 0;

      while (cursor <= limitEnd) {
        const dayExp = expByKey.get(cursor) || 0;
        const dayInc = incByKey.get(cursor) || 0;
        runningExp += dayExp;
        runningInc += dayInc;

        const [y, m, d] = cursor.split('-').map(Number);
        const dt = new Date(y, (m || 1) - 1, d || 1);
        const showAxisLabel =
          d === 1 || d % Math.max(1, Math.ceil(totalDays / 6)) === 0 || cursor === limitEnd;

        rawBuckets.push({
          key: cursor,
          label: String(d),
          showAxisLabel,
          fullLabel: dt.toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          }),
          expenses: runningExp,
          income: runningInc,
          savings: runningInc - runningExp,
          dailyExpenseRaw: dayExp,
        });

        cursor = addDaysToDateString(cursor, 1);
      }
    } else if (mode === 'monthly') {
      const [startY, startM] = bounds.startDate.split('-').map(Number);
      let curY = startY;
      let curM = startM;

      for (let i = 0; i < 12; i += 1) {
        const k = `${curY}-${String(curM).padStart(2, '0')}`;
        const exp = expByKey.get(k) || 0;
        const inc = incByKey.get(k) || 0;
        const dt = new Date(curY, curM - 1, 1);

        rawBuckets.push({
          key: k,
          label: dt.toLocaleDateString('en-IN', { month: 'short' }),
          showAxisLabel: i % 2 === 0 || i === 11,
          fullLabel: dt.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
          expenses: exp,
          income: inc,
          savings: inc - exp,
        });

        curM += 1;
        if (curM > 12) {
          curM = 1;
          curY += 1;
        }
      }
    } else {
      for (let yr = this.currentYear - 4; yr <= this.currentYear; yr += 1) {
        const k = String(yr);
        const exp = expByKey.get(k) || 0;
        const inc = incByKey.get(k) || 0;
        rawBuckets.push({
          key: k,
          label: k,
          showAxisLabel: true,
          fullLabel: `Year ${k}`,
          expenses: exp,
          income: inc,
          savings: inc - exp,
        });
      }
    }

    const totalExpenses = expenses.reduce((s, r) => s + r.amount, 0);
    const totalIncome = incomes.reduce((s, r) => s + r.amount, 0);
    const totalSavings = totalIncome - totalExpenses;

    const allVals = rawBuckets.flatMap((b) => [b.expenses, b.savings, 0]);
    const minVal = Math.min(...allVals);
    const maxVal = Math.max(100, ...allVals);
    const range = Math.max(100, maxVal - minVal);

    const minX = 56;
    const maxX = 580;
    const topY = 22;
    const bottomY = 182;
    const usableH = bottomY - topY;
    const toY = (val: number): number =>
      Math.round((bottomY - ((val - minVal) / range) * usableH) * 10) / 10;

    const count = rawBuckets.length;
    const points: FinanceBucketPoint[] = rawBuckets.map((b, idx) => {
      const x =
        count <= 1 ? (minX + maxX) / 2 : minX + (idx / (count - 1)) * (maxX - minX);
      return {
        ...b,
        x: Math.round(x * 10) / 10,
        expenseY: toY(b.expenses),
        savingsY: toY(b.savings),
      };
    });

    const expPts = points.map((p) => ({ x: p.x, y: p.expenseY }));
    const savPts = points.map((p) => ({ x: p.x, y: p.savingsY }));

    const expenseLinePath = this.buildSmoothCoordsPath(expPts, topY, bottomY);
    const savingsLinePath = this.buildSmoothCoordsPath(savPts, topY, bottomY);

    const zeroY = toY(0);
    const firstX = points[0]?.x ?? minX;
    const lastX = points[points.length - 1]?.x ?? maxX;

    const expenseAreaPath =
      points.length >= 2 ? `${expenseLinePath} L ${lastX} ${zeroY} L ${firstX} ${zeroY} Z` : '';
    const savingsAreaPath =
      points.length >= 2 ? `${savingsLinePath} L ${lastX} ${zeroY} L ${firstX} ${zeroY} Z` : '';

    const yTicks = [0, 0.33, 0.67, 1].map((frac) => {
      const val = maxVal - frac * range;
      return {
        y: Math.round((topY + frac * usableH) * 10) / 10,
        label: this.formatCompactCurrency(val),
      };
    });

    // Trend Directions (Expenses & Savings)
    let expenseTrendDirection: FinanceChartModel['expenseTrendDirection'] = 'steady';
    let expenseTrendLabel = 'Steady Spend';
    let savingsTrendDirection: FinanceChartModel['savingsTrendDirection'] =
      totalSavings > 0 ? 'up' : totalSavings < 0 ? 'down' : 'steady';
    let savingsTrendLabel =
      totalSavings >= 0
        ? `Saved ${this.formatCompactCurrency(totalSavings)}`
        : `Deficit ${this.formatCompactCurrency(totalSavings)}`;

    if (mode === 'daily') {
      if (points.length >= 2 && totalExpenses > 0) {
        const prev = points[Math.max(0, points.length - 4)].expenses;
        const curr = points[points.length - 1].expenses;
        if (curr > prev) {
          expenseTrendDirection = 'up';
          expenseTrendLabel = 'Spending Rising MTD';
        }
      }
      if (totalIncome > 0) {
        savingsTrendDirection = totalSavings >= 0 ? 'up' : 'down';
      }
    } else {
      const activeExp = points.filter((p) => p.expenses > 0 || p.income > 0);
      if (activeExp.length >= 2) {
        const mid = Math.floor(activeExp.length / 2);
        const earlyExp =
          activeExp.slice(0, mid).reduce((s, p) => s + p.expenses, 0) / Math.max(1, mid);
        const lateExp =
          activeExp.slice(mid).reduce((s, p) => s + p.expenses, 0) /
          Math.max(1, activeExp.length - mid);

        if (earlyExp > 0) {
          const pctDelta = Math.round(((lateExp - earlyExp) / earlyExp) * 100);
          if (pctDelta >= 8) {
            expenseTrendDirection = 'up';
            expenseTrendLabel = `Expenses ↑ +${pctDelta}%`;
          } else if (pctDelta <= -8) {
            expenseTrendDirection = 'down';
            expenseTrendLabel = `Expenses ↓ ${pctDelta}%`;
          } else {
            expenseTrendLabel = 'Expenses Steady';
          }
        } else if (lateExp > 0) {
          expenseTrendDirection = 'up';
          expenseTrendLabel = 'Expenses Rising';
        }

        const earlySav =
          activeExp.slice(0, mid).reduce((s, p) => s + p.savings, 0) / Math.max(1, mid);
        const lateSav =
          activeExp.slice(mid).reduce((s, p) => s + p.savings, 0) /
          Math.max(1, activeExp.length - mid);

        if (lateSav - earlySav >= 500) {
          savingsTrendDirection = 'up';
          savingsTrendLabel = 'Savings Increasing ↑';
        } else if (lateSav - earlySav <= -500) {
          savingsTrendDirection = 'down';
          savingsTrendLabel = 'Savings Declining ↓';
        } else {
          savingsTrendLabel =
            lateSav >= 0 ? 'Savings Steady —' : 'Savings Deficit ↓';
        }
      }
    }

    return {
      points,
      expenseLinePath,
      expenseAreaPath,
      savingsLinePath,
      savingsAreaPath,
      zeroY,
      hasNegativeSavings: minVal < 0,
      yTicks,
      totalExpenses,
      totalIncome,
      totalSavings,
      expenseTrendDirection,
      expenseTrendLabel,
      savingsTrendDirection,
      savingsTrendLabel,
    };
  });

  readonly activeFinancePoint = computed<FinanceBucketPoint | null>(() => {
    const model = this.financeChartModel();
    const key = this.inspectedFinanceKey();
    if (key) {
      const found = model.points.find((p) => p.key === key);
      if (found) return found;
    }
    return model.points.length > 0 ? model.points[model.points.length - 1] : null;
  });

  // -----------------------------------------------------------------
  // Habit Consistency Graph Model across Daily / Monthly / Yearly
  // -----------------------------------------------------------------
  readonly habitConsistencyModel = computed<HabitConsistencyChartModel>(() => {
    const mode = this.horizonMode();
    const bounds = this.horizonDateBounds();
    const list = this.habitSchedules();

    const byKey = new Map<string, HabitSchedule[]>();
    const keyLen = mode === 'daily' ? 10 : mode === 'monthly' ? 7 : 4;
    for (const s of list) {
      const k = s.schedule_date.slice(0, keyLen);
      const existing = byKey.get(k);
      if (existing) existing.push(s);
      else byKey.set(k, [s]);
    }

    interface RawHabitBucket {
      key: string;
      label: string;
      showAxisLabel: boolean;
      fullLabel: string;
      scheduledCount: number;
      completedCount: number;
      ratePercent: number;
      hasData: boolean;
      isCurrent: boolean;
    }

    const rawBuckets: RawHabitBucket[] = [];

    if (mode === 'daily') {
      let cursor = bounds.startDate;
      const limitEnd = this.todayDate <= bounds.endDate ? this.todayDate : bounds.endDate;
      const totalDays =
        Math.max(
          1,
          Math.round(
            (new Date(limitEnd).getTime() - new Date(bounds.startDate).getTime()) / 86400000
          ) + 1
        );

      while (cursor <= limitEnd) {
        const rows = byKey.get(cursor) || [];
        const scheduledCount = rows.length;
        const completedCount = rows.filter((r) => r.is_completed).length;
        const ratePercent =
          scheduledCount > 0 ? Math.round((completedCount / scheduledCount) * 100) : 0;

        const [y, m, d] = cursor.split('-').map(Number);
        const dt = new Date(y, (m || 1) - 1, d || 1);
        const showAxisLabel =
          d === 1 || d % Math.max(1, Math.ceil(totalDays / 6)) === 0 || cursor === limitEnd;

        rawBuckets.push({
          key: cursor,
          label: String(d),
          showAxisLabel,
          fullLabel: dt.toLocaleDateString('en-IN', {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
          }),
          scheduledCount,
          completedCount,
          ratePercent,
          hasData: scheduledCount > 0,
          isCurrent: cursor === this.todayDate,
        });

        cursor = addDaysToDateString(cursor, 1);
      }
    } else if (mode === 'monthly') {
      const [startY, startM] = bounds.startDate.split('-').map(Number);
      let curY = startY;
      let curM = startM;

      for (let i = 0; i < 12; i += 1) {
        const k = `${curY}-${String(curM).padStart(2, '0')}`;
        const rows = byKey.get(k) || [];
        const scheduledCount = rows.length;
        const completedCount = rows.filter((r) => r.is_completed).length;
        const ratePercent =
          scheduledCount > 0 ? Math.round((completedCount / scheduledCount) * 100) : 0;

        const dt = new Date(curY, curM - 1, 1);
        rawBuckets.push({
          key: k,
          label: dt.toLocaleDateString('en-IN', { month: 'short' }),
          showAxisLabel: i % 2 === 0 || i === 11,
          fullLabel: dt.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
          scheduledCount,
          completedCount,
          ratePercent,
          hasData: scheduledCount > 0,
          isCurrent: this.todayDate.startsWith(k),
        });

        curM += 1;
        if (curM > 12) {
          curM = 1;
          curY += 1;
        }
      }
    } else {
      for (let yr = this.currentYear - 4; yr <= this.currentYear; yr += 1) {
        const k = String(yr);
        const rows = byKey.get(k) || [];
        const scheduledCount = rows.length;
        const completedCount = rows.filter((r) => r.is_completed).length;
        const ratePercent =
          scheduledCount > 0 ? Math.round((completedCount / scheduledCount) * 100) : 0;

        rawBuckets.push({
          key: k,
          label: k,
          showAxisLabel: true,
          fullLabel: `Year ${k}`,
          scheduledCount,
          completedCount,
          ratePercent,
          hasData: scheduledCount > 0,
          isCurrent: yr === this.currentYear,
        });
      }
    }

    const minX = 48;
    const maxX = 580;
    const topY = 22;
    const bottomY = 182;
    const usableH = bottomY - topY;
    const count = rawBuckets.length;

    const points: HabitConsistencyPoint[] = rawBuckets.map((b, idx) => {
      const x =
        count <= 1 ? (minX + maxX) / 2 : minX + (idx / (count - 1)) * (maxX - minX);
      const y = bottomY - (b.ratePercent / 100) * usableH;
      return {
        ...b,
        x: Math.round(x * 10) / 10,
        y: Math.round(y * 10) / 10,
      };
    });

    const activePts = points.filter((p) => p.hasData);
    let linePath = '';
    let areaPath = '';

    if (activePts.length === 1) {
      const p = activePts[0];
      linePath = `M ${p.x} ${p.y} L ${p.x} ${p.y}`;
    } else if (activePts.length >= 2) {
      linePath = this.buildSmoothCoordsPath(
        activePts.map((p) => ({ x: p.x, y: p.y })),
        topY,
        bottomY
      );
      const first = activePts[0];
      const last = activePts[activePts.length - 1];
      areaPath = `${linePath} L ${last.x} ${bottomY} L ${first.x} ${bottomY} Z`;
    }

    const totalScheduled = rawBuckets.reduce((s, b) => s + b.scheduledCount, 0);
    const totalCompleted = rawBuckets.reduce((s, b) => s + b.completedCount, 0);
    const overallRatePercent =
      totalScheduled > 0 ? Math.round((totalCompleted / totalScheduled) * 100) : 0;

    let trendDirection: HabitConsistencyChartModel['trendDirection'] = 'neutral';
    let trendLabel = 'Building baseline';

    if (activePts.length >= 2) {
      const mid = Math.floor(activePts.length / 2);
      const earlyAvg =
        activePts.slice(0, mid).reduce((s, p) => s + p.ratePercent, 0) / Math.max(1, mid);
      const lateAvg =
        activePts.slice(mid).reduce((s, p) => s + p.ratePercent, 0) /
        Math.max(1, activePts.length - mid);
      const delta = Math.round(lateAvg - earlyAvg);

      if (delta >= 5) {
        trendDirection = 'up';
        trendLabel = `Consistency Rising +${delta}%`;
      } else if (delta <= -5) {
        trendDirection = 'down';
        trendLabel = `Consistency Dipping ${delta}%`;
      } else if (lateAvg >= 70) {
        trendDirection = 'steady';
        trendLabel = `Consistent Straight (${Math.round(lateAvg)}%)`;
      } else {
        trendDirection = 'steady';
        trendLabel = `Flat (${Math.round(lateAvg)}% avg)`;
      }
    } else if (activePts.length === 1) {
      trendLabel = `${activePts[0].ratePercent}% logged`;
    }

    return {
      points,
      linePath,
      areaPath,
      overallRatePercent,
      totalCompleted,
      totalScheduled,
      trendDirection,
      trendLabel,
    };
  });

  readonly activeHabitPoint = computed<HabitConsistencyPoint | null>(() => {
    const model = this.habitConsistencyModel();
    const key = this.inspectedHabitKey();
    if (key) {
      const found = model.points.find((p) => p.key === key);
      if (found) return found;
    }
    const active = model.points.filter((p) => p.hasData);
    return active.length > 0 ? active[active.length - 1] : null;
  });

  private hasInitialized = false;

  constructor() {
    addIcons({
      alertCircleOutline,
      analyticsOutline,
      arrowForwardOutline,
      checkmarkCircleOutline,
      checkmarkDoneOutline,
      chevronForwardOutline,
      eyeOffOutline,
      eyeOutline,
      lockClosedOutline,
      mailOutline,
      personOutline,
      pulseOutline,
      trendingDownOutline,
      trendingUpOutline,
      walletOutline,
    });

    effect(() => {
      const user = this.supabase.currentUser();
      const profile = this.supabase.currentProfile();
      if (user) {
        if (profile && profile.is_active === false) {
          untracked(async () => {
            await this.supabase.signOut();
            this.supabase.currentSession.set(null);
            this.supabase.currentUser.set(null);
            this.supabase.currentProfile.set(null);
            this.authMessage.set({
              type: 'error',
              text: 'Your account has been deactivated. Please contact the administrator.',
            });
          });
          return;
        }
        untracked(() => {
          void this.loadCommonOverview();
        });
      } else {
        untracked(() => {
          this.authMessage.set(null);
          this.password = '';
        });
      }
    });
  }

  async ngOnInit(): Promise<void> {
    this.hasInitialized = true;
    if (this.supabase.currentUser()) {
      const profile = this.supabase.currentProfile();
      if (profile && profile.is_active === false) {
        await this.supabase.signOut();
        this.supabase.currentSession.set(null);
        this.supabase.currentUser.set(null);
        this.supabase.currentProfile.set(null);
        this.authMessage.set({
          type: 'error',
          text: 'Your account has been deactivated. Please contact the administrator.',
        });
        return;
      }
      await this.loadCommonOverview();
    } else {
      try {
        const {
          data: { session },
        } = await this.supabase.client.auth.getSession();
        if (session?.user) {
          const profile = await this.supabase.loadUserProfile(session.user.id);
          if (profile && profile.is_active === false) {
            await this.supabase.signOut();
            this.supabase.currentSession.set(null);
            this.supabase.currentUser.set(null);
            this.supabase.currentProfile.set(null);
            this.authMessage.set({
              type: 'error',
              text: 'Your account has been deactivated. Please contact the administrator.',
            });
            return;
          }
          this.supabase.currentSession.set(session);
          this.supabase.currentUser.set(session.user);
          await this.loadCommonOverview();
        }
      } catch (err) {
        console.error('Session restoration error on HomePage:', err);
      }
    }
  }

  ionViewWillEnter(): void {
    if (this.hasInitialized && this.supabase.currentUser()) {
      void this.loadCommonOverview();
    }
  }

  async loadCommonOverview(): Promise<void> {
    if (!this.supabase.currentUser()) return;
    this.loadingOverview.set(true);

    const bounds = this.horizonDateBounds();
    const [expRes, incRes, schedRes] = await Promise.all([
      this.expenseQuery.getExpenseTrendEntries(bounds.startDate, bounds.endDate),
      this.incomeQuery.getIncomeTrendEntries(bounds.startDate, bounds.endDate),
      this.habitQuery.getSchedulesInRange(bounds.startDate, bounds.endDate),
    ]);

    this.expenseEntries.set(expRes.data || []);
    this.incomeEntries.set(incRes.data || []);
    this.habitSchedules.set(schedRes.data || []);
    this.loadingOverview.set(false);
  }

  setHorizonMode(mode: HomeGraphHorizon): void {
    if (this.horizonMode() !== mode) {
      this.horizonMode.set(mode);
      this.inspectedFinanceKey.set(null);
      this.inspectedHabitKey.set(null);
      void this.loadCommonOverview();
    }
  }

  inspectFinancePoint(key: string | null): void {
    this.inspectedFinanceKey.set(key);
  }

  inspectHabitPoint(key: string | null): void {
    this.inspectedHabitKey.set(key);
  }

  goToExpenseDashboard(): void {
    this.router.navigate(['/expense-tracker/dashboard']);
  }

  goToHabitDashboard(): void {
    this.router.navigate(['/habit-tracker/dashboard']);
  }

  formatCompactCurrency(val: number): string {
    const abs = Math.abs(val);
    const sign = val < 0 ? '-' : '';
    if (abs >= 10000000) {
      return `${sign}₹${(abs / 10000000).toFixed(1).replace(/\.0$/, '')}Cr`;
    }
    if (abs >= 100000) {
      return `${sign}₹${(abs / 100000).toFixed(1).replace(/\.0$/, '')}L`;
    }
    if (abs >= 1000) {
      return `${sign}₹${(abs / 1000).toFixed(1).replace(/\.0$/, '')}k`;
    }
    return `${sign}₹${Math.round(abs)}`;
  }

  private buildSmoothCoordsPath(
    pts: { x: number; y: number }[],
    minY: number,
    maxY: number
  ): string {
    if (pts.length === 0) return '';
    if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y} L ${pts[0].x} ${pts[0].y}`;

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

  // -----------------------------------------------------------------
  // Auth Methods (Logged Out)
  // -----------------------------------------------------------------
  setAuthMode(mode: 'signin' | 'signup'): void {
    if (this.authMode() === mode) return;
    this.authMode.set(mode);
    this.authMessage.set(null);
    this.authFieldErrors.set({});
    this.password = '';
    this.confirmPassword = '';
    this.showPassword = false;
    this.showConfirmPassword = false;
  }

  clearAuthFieldError(field: 'firstName' | 'email' | 'password' | 'confirmPassword'): void {
    const current = this.authFieldErrors();
    if (current[field]) {
      const updated = { ...current };
      delete updated[field];
      this.authFieldErrors.set(updated);
    }
    if ((field === 'password' || field === 'confirmPassword') && this.authMode() === 'signup') {
      if (this.confirmPassword && this.password && this.password !== this.confirmPassword) {
        this.authFieldErrors.set({
          ...this.authFieldErrors(),
          confirmPassword: 'Passwords do not match.',
        });
      } else if (
        this.authFieldErrors().confirmPassword === 'Passwords do not match.' &&
        this.password === this.confirmPassword
      ) {
        const updated = { ...this.authFieldErrors() };
        delete updated.confirmPassword;
        this.authFieldErrors.set(updated);
      }
    }
  }

  toggleShowPassword(): void {
    this.showPassword = !this.showPassword;
  }

  toggleShowConfirmPassword(): void {
    this.showConfirmPassword = !this.showConfirmPassword;
  }

  async onSignUp(): Promise<void> {
    const trimmedFirst = this.firstName.trim();
    const trimmedLast = this.lastName.trim();
    const trimmedEmail = this.email.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    const errors: {
      firstName?: string;
      email?: string;
      password?: string;
      confirmPassword?: string;
    } = {};

    if (!trimmedFirst) {
      errors.firstName = 'Please enter your first name.';
    }

    if (!trimmedEmail) {
      errors.email = 'Please enter your email address.';
    } else if (!emailRegex.test(trimmedEmail)) {
      errors.email = 'Please enter a valid email address.';
    }

    if (!this.password) {
      errors.password = 'Please create a password.';
    } else if (this.password.length < 6) {
      errors.password = 'Password must be at least 6 characters long.';
    }

    if (!this.confirmPassword) {
      errors.confirmPassword = 'Please confirm your password.';
    } else if (this.password !== this.confirmPassword) {
      errors.confirmPassword = 'Passwords do not match.';
    }

    if (Object.keys(errors).length > 0) {
      this.authFieldErrors.set(errors);
      const firstError =
        errors.firstName ||
        errors.email ||
        errors.password ||
        errors.confirmPassword ||
        'Please check the form fields.';
      this.authMessage.set({ type: 'error', text: firstError });
      await this.toastService.show(firstError, 'warning');
      return;
    }

    this.authFieldErrors.set({});
    this.loadingAuth.set(true);
    this.authMessage.set(null);

    const res = await this.userQuery.registerSelf({
      first_name: trimmedFirst,
      last_name: trimmedLast,
      email: trimmedEmail,
      password: this.password,
    });

    this.loadingAuth.set(false);

    if (res.error) {
      this.authMessage.set({ type: 'error', text: res.error });
      await this.toastService.show(res.error, 'danger');
      return;
    }

    this.password = '';
    this.confirmPassword = '';

    if (res.needsEmailConfirmation) {
      this.authMode.set('signin');
      this.email = trimmedEmail;
      this.authMessage.set({
        type: 'success',
        text: 'Account created! Please check your email to confirm your address, then sign in below.',
      });
      await this.toastService.show('Account created! Check your email to confirm.', 'success');
      return;
    }

    if (res.session && res.user) {
      this.firstName = '';
      this.lastName = '';
      this.authMessage.set(null);
      this.supabase.currentSession.set(res.session);
      this.supabase.currentUser.set(res.user);
      await this.toastService.show(
        `Welcome to Trackerlio, ${trimmedFirst}! Your account has been created.`,
        'success'
      );
      await this.router.navigate(['/home']);
      await this.loadCommonOverview();
      return;
    }

    this.authMode.set('signin');
    this.email = trimmedEmail;
    this.authMessage.set({
      type: 'success',
      text: 'Account created successfully! Please sign in with your credentials.',
    });
    await this.toastService.show('Account created successfully!', 'success');
  }

  async onSignIn(): Promise<void> {
    const trimmedEmail = this.email.trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const errors: { email?: string; password?: string } = {};

    if (!trimmedEmail) {
      errors.email = 'Please enter your email address.';
    } else if (!emailRegex.test(trimmedEmail)) {
      errors.email = 'Please enter a valid email address.';
    }

    if (!this.password) {
      errors.password = 'Please enter your password.';
    }

    if (Object.keys(errors).length > 0) {
      this.authFieldErrors.set(errors);
      const firstError =
        errors.email ||
        errors.password ||
        'Please enter both your email address and password.';
      this.authMessage.set({ type: 'error', text: firstError });
      await this.toastService.show(firstError, 'warning');
      return;
    }

    this.authFieldErrors.set({});
    this.loadingAuth.set(true);
    this.authMessage.set(null);

    const { data, error } = await this.supabase.signInWithPassword({
      email: trimmedEmail,
      password: this.password,
    });

    if (error) {
      this.loadingAuth.set(false);
      let friendlyError = error.message;
      if (error.message.toLowerCase().includes('invalid login credentials')) {
        friendlyError = 'Invalid email or password. Please verify your credentials and try again.';
      } else if (error.message.toLowerCase().includes('email not confirmed')) {
        friendlyError =
          'Your email is not confirmed yet. Check your inbox for the verification link, or confirm the user / disable "Confirm email" in Supabase Authentication settings.';
      }
      this.authMessage.set({ type: 'error', text: friendlyError });
      return;
    }

    if (data.session && data.user) {
      const profile = await this.supabase.loadUserProfile(data.user.id);

      if (profile && profile.is_active === false) {
        await this.supabase.signOut();
        this.supabase.currentSession.set(null);
        this.supabase.currentUser.set(null);
        this.supabase.currentProfile.set(null);
        this.loadingAuth.set(false);
        this.authMessage.set({
          type: 'error',
          text: 'Your account has been deactivated. Please contact the administrator.',
        });
        return;
      }

      this.loadingAuth.set(false);
      this.authMessage.set(null);
      this.password = '';
      this.supabase.currentSession.set(data.session);
      this.supabase.currentUser.set(data.user);
      await this.router.navigate(['/home']);
      await this.loadCommonOverview();
    }
  }
}
