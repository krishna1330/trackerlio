import { CommonModule, DecimalPipe } from '@angular/common';
import type { OnInit } from '@angular/core';
import { Component, inject, signal, computed, effect, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import type { ViewWillEnter } from '@ionic/angular';
import {
  IonContent,
  IonSpinner,
  IonIcon,
  IonModal,
  IonSelect,
  IonSelectOption,
  ToastController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  mailOutline,
  lockClosedOutline,
  eyeOutline,
  eyeOffOutline,
  wallet,
  walletOutline,
  arrowForwardOutline,
  alertCircleOutline,
  checkmarkCircleOutline,
  logOutOutline,
  pieChartOutline,
  barChartOutline,
  trendingUpOutline,
  calendarOutline,
  receiptOutline,
  cardOutline,
  closeOutline,
  pricetagOutline,
  timeOutline,
  chevronDownOutline,
  chevronForwardOutline,
  micOutline,
  mic,
  sparklesOutline,
  repeatOutline,
  checkmarkOutline,
  cashOutline,
  personOutline,
} from 'ionicons/icons';

import { HeaderComponent } from '../components/header/header.component';
import { AccountQueryService } from '../database-queries/account.query';
import { BudgetQueryService } from '../database-queries/budget.query';
import { CategoryQueryService } from '../database-queries/category.query';
import type { CreateExpenseDTO } from '../database-queries/expense.query';
import { ExpenseQueryService, REPEAT_MONTH_OPTIONS } from '../database-queries/expense.query';
import { IncomeQueryService } from '../database-queries/income.query';
import { UserQueryService } from '../database-queries/user.query';
import type { Expense, Category, Account, Budget, Income } from '../models/database.types';
import { SupabaseService } from '../services/supabase.service';
import { VoiceExpenseAiService } from '../services/voice-expense-ai.service';
import { VoiceRecognitionService } from '../services/voice-recognition.service';

export interface MonthlyBarData {
  year: number;
  month: number;
  label: string;
  fullLabel: string;
  incomeTotal: number;
  budgetTotal: number;
  expenseTotal: number;
  netBalance: number;
  incomeHeightPercent: number;
  budgetHeightPercent: number;
  expenseHeightPercent: number;
  isOverBudget: boolean;
  isSelectedPeriod: boolean;
}

export interface CategoryBudgetProgress {
  id: string;
  name: string;
  budgetAmount: number;
  spentAmount: number;
  remainingAmount: number;
  percentage: number;
  isExceeded: boolean;
}

export interface DashboardMonthOption {
  value: number;
  label: string;
}

export interface CategoryPieSlice {
  id: string;
  name: string;
  total: number;
  percentage: number;
  count: number;
  color: string;
  dashArray: string;
  dashOffset: number;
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
    IonModal,
    IonSelect,
    IonSelectOption,
  ],
})
export class HomePage implements OnInit, ViewWillEnter {
  readonly supabase = inject(SupabaseService);
  private readonly router = inject(Router);
  private readonly expenseQuery = inject(ExpenseQueryService);
  private readonly incomeQuery = inject(IncomeQueryService);
  private readonly budgetQuery = inject(BudgetQueryService);
  private readonly categoryQuery = inject(CategoryQueryService);
  private readonly accountQuery = inject(AccountQueryService);
  private readonly userQuery = inject(UserQueryService);
  private readonly toastCtrl = inject(ToastController);

  // Authentication State (for logged out visitors)
  readonly authMode = signal<'signin' | 'signup'>('signin');
  firstName = '';
  lastName = '';
  email = '';
  password = '';
  confirmPassword = '';
  showPassword = false;
  showConfirmPassword = false;
  loadingAuth = signal(false);
  authMessage = signal<{ type: 'success' | 'error'; text: string } | null>(null);
  readonly authFieldErrors = signal<{
    firstName?: string;
    email?: string;
    password?: string;
    confirmPassword?: string;
  }>({});

  // Period Selector State (month = 0 represents All Months for the selected year)
  private readonly today = new Date();
  readonly currentYear = this.today.getFullYear();
  readonly currentMonth = this.today.getMonth() + 1;
  readonly currentMonthName = this.today.toLocaleString('default', { month: 'long' });

  readonly selectedYear = signal<number>(this.currentYear);
  readonly selectedMonth = signal<number>(this.currentMonth);

  readonly years: number[] = (() => {
    const list: number[] = [];
    const minYear = 2024;
    const maxYear = Math.max(this.currentYear + 2, 2027);
    for (let y = minYear; y <= maxYear; y++) {
      list.push(y);
    }
    return list;
  })();

  readonly months: DashboardMonthOption[] = [
    { value: 0, label: 'All Months' },
    { value: 1, label: 'January' },
    { value: 2, label: 'February' },
    { value: 3, label: 'March' },
    { value: 4, label: 'April' },
    { value: 5, label: 'May' },
    { value: 6, label: 'June' },
    { value: 7, label: 'July' },
    { value: 8, label: 'August' },
    { value: 9, label: 'September' },
    { value: 10, label: 'October' },
    { value: 11, label: 'November' },
    { value: 12, label: 'December' },
  ];

  readonly selectedPeriodLabel = computed(() => {
    const opt = this.months.find((m) => m.value === this.selectedMonth());
    return `${opt ? opt.label : ''} ${this.selectedYear()}`;
  });

  // Dashboard Data State (for logged in users)
  readonly dashboardLoading = signal(true);
  readonly periodExpenses = signal<Expense[]>([]);
  readonly periodIncomes = signal<Income[]>([]);
  readonly periodBudgets = signal<Budget[]>([]);
  readonly yearTotalIncome = signal<number>(0);
  readonly yearTotalExpense = signal<number>(0);
  readonly monthlyComparisonHistory = signal<MonthlyBarData[]>([]);
  readonly activeCategorySlice = signal<CategoryPieSlice | null>(null);
  readonly activeBarData = signal<MonthlyBarData | null>(null);
  readonly mobileAnalyticsTab = signal<'trends' | 'categories' | 'budgets'>('trends');

  // Categories & Accounts for Add Expense Modal
  readonly categories = signal<Category[]>([]);
  readonly accounts = signal<Account[]>([]);

  // Voice AI Expense State
  readonly voiceService = inject(VoiceRecognitionService);
  private readonly voiceAiService = inject(VoiceExpenseAiService);
  readonly isVoiceModalOpen = signal(false);
  readonly isAiProcessing = signal(false);
  readonly voiceSpokenText = signal('');
  manualVoiceCommand = '';

  // Add Expense Modal State
  readonly isAddModalOpen = signal(false);
  readonly isSubmittingExpense = signal(false);
  readonly repeatMonthOptions = REPEAT_MONTH_OPTIONS;
  readonly selectedRepeatMonths = signal<number>(0);
  readonly isRepeatMenuOpen = signal<boolean>(false);
  customRepeatMonthsInput: number | null = null;
  newExpenseName = '';
  newExpenseAmount: number | null = null;
  newExpenseDate = this.getTodayDateString();
  newExpenseCategoryId = '';
  newExpenseAccountId = '';
  newExpenseComments = '';

  // Computed Financial Summary (Income, Budget, Expenses, Balance)
  readonly currentMonthTotal = computed(() => {
    return this.periodExpenses().reduce((sum, e) => sum + Number(e.amount || 0), 0);
  });

  readonly currentMonthCount = computed(() => this.periodExpenses().length);

  readonly totalIncome = computed(() => {
    return this.periodIncomes().reduce((sum, inc) => sum + Number(inc.amount || 0), 0);
  });

  readonly incomeCount = computed(() => this.periodIncomes().length);

  readonly totalBudget = computed(() => {
    return this.periodBudgets().reduce((sum, b) => sum + Number(b.amount || 0), 0);
  });

  readonly netBalance = computed(() => this.totalIncome() - this.currentMonthTotal());

  readonly absNetBalance = computed(() => Math.abs(this.netBalance()));

  readonly incomeSpentPercent = computed(() => {
    const inc = this.totalIncome();
    if (inc <= 0) return this.currentMonthTotal() > 0 ? 100 : 0;
    return Math.round((this.currentMonthTotal() / inc) * 100);
  });

  readonly budgetUsedPercent = computed(() => {
    const budget = this.totalBudget();
    if (budget <= 0) return 0;
    return Math.round((this.currentMonthTotal() / budget) * 100);
  });

  readonly savingsRatePercent = computed(() => {
    const inc = this.totalIncome();
    if (inc <= 0) return 0;
    return Math.round((this.netBalance() / inc) * 100);
  });

  readonly yearSaved = computed(() => this.yearTotalIncome() - this.yearTotalExpense());

  readonly absYearSaved = computed(() => Math.abs(this.yearSaved()));

  readonly yearSavingsRatePercent = computed(() => {
    const inc = this.yearTotalIncome();
    if (inc <= 0) return 0;
    return Math.round((this.yearSaved() / inc) * 100);
  });

  readonly chartTotalSaved = computed(() => {
    return this.monthlyComparisonHistory().reduce((sum, b) => sum + b.netBalance, 0);
  });

  readonly absChartTotalSaved = computed(() => Math.abs(this.chartTotalSaved()));

  readonly activeMonthsCount = computed(() => {
    return this.monthlyComparisonHistory().filter((b) => b.incomeTotal > 0 || b.expenseTotal > 0).length;
  });

  readonly surplusMonthsCount = computed(() => {
    return this.monthlyComparisonHistory().filter(
      (b) => (b.incomeTotal > 0 || b.expenseTotal > 0) && b.netBalance > 0
    ).length;
  });

  readonly categoryBudgetBreakdown = computed<CategoryBudgetProgress[]>(() => {
    const budgets = this.periodBudgets();
    if (budgets.length === 0) return [];

    const budgetByCat = new Map<string, { name: string; amount: number }>();
    for (const b of budgets) {
      const catId = b.category_id;
      const name =
        b.category?.category_name ||
        b.categories?.category_name ||
        this.categories().find((c) => c.id === catId)?.category_name ||
        'Category';
      const curr = budgetByCat.get(catId) || { name, amount: 0 };
      curr.amount += Number(b.amount || 0);
      budgetByCat.set(catId, curr);
    }

    const spentByCat = new Map<string, number>();
    for (const exp of this.periodExpenses()) {
      const catId = exp.category_id || '';
      spentByCat.set(catId, (spentByCat.get(catId) || 0) + Number(exp.amount || 0));
    }

    return Array.from(budgetByCat.entries())
      .map(([id, info]) => {
        const spentAmount = spentByCat.get(id) || 0;
        const budgetAmount = info.amount;
        const remainingAmount = budgetAmount - spentAmount;
        const percentage = budgetAmount > 0 ? Math.round((spentAmount / budgetAmount) * 100) : 0;
        return {
          id,
          name: info.name,
          budgetAmount,
          spentAmount,
          remainingAmount,
          percentage,
          isExceeded: budgetAmount > 0 && spentAmount > budgetAmount,
        };
      })
      .sort((a, b) => b.budgetAmount - a.budgetAmount);
  });

  // Computed: Top Category for selected period
  readonly topCategory = computed(() => {
    const slices = this.categorySlices();
    return slices.length > 0 ? slices[0] : null;
  });

  // Computed: Category Slices for Donut / Pie Chart
  readonly categorySlices = computed<CategoryPieSlice[]>(() => {
    const list = this.periodExpenses();
    const total = this.currentMonthTotal();
    if (total <= 0 || list.length === 0) return [];

    const groupMap = new Map<string, { id: string; name: string; total: number; count: number }>();

    for (const exp of list) {
      const catId = exp.category_id || 'uncategorized';
      const catName =
        exp.categories?.category_name ||
        exp.category?.category_name ||
        this.categories().find((c) => c.id === catId)?.category_name ||
        'Miscellaneous';

      const entry = groupMap.get(catId) || { id: catId, name: catName, total: 0, count: 0 };
      entry.total += Number(exp.amount || 0);
      entry.count += 1;
      groupMap.set(catId, entry);
    }

    const sorted = Array.from(groupMap.values()).sort((a, b) => b.total - a.total);

    let cumulativeOffset = 25; // start at top (12 o'clock)
    return sorted.map((item, idx) => {
      const percentage = Math.round((item.total / total) * 100);
      const color = this.sliceColors[idx % this.sliceColors.length];
      const slicePct = (item.total / total) * 100;
      const dashArray = `${slicePct} ${100 - slicePct}`;
      const dashOffset = cumulativeOffset;
      cumulativeOffset -= slicePct;

      return {
        id: item.id,
        name: item.name,
        total: item.total,
        percentage,
        count: item.count,
        color,
        dashArray,
        dashOffset,
      };
    });
  });

  // Vibrant chart palette for categories
  private readonly sliceColors = [
    '#8b5cf6', // Violet
    '#06b6d4', // Cyan
    '#10b981', // Emerald
    '#f59e0b', // Amber
    '#ec4899', // Pink
    '#6366f1', // Indigo
    '#f43f5e', // Rose
    '#14b8a6', // Teal
    '#84cc16', // Lime
    '#a855f7', // Purple
  ];

  constructor() {
    addIcons({
      mailOutline,
      lockClosedOutline,
      eyeOutline,
      eyeOffOutline,
      wallet,
      walletOutline,
      arrowForwardOutline,
      alertCircleOutline,
      checkmarkCircleOutline,
      logOutOutline,
      pieChartOutline,
      barChartOutline,
      trendingUpOutline,
      calendarOutline,
      receiptOutline,
      cardOutline,
      closeOutline,
      pricetagOutline,
      timeOutline,
      chevronDownOutline,
      chevronForwardOutline,
      micOutline,
      mic,
      sparklesOutline,
      repeatOutline,
      checkmarkOutline,
      cashOutline,
      personOutline,
    });

    // Automatically load or refresh dashboard data when user logs in and is active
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
          this.loadDashboardData();
        });
      } else {
        // Logged out: immediately clear any lingering auth messages and credentials
        untracked(() => {
          this.authMessage.set(null);
          this.password = '';
        });
      }
    });
  }

  private hasInitialized = false;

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
      await this.loadDashboardData();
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
          await this.loadDashboardData();
        }
      } catch (err) {
        console.error('Session restoration error on HomePage:', err);
      }
    }
  }

  ionViewWillEnter(): void {
    if (this.hasInitialized && this.supabase.currentUser()) {
      void this.loadDashboardData();
    }
  }

  onYearChange(year: number): void {
    if (this.selectedYear() !== year) {
      this.selectedYear.set(year);
      void this.loadDashboardData();
    }
  }

  onMonthChange(month: number): void {
    if (this.selectedMonth() !== month) {
      this.selectedMonth.set(month);
      void this.loadDashboardData();
    }
  }

  // -----------------------------------------------------------------
  // Load Dashboard Data (Income vs Budget vs Expenses for Month or Full Year)
  // -----------------------------------------------------------------
  async loadDashboardData(): Promise<void> {
    this.dashboardLoading.set(true);

    try {
      const year = this.selectedYear();
      const month = this.selectedMonth();

      // 1. Fetch categories and accounts for modal dropdowns and name mappings
      const [catRes, accRes] = await Promise.all([
        this.categoryQuery.getCategories(),
        this.accountQuery.getAccounts(),
      ]);
      this.categories.set(catRes.data || []);
      this.accounts.set(accRes.data || []);

      if (month === 0) {
        // Full Year View (Jan - Dec of selectedYear)
        const [expRes, incRes, budRes] = await Promise.all([
          this.expenseQuery.getExpensesByMonth(year, 0),
          this.incomeQuery.getIncomesByMonth(year, 0),
          this.budgetQuery.getBudgetsByMonth(year, 0),
        ]);

        const expenses = expRes.data || [];
        const incomes = incRes.data || [];
        const budgets = budRes.data || [];

        this.periodExpenses.set(expenses);
        this.periodIncomes.set(incomes);
        this.periodBudgets.set(budgets);
        this.yearTotalExpense.set(expenses.reduce((sum, e) => sum + Number(e.amount || 0), 0));
        this.yearTotalIncome.set(incomes.reduce((sum, i) => sum + Number(i.amount || 0), 0));

        const expByMonth = new Map<number, number>();
        for (const e of expenses) {
          const m = Number(String(e.expense_date || '').slice(5, 7));
          if (m >= 1 && m <= 12) {
            expByMonth.set(m, (expByMonth.get(m) || 0) + Number(e.amount || 0));
          }
        }

        const incByMonth = new Map<number, number>();
        for (const i of incomes) {
          const m = Number(String(i.income_date || '').slice(5, 7));
          if (m >= 1 && m <= 12) {
            incByMonth.set(m, (incByMonth.get(m) || 0) + Number(i.amount || 0));
          }
        }

        const budByMonth = new Map<number, number>();
        for (const b of budgets) {
          const m = Number(b.month || 0);
          if (m >= 1 && m <= 12) {
            budByMonth.set(m, (budByMonth.get(m) || 0) + Number(b.amount || 0));
          }
        }

        const rawMonths = Array.from({ length: 12 }, (_, idx) => {
          const mNum = idx + 1;
          const d = new Date(year, idx, 1);
          const incomeTotal = incByMonth.get(mNum) || 0;
          const budgetTotal = budByMonth.get(mNum) || 0;
          const expenseTotal = expByMonth.get(mNum) || 0;
          return {
            year,
            month: mNum,
            label: d.toLocaleString('default', { month: 'short' }),
            fullLabel: d.toLocaleString('default', { month: 'long', year: 'numeric' }),
            incomeTotal,
            budgetTotal,
            expenseTotal,
            netBalance: incomeTotal - expenseTotal,
            isOverBudget: budgetTotal > 0 && expenseTotal > budgetTotal,
            isSelectedPeriod: year === this.currentYear && mNum === this.currentMonth,
          };
        });

        const maxVal = Math.max(
          ...rawMonths.flatMap((m) => [m.incomeTotal, m.budgetTotal, m.expenseTotal]),
          100
        );

        const toHeight = (val: number): number =>
          val > 0 ? Math.max(Math.round((val / maxVal) * 100), 6) : 3;

        this.monthlyComparisonHistory.set(
          rawMonths.map((m) => ({
            ...m,
            incomeHeightPercent: toHeight(m.incomeTotal),
            budgetHeightPercent: toHeight(m.budgetTotal),
            expenseHeightPercent: toHeight(m.expenseTotal),
          }))
        );
      } else {
        // Specific Month View + 5-Month Rolling Comparison ending at selectedMonth
        const monthsList: { year: number; month: number; label: string; fullLabel: string }[] = [];
        for (let i = 4; i >= 0; i--) {
          const d = new Date(year, month - 1 - i, 1);
          monthsList.push({
            year: d.getFullYear(),
            month: d.getMonth() + 1,
            label: d.toLocaleString('default', { month: 'short' }),
            fullLabel: d.toLocaleString('default', { month: 'long', year: 'numeric' }),
          });
        }

        const [expResults, incResults, budResults, yearExpRes, yearIncRes] = await Promise.all([
          Promise.all(monthsList.map((m) => this.expenseQuery.getExpensesByMonth(m.year, m.month))),
          Promise.all(monthsList.map((m) => this.incomeQuery.getIncomesByMonth(m.year, m.month))),
          Promise.all(monthsList.map((m) => this.budgetQuery.getBudgetsByMonth(m.year, m.month))),
          this.expenseQuery.getExpensesByMonth(year, 0),
          this.incomeQuery.getIncomesByMonth(year, 0),
        ]);

        const activeIdx = monthsList.length - 1;
        this.periodExpenses.set(expResults[activeIdx]?.data || []);
        this.periodIncomes.set(incResults[activeIdx]?.data || []);
        this.periodBudgets.set(budResults[activeIdx]?.data || []);
        this.yearTotalExpense.set(
          (yearExpRes.data || []).reduce((sum, e) => sum + Number(e.amount || 0), 0)
        );
        this.yearTotalIncome.set(
          (yearIncRes.data || []).reduce((sum, i) => sum + Number(i.amount || 0), 0)
        );

        const rawMonths = monthsList.map((m, idx) => {
          const incomeTotal = (incResults[idx]?.data || []).reduce(
            (sum, i) => sum + Number(i.amount || 0),
            0
          );
          const budgetTotal = (budResults[idx]?.data || []).reduce(
            (sum, b) => sum + Number(b.amount || 0),
            0
          );
          const expenseTotal = (expResults[idx]?.data || []).reduce(
            (sum, e) => sum + Number(e.amount || 0),
            0
          );
          return {
            ...m,
            incomeTotal,
            budgetTotal,
            expenseTotal,
            netBalance: incomeTotal - expenseTotal,
            isOverBudget: budgetTotal > 0 && expenseTotal > budgetTotal,
            isSelectedPeriod: idx === activeIdx,
          };
        });

        const maxVal = Math.max(
          ...rawMonths.flatMap((m) => [m.incomeTotal, m.budgetTotal, m.expenseTotal]),
          100
        );

        const toHeight = (val: number): number =>
          val > 0 ? Math.max(Math.round((val / maxVal) * 100), 6) : 3;

        this.monthlyComparisonHistory.set(
          rawMonths.map((m) => ({
            ...m,
            incomeHeightPercent: toHeight(m.incomeTotal),
            budgetHeightPercent: toHeight(m.budgetTotal),
            expenseHeightPercent: toHeight(m.expenseTotal),
          }))
        );
      }
    } catch (err) {
      console.error('Error loading dashboard data:', err);
    } finally {
      this.dashboardLoading.set(false);
    }
  }

  // -----------------------------------------------------------------
  // Interactive Hover & Mobile Tap Handlers for Graphs
  // -----------------------------------------------------------------
  setMobileAnalyticsTab(tab: 'trends' | 'categories' | 'budgets'): void {
    this.mobileAnalyticsTab.set(tab);
  }

  onHoverSlice(slice: CategoryPieSlice | null): void {
    this.activeCategorySlice.set(slice);
  }

  toggleSliceInspect(slice: CategoryPieSlice): void {
    const current = this.activeCategorySlice();
    this.activeCategorySlice.set(current?.id === slice.id ? null : slice);
  }

  onHoverBar(bar: MonthlyBarData | null): void {
    this.activeBarData.set(bar);
  }

  toggleBarInspect(bar: MonthlyBarData): void {
    const current = this.activeBarData();
    const isSame = current && current.year === bar.year && current.month === bar.month;
    this.activeBarData.set(isSame ? null : bar);
  }

  // -----------------------------------------------------------------
  // Voice AI Expense Actions
  // -----------------------------------------------------------------
  openVoiceModal(): void {
    this.voiceSpokenText.set('');
    this.isAiProcessing.set(false);
    this.isVoiceModalOpen.set(true);
  }

  closeVoiceModal(): void {
    this.voiceService.cancelListening();
    this.isVoiceModalOpen.set(false);
    this.isAiProcessing.set(false);
  }

  async startListeningVoice(): Promise<void> {
    if (this.voiceService.isListening()) return;
    this.voiceSpokenText.set('');
    try {
      await this.voiceService.startListening();
    } catch (err: any) {
      console.warn('Voice listening start error:', err);
      this.showToast('Could not access microphone. Please check permissions.', 'warning');
    }
  }

  async stopVoiceAndProcess(): Promise<void> {
    if (!this.voiceService.isListening()) return;
    this.isAiProcessing.set(true);
    try {
      const result = await this.voiceService.stopListening();
      await this.processVoiceResult(result);
    } catch (err: any) {
      this.isAiProcessing.set(false);
      this.showToast(err.message || 'Failed to capture voice recording', 'danger');
    }
  }

  async processTextCommand(): Promise<void> {
    if (this.isAiProcessing()) return;
    const text = this.manualVoiceCommand.trim();
    if (!text) return;
    await this.processVoiceResult({
      text,
      audioBase64: '',
      mimeType: '',
    });
  }

  async processVoiceResult(result: { text: string; audioBase64: string; mimeType: string }): Promise<void> {
    this.isAiProcessing.set(true);
    const displayText = result.text || (result.audioBase64 ? 'Processing your voice note...' : '');
    this.voiceSpokenText.set(displayText);

    if (!result.text && !result.audioBase64) {
      this.isAiProcessing.set(false);
      this.showToast('No speech detected. Please tap and speak clearly.', 'warning');
      return;
    }

    try {
      const parsed = await this.voiceAiService.parseVoiceCommand(
        result.text,
        this.categories(),
        this.accounts(),
        result.audioBase64,
        result.mimeType
      );

      this.isVoiceModalOpen.set(false);
      this.isAiProcessing.set(false);
      this.manualVoiceCommand = '';

      // Pre-fill Add Expense form with parsed values
      this.newExpenseName = parsed.expense_name || 'Expense';
      this.newExpenseAmount = parsed.amount || null;
      this.newExpenseDate = parsed.expense_date || this.getTodayDateString();
      this.newExpenseCategoryId = parsed.category_id || '';
      this.newExpenseAccountId = parsed.account_id || '';
      this.newExpenseComments = parsed.comments || result.text;
      this.selectedRepeatMonths.set(0);
      this.customRepeatMonthsInput = null;
      this.isRepeatMenuOpen.set(false);

      this.isAddModalOpen.set(true);
      this.showToast('AI filled your expense details! Review & Save.', 'success');
    } catch (err: any) {
      this.isAiProcessing.set(false);
      this.showToast(err.message || 'Failed to process voice command', 'danger');
    }
  }

  // -----------------------------------------------------------------
  // Add Expense Modal Actions
  // -----------------------------------------------------------------
  openAddExpenseModal(): void {
    this.newExpenseName = '';
    this.newExpenseAmount = null;
    this.newExpenseDate = this.getTodayDateString();
    this.newExpenseCategoryId = '';
    this.newExpenseAccountId = '';
    this.newExpenseComments = '';
    this.selectedRepeatMonths.set(0);
    this.customRepeatMonthsInput = null;
    this.isRepeatMenuOpen.set(false);

    this.isAddModalOpen.set(true);
  }

  closeAddExpenseModal(): void {
    this.isRepeatMenuOpen.set(false);
    this.isAddModalOpen.set(false);
  }

  toggleRepeatMenu(event: Event): void {
    event.stopPropagation();
    const nextOpen = !this.isRepeatMenuOpen();
    if (nextOpen) {
      this.customRepeatMonthsInput = this.selectedRepeatMonths() > 0 ? this.selectedRepeatMonths() : null;
    }
    this.isRepeatMenuOpen.set(nextOpen);
  }

  closeRepeatMenu(): void {
    if (this.isRepeatMenuOpen()) {
      this.isRepeatMenuOpen.set(false);
    }
  }

  selectRepeatMonths(months: number): void {
    this.selectedRepeatMonths.set(months);
    this.customRepeatMonthsInput = months > 0 ? months : null;
    this.isRepeatMenuOpen.set(false);
  }

  getAccountInsufficientBalanceMessage(): string | null {
    if (!this.newExpenseAccountId || !this.newExpenseAmount || this.newExpenseAmount <= 0) {
      return null;
    }

    const account = this.accounts().find((a) => a.id === this.newExpenseAccountId);
    if (!account || account.is_credit_card) {
      return null;
    }

    const repeatMonths = this.selectedRepeatMonths();
    const amount = Number(this.newExpenseAmount);
    const baseDate = this.newExpenseDate || this.getTodayDateString();
    const currentMonthKey = this.getTodayDateString().slice(0, 7);

    let requiredAmount = amount;
    if (repeatMonths > 0) {
      requiredAmount = baseDate.slice(0, 7) <= currentMonthKey ? amount : 0;
    }

    const available = Number(account.available_balance || 0);
    if (requiredAmount > 0 && available < requiredAmount) {
      const formatted = available.toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
      return `Amount is not present in ${account.account_name} (Available: ₹${formatted}). Please add income or please change your account.`;
    }

    return null;
  }

  applyCustomRepeatMonths(): void {
    const raw = Number(this.customRepeatMonthsInput);
    if (!Number.isFinite(raw) || raw < 1) {
      this.showToast('Please enter at least 1 month', 'warning');
      return;
    }
    const months = Math.floor(raw);
    if (months > 120) {
      this.showToast('Please enter 120 months or fewer', 'warning');
      return;
    }
    this.selectRepeatMonths(months);
  }

  async onSaveExpense(): Promise<void> {
    if (!this.newExpenseName.trim()) {
      this.showToast('Please enter an expense name', 'warning');
      return;
    }

    if (!this.newExpenseAmount || this.newExpenseAmount <= 0) {
      this.showToast('Please enter a valid amount (> 0)', 'warning');
      return;
    }

    if (!this.newExpenseCategoryId) {
      this.showToast('Please select a category', 'warning');
      return;
    }

    if (!this.newExpenseAccountId) {
      this.showToast('Please select an account', 'warning');
      return;
    }

    const balanceError = this.getAccountInsufficientBalanceMessage();
    if (balanceError) {
      this.showToast(balanceError, 'danger');
      return;
    }

    this.isSubmittingExpense.set(true);

    const payload: CreateExpenseDTO = {
      expense_name: this.newExpenseName.trim(),
      amount: Number(this.newExpenseAmount),
      expense_date: this.newExpenseDate,
      category_id: this.newExpenseCategoryId,
      account_id: this.newExpenseAccountId,
      comments: this.newExpenseComments.trim() || null,
      is_active: true,
    };

    const repeatMonths = this.selectedRepeatMonths();

    if (repeatMonths > 0) {
      const { addedCount, skippedCount, error } = await this.expenseQuery.createRecurringExpenses(
        payload,
        repeatMonths
      );
      this.isSubmittingExpense.set(false);

      if (error) {
        this.showToast(error, 'danger');
      } else if (addedCount === 0) {
        this.showToast(
          `All ${skippedCount} selected months already contain this recurring expense.`,
          'warning'
        );
      } else {
        const msg =
          skippedCount > 0
            ? `Added for ${addedCount} new ${addedCount === 1 ? 'month' : 'months'} (skipped ${skippedCount} existing).`
            : `Expense recorded for this month + next ${repeatMonths} ${repeatMonths === 1 ? 'month' : 'months'}!`;
        this.showToast(msg, 'success');
        this.closeAddExpenseModal();
        await this.loadDashboardData();
      }
      return;
    }

    const { error } = await this.expenseQuery.createExpense(payload);
    this.isSubmittingExpense.set(false);

    if (error) {
      this.showToast(error, 'danger');
    } else {
      this.showToast('Expense recorded and deducted from your account!', 'success');
      this.closeAddExpenseModal();
      await this.loadDashboardData();
    }
  }

  // -----------------------------------------------------------------
  // Auth Form (Logged Out State)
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
      } else if (this.authFieldErrors().confirmPassword === 'Passwords do not match.' && this.password === this.confirmPassword) {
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
        errors.firstName || errors.email || errors.password || errors.confirmPassword || 'Please check the form fields.';
      this.authMessage.set({ type: 'error', text: firstError });
      await this.showToast(firstError, 'warning');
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
      await this.showToast(res.error, 'danger');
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
      await this.showToast('Account created! Check your email to confirm.', 'success');
      return;
    }

    if (res.session && res.user) {
      this.firstName = '';
      this.lastName = '';
      this.authMessage.set(null);
      this.supabase.currentSession.set(res.session);
      this.supabase.currentUser.set(res.user);
      await this.showToast(`Welcome to Trackerlio, ${trimmedFirst}! Your account has been created.`, 'success');
      await this.router.navigate(['/home']);
      await this.loadDashboardData();
      return;
    }

    // Fallback: switch to Sign In so the user can log in immediately
    this.authMode.set('signin');
    this.email = trimmedEmail;
    this.authMessage.set({
      type: 'success',
      text: 'Account created successfully! Please sign in with your credentials.',
    });
    await this.showToast('Account created successfully!', 'success');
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
      const firstError = errors.email || errors.password || 'Please enter both your email address and password.';
      this.authMessage.set({ type: 'error', text: firstError });
      await this.showToast(firstError, 'warning');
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
      // Fetch profile to verify if this user account is active
      const profile = await this.supabase.loadUserProfile(data.user.id);

      if (profile && profile.is_active === false) {
        // Deactivated user: terminate auth immediately and display rejection banner!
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
      await this.loadDashboardData();
    }
  }

  goToIncomes(): void {
    this.router.navigate(['/incomes']);
  }

  goToExpenses(): void {
    this.router.navigate(['/expenses']);
  }

  goToBudgets(): void {
    this.router.navigate(['/budgets']);
  }

  private getTodayDateString(): string {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private async showToast(message: string, color: 'success' | 'warning' | 'danger') {
    const toast = await this.toastCtrl.create({
      message,
      duration: 2500,
      color,
      position: 'bottom',
    });
    await toast.present();
  }
}
