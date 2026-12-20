import { CommonModule } from '@angular/common';
import type { OnInit } from '@angular/core';
import { Component, inject, signal, computed } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { ViewWillEnter } from '@ionic/angular';
import {
  IonContent,
  IonIcon,
  IonSpinner,
  IonRefresher,
  IonRefresherContent,
  IonModal,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  calendarOutline,
  calendarNumberOutline,
  walletOutline,
  cashOutline,
  receiptOutline,
  refreshOutline,
  alertCircleOutline,
  pricetagOutline,
  pricetagsOutline,
  searchOutline,
  chevronDownOutline,
  closeOutline,
  trashOutline,
  createOutline,
  ellipse,
  checkmarkCircleOutline,
  pieChartOutline,
  micOutline,
  mic,
  sparklesOutline,
  arrowForwardOutline,
  repeatOutline,
  checkmarkOutline,
} from 'ionicons/icons';

import { HeaderComponent } from '../../common/components/header/header.component';
import type { PeriodChangeEvent } from '../../common/components/period-filter/period-filter.component';
import { PeriodFilterComponent } from '../../common/components/period-filter/period-filter.component';
import { PeriodSwipeDirective } from '../../common/directives/period-swipe.directive';
import { ConfirmDialogService } from '../../common/services/confirm-dialog.service';
import { SupabaseService } from '../../common/services/supabase.service';
import { ToastService } from '../../common/services/toast.service';
import { VoiceRecognitionService } from '../../common/services/voice-recognition.service';
import type { AmountExpressionResult } from '../../common/utils/amount-expression';
import { evaluateAmountExpression } from '../../common/utils/amount-expression';
import { BudgetQueryService } from '../database-queries/budget.query';
import type { CreateExpenseDTO, UpdateExpenseDTO } from '../database-queries/expense.query';
import { ExpenseQueryService, REPEAT_MONTH_OPTIONS } from '../database-queries/expense.query';
import type { Expense, Category, Account, Budget } from '../models/database.types';
import { VoiceExpenseAiService } from '../services/voice-expense-ai.service';

export interface MonthOption {
  value: number;
  label: string;
}

export interface CategorySummary {
  id: string;
  name: string;
  total: number;
  count: number;
  percentage: number;
  expenses: Expense[];
  budget?: Budget | null;
  budgetAmount: number;
  budgetPercentage: number;
  budgetRemaining: number;
  isBudgetExceeded: boolean;
}

@Component({
  selector: 'app-expense',
  templateUrl: './expense.page.html',
  styleUrls: ['./expense.page.scss'],
  imports: [
    CommonModule,
    FormsModule,
    HeaderComponent,
    PeriodFilterComponent,
    PeriodSwipeDirective,
    IonContent,
    IonIcon,
    IonSpinner,
    IonRefresher,
    IonRefresherContent,
    IonModal,
  ],
})
export class ExpensePage implements OnInit, ViewWillEnter {
  readonly supabase = inject(SupabaseService);
  private readonly expenseQuery = inject(ExpenseQueryService);
  private readonly budgetQuery = inject(BudgetQueryService);
  private readonly toastService = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  private readonly today = new Date();

  // Current logged in user from Supabase auth
  readonly currentUser = this.supabase.currentUser;

  // Selected year and month (defaults to current year & current month)
  readonly selectedYear = signal<number>(this.today.getFullYear());
  readonly selectedMonth = signal<number>(this.today.getMonth() + 1);

  // Search filter inside the period
  readonly searchQuery = signal<string>('');

  // Available year options (e.g., from 2024 to current + 2)
  readonly years: number[] = (() => {
    const current = this.today.getFullYear();
    const list: number[] = [];
    const minYear = 2024;
    const maxYear = Math.max(current + 2, 2027);
    for (let y = minYear; y <= maxYear; y++) {
      list.push(y);
    }
    return list;
  })();

  // Months dropdown (0 = All Months for full year view)
  readonly months: MonthOption[] = [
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

  readonly expenses = signal<Expense[]>([]);
  readonly categories = signal<Category[]>([]);
  readonly accounts = signal<Account[]>([]);
  readonly categoryBudgets = signal<Record<string, Budget>>({});
  readonly loading = signal<boolean>(true);
  readonly errorMessage = signal<string | null>(null);

  // Add / Edit Expense Modal state
  readonly isAddModalOpen = signal<boolean>(false);
  readonly isEditing = signal<boolean>(false);
  readonly isSubmitting = signal<boolean>(false);
  readonly repeatMonthOptions = REPEAT_MONTH_OPTIONS;
  readonly selectedRepeatMonths = signal<number>(0);
  readonly isRepeatMenuOpen = signal<boolean>(false);
  customRepeatMonthsInput: number | null = null;

  // Voice AI Expense State
  readonly voiceService = inject(VoiceRecognitionService);
  private readonly voiceAiService = inject(VoiceExpenseAiService);
  readonly isVoiceModalOpen = signal<boolean>(false);
  readonly isAiProcessing = signal<boolean>(false);
  readonly voiceSpokenText = signal<string>('');
  manualVoiceCommand = '';
  editingExpenseId: string | null = null;
  private editingOriginalAmount = 0;
  private editingOriginalAccountId = '';
  newExpenseName = '';
  newExpenseAmount = '';
  newExpenseDate = this.getTodayDateString();
  newExpenseCategoryId = '';
  newExpenseAccountId = '';
  newExpenseComments = '';

  // Add / Edit Budget Modal state (directly from Category View)
  readonly isBudgetModalOpen = signal<boolean>(false);
  readonly isBudgetSubmitting = signal<boolean>(false);
  budgetModalCategoryId = '';
  budgetModalCategoryName = '';
  budgetModalAmount: number | null = null;
  budgetModalExistingId: string | null = null;

  // Filtered expenses based on search query
  readonly filteredExpenses = computed(() => {
    const query = this.searchQuery().toLowerCase().trim();
    const list = this.expenses();
    if (!query) return list;

    return list.filter((exp) => {
      const name = (exp.expense_name || '').toLowerCase();
      const cat = this.getCategoryName(exp).toLowerCase();
      const acc = (this.getAccountName(exp) || '').toLowerCase();
      const comments = (exp.comments || '').toLowerCase();
      return name.includes(query) || cat.includes(query) || acc.includes(query) || comments.includes(query);
    });
  });

  // Computed summary values
  readonly totalExpenses = computed(() => {
    return this.filteredExpenses().reduce((sum, item) => sum + Number(item.amount || 0), 0);
  });

  readonly expenseCount = computed(() => this.filteredExpenses().length);

  readonly averageExpense = computed(() => {
    const count = this.expenseCount();
    return count > 0 ? Math.round(this.totalExpenses() / count) : 0;
  });

  readonly selectedMonthLabel = computed(() => {
    const found = this.months.find((m) => m.value === this.selectedMonth());
    return found ? found.label : '';
  });

  // Expanded category IDs in Category View
  readonly expandedCategoryIds = signal<Set<string>>(new Set<string>());

  // Category breakdown for progress bars and breakdown view
  readonly categoryBreakdown = computed<CategorySummary[]>(() => {
    const list = this.filteredExpenses();
    const total = this.totalExpenses();
    const budgets = this.categoryBudgets();
    const map = new Map<string, { id: string; name: string; total: number; count: number; expenses: Expense[] }>();

    for (const exp of list) {
      const catId = exp.category_id || 'uncategorized';
      const catName = this.getCategoryName(exp);
      const curr = map.get(catId) || { id: catId, name: catName, total: 0, count: 0, expenses: [] };
      curr.total += Number(exp.amount || 0);
      curr.count += 1;
      curr.expenses.push(exp);
      map.set(catId, curr);
    }

    // Also include any category that has a budget set for this month, even if 0 expenses logged yet
    for (const [catId, budget] of Object.entries(budgets)) {
      if (!map.has(catId) && budget.is_active) {
        const catName =
          budget.category?.category_name ||
          budget.categories?.category_name ||
          this.categories().find((c) => c.id === catId)?.category_name ||
          'Category';
        map.set(catId, { id: catId, name: catName, total: 0, count: 0, expenses: [] });
      }
    }

    return Array.from(map.values())
      .map((c) => {
        const budget = budgets[c.id] || null;
        const budgetAmount = budget ? Number(budget.amount || 0) : 0;
        const budgetPercentage = budgetAmount > 0 ? Math.round((c.total / budgetAmount) * 100) : 0;
        const budgetRemaining = budgetAmount - c.total;
        const isBudgetExceeded = budgetAmount > 0 && c.total > budgetAmount;

        return {
          ...c,
          percentage: total > 0 ? Math.round((c.total / total) * 100) : 0,
          budget,
          budgetAmount,
          budgetPercentage,
          budgetRemaining,
          isBudgetExceeded,
        };
      })
      .sort((a, b) => b.total - a.total);
  });

  readonly categoryCount = computed(() => this.categoryBreakdown().length);

  // Entire Category View collapsible card state (closed by default)
  readonly isCategoryViewExpanded = signal<boolean>(false);

  toggleCategoryViewExpand(): void {
    this.isCategoryViewExpanded.update((v) => !v);
  }

  toggleCategoryExpand(catId: string, event?: Event): void {
    if (event) event.stopPropagation();
    const current = new Set(this.expandedCategoryIds());
    if (current.has(catId)) {
      current.delete(catId);
    } else {
      current.add(catId);
    }
    this.expandedCategoryIds.set(current);
  }

  isCategoryExpanded(catId: string): boolean {
    return this.expandedCategoryIds().has(catId);
  }

  constructor() {
    addIcons({
      calendarOutline,
      calendarNumberOutline,
      walletOutline,
      cashOutline,
      receiptOutline,
      refreshOutline,
      alertCircleOutline,
      pricetagOutline,
      pricetagsOutline,
      searchOutline,
      chevronDownOutline,
      closeOutline,
      trashOutline,
      createOutline,
      ellipse,
      checkmarkCircleOutline,
      pieChartOutline,
      micOutline,
      mic,
      sparklesOutline,
      arrowForwardOutline,
      repeatOutline,
      checkmarkOutline,
    });
  }

  private hasInitialized = false;

  ngOnInit(): void {
    this.hasInitialized = true;
    void this.loadExpenses();
    void this.loadMeta();
  }

  ionViewWillEnter(): void {
    if (this.hasInitialized) {
      void this.loadExpenses();
      void this.loadMeta();
    }
  }

  getTodayDateString(): string {
    const d = new Date();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${month}-${day}`;
  }

  async loadMeta(): Promise<void> {
    const [catsRes, accsRes] = await Promise.all([
      this.expenseQuery.getCategories(),
      this.expenseQuery.getAccounts(),
    ]);

    if (catsRes.data) this.categories.set(catsRes.data);
    if (accsRes.data) this.accounts.set(accsRes.data);
  }

  onPeriodChange(event: PeriodChangeEvent): void {
    const yearChanged = this.selectedYear() !== event.year;
    const monthChanged = this.selectedMonth() !== event.month;
    if (yearChanged || monthChanged) {
      this.selectedYear.set(event.year);
      this.selectedMonth.set(event.month);
      this.loadExpenses();
    }
  }

  async loadExpenses(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);

    const year = this.selectedYear();
    const month = this.selectedMonth();

    const [expRes, bRes] = await Promise.all([
      this.expenseQuery.getExpensesByMonth(year, month),
      month > 0
        ? this.budgetQuery.getBudgetsByMonth(year, month)
        : Promise.resolve({ data: [] as Budget[], count: 0, error: null }),
    ]);

    if (expRes.error) {
      this.errorMessage.set(expRes.error);
      this.expenses.set([]);
    } else {
      this.expenses.set(expRes.data);
    }

    if (bRes.data) {
      const bMap: Record<string, Budget> = {};
      for (const b of bRes.data) {
        bMap[b.category_id] = b;
      }
      this.categoryBudgets.set(bMap);
    } else {
      this.categoryBudgets.set({});
    }

    this.loading.set(false);
  }

  async handleRefresh(event: CustomEvent): Promise<void> {
    await this.loadExpenses();
    (event.target as HTMLIonRefresherElement).complete();
  }

  getCategoryName(expense: Expense): string {
    return (
      expense.category?.category_name ||
      expense.categories?.category_name ||
      'Miscellaneous'
    );
  }

  getAccountName(expense: Expense): string | null {
    return expense.account?.account_name || expense.accounts?.account_name || null;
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

      // Pre-fill Add Expense modal
      this.isEditing.set(false);
      this.editingExpenseId = null;
      this.newExpenseName = parsed.expense_name || 'Expense';
      this.newExpenseAmount = parsed.amount ? String(parsed.amount) : '';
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

  // Open modal for Adding
  openAddExpenseModal(): void {
    this.isEditing.set(false);
    this.editingExpenseId = null;
    this.editingOriginalAmount = 0;
    this.editingOriginalAccountId = '';
    this.newExpenseName = '';
    this.newExpenseAmount = '';
    this.newExpenseDate = this.getTodayDateString();
    this.newExpenseCategoryId = '';
    this.newExpenseAccountId = '';
    this.newExpenseComments = '';
    this.selectedRepeatMonths.set(0);
    this.customRepeatMonthsInput = null;
    this.isRepeatMenuOpen.set(false);

    this.isAddModalOpen.set(true);
  }

  // Open modal for Editing
  openEditExpenseModal(expense: Expense, event: Event): void {
    event.stopPropagation();
    this.isEditing.set(true);
    this.editingExpenseId = expense.id;
    this.editingOriginalAmount = Number(expense.amount || 0);
    this.editingOriginalAccountId = expense.account_id || '';
    this.newExpenseName = expense.expense_name || '';
    this.newExpenseAmount = expense.amount != null ? String(expense.amount) : '';
    this.newExpenseDate = expense.expense_date || this.getTodayDateString();
    this.newExpenseCategoryId = expense.category_id || '';
    this.newExpenseAccountId = expense.account_id || '';
    this.newExpenseComments = expense.comments || '';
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

  getAmountEvaluation(): AmountExpressionResult {
    return evaluateAmountExpression(this.newExpenseAmount);
  }

  appendAmountOperator(op: '+' | '-' | '*' | '/', inputEl?: HTMLInputElement): void {
    const trimmed = (this.newExpenseAmount || '').trimEnd();
    if (!trimmed) {
      if (op === '-') {
        this.newExpenseAmount = '-';
      }
    } else if (/[+\-*/×÷]$/.test(trimmed)) {
      this.newExpenseAmount = `${trimmed.slice(0, -1).trimEnd()} ${op} `;
    } else {
      this.newExpenseAmount = `${trimmed} ${op} `;
    }
    inputEl?.focus();
  }

  applyAmountCalculation(): void {
    const res = this.getAmountEvaluation();
    if (res.value !== null && res.isExpression) {
      this.newExpenseAmount = String(res.value);
    }
  }

  getAccountInsufficientBalanceMessage(): string | null {
    const evaluatedAmount = this.getAmountEvaluation().value;
    if (!this.newExpenseAccountId || !evaluatedAmount || evaluatedAmount <= 0) {
      return null;
    }

    const account = this.accounts().find((a) => a.id === this.newExpenseAccountId);
    if (!account || account.is_credit_card) {
      return null;
    }

    const amount = evaluatedAmount;
    let requiredAmount = amount;

    if (this.isEditing()) {
      if (this.newExpenseAccountId === this.editingOriginalAccountId) {
        requiredAmount = Math.max(0, amount - this.editingOriginalAmount);
      }
    } else if (this.selectedRepeatMonths() > 0) {
      const baseDate = this.newExpenseDate || this.getTodayDateString();
      const currentMonthKey = this.getTodayDateString().slice(0, 7);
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

    const amountEval = this.getAmountEvaluation();
    if (amountEval.error) {
      this.showToast(amountEval.error, 'warning');
      return;
    }
    if (!amountEval.value || amountEval.value <= 0) {
      this.showToast('Please enter a valid amount (> 0)', 'warning');
      return;
    }

    const resolvedAmount = amountEval.value;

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

    this.isSubmitting.set(true);

    if (this.isEditing() && this.editingExpenseId) {
      const updates: UpdateExpenseDTO = {
        expense_name: this.newExpenseName.trim(),
        amount: resolvedAmount,
        expense_date: this.newExpenseDate,
        category_id: this.newExpenseCategoryId,
        account_id: this.newExpenseAccountId,
        comments: this.newExpenseComments.trim() || null,
      };

      const { error } = await this.expenseQuery.updateExpense(this.editingExpenseId, updates);
      this.isSubmitting.set(false);

      if (error) {
        this.showToast(error, 'danger');
      } else {
        this.showToast('Expense updated and account balance synced!', 'success');
        this.closeAddExpenseModal();
        await Promise.all([this.loadExpenses(), this.loadMeta()]);
      }
    } else {
      const payload: CreateExpenseDTO = {
        expense_name: this.newExpenseName.trim(),
        amount: resolvedAmount,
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
        this.isSubmitting.set(false);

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
              : `Expense added for this month + next ${repeatMonths} ${repeatMonths === 1 ? 'month' : 'months'}!`;
          this.showToast(msg, 'success');
          this.closeAddExpenseModal();
          await Promise.all([this.loadExpenses(), this.loadMeta()]);
        }
        return;
      }

      const { error } = await this.expenseQuery.createExpense(payload);
      this.isSubmitting.set(false);

      if (error) {
        this.showToast(error, 'danger');
      } else {
        this.showToast('Expense added and deducted from your account!', 'success');
        this.closeAddExpenseModal();
        await Promise.all([this.loadExpenses(), this.loadMeta()]);
      }
    }
  }

  async onDeleteExpense(expense: Expense, event: Event): Promise<void> {
    event.stopPropagation();
    const confirmed = await this.confirmDialog.confirm({
      eyebrow: 'DELETE EXPENSE',
      title: 'Delete Expense?',
      message: `Are you sure you want to delete "${expense.expense_name}" (₹${expense.amount})?`,
      confirmText: 'Delete',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!confirmed) return;

    const { success, error } = await this.expenseQuery.deleteExpense(expense.id, true);
    if (success) {
      this.showToast('Expense removed', 'success');
      await Promise.all([this.loadExpenses(), this.loadMeta()]);
    } else {
      this.showToast(`Error: ${error}`, 'danger');
    }
  }

  // -----------------------------------------------------------------
  // Category Budget Actions (Add / Edit directly from Category View)
  // -----------------------------------------------------------------
  openBudgetModal(cat: CategorySummary, event: Event): void {
    event.stopPropagation();
    this.budgetModalCategoryId = cat.id;
    this.budgetModalCategoryName = cat.name;

    if (cat.budget) {
      this.budgetModalExistingId = cat.budget.id;
      this.budgetModalAmount = cat.budget.amount;
    } else {
      this.budgetModalExistingId = null;
      this.budgetModalAmount = null;
    }

    this.isBudgetModalOpen.set(true);
  }

  closeBudgetModal(): void {
    this.isBudgetModalOpen.set(false);
  }

  async onSaveBudgetFromCategoryView(): Promise<void> {
    if (!this.budgetModalAmount || this.budgetModalAmount <= 0) {
      this.showToast('Please enter a valid budget amount (> 0)', 'warning');
      return;
    }

    this.isBudgetSubmitting.set(true);
    const year = this.selectedYear();
    const month = this.selectedMonth();

    if (this.budgetModalExistingId) {
      const { error } = await this.budgetQuery.updateBudget(this.budgetModalExistingId, {
        amount: Number(this.budgetModalAmount),
      });
      this.isBudgetSubmitting.set(false);

      if (error) {
        this.showToast(`Error: ${error}`, 'danger');
      } else {
        this.showToast(`Budget for ${this.budgetModalCategoryName} updated!`, 'success');
        this.closeBudgetModal();
        await this.loadExpenses();
      }
    } else {
      const { error } = await this.budgetQuery.createBudget({
        category_id: this.budgetModalCategoryId,
        year,
        month,
        amount: Number(this.budgetModalAmount),
        is_active: true,
      });
      this.isBudgetSubmitting.set(false);

      if (error) {
        this.showToast(`Error: ${error}`, 'danger');
      } else {
        this.showToast(`Budget for ${this.budgetModalCategoryName} set!`, 'success');
        this.closeBudgetModal();
        await this.loadExpenses();
      }
    }
  }

  async onDeleteBudgetFromCategoryView(): Promise<void> {
    if (!this.budgetModalExistingId) return;
    const confirmed = await this.confirmDialog.confirm({
      eyebrow: 'REMOVE BUDGET',
      title: 'Remove Category Budget?',
      message: `Are you sure you want to remove the budget for "${this.budgetModalCategoryName}"?`,
      confirmText: 'Remove',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!confirmed) return;

    this.isBudgetSubmitting.set(true);
    const { success, error } = await this.budgetQuery.deleteBudget(this.budgetModalExistingId, true);
    this.isBudgetSubmitting.set(false);

    if (success) {
      this.showToast('Budget removed', 'success');
      this.closeBudgetModal();
      await this.loadExpenses();
    } else {
      this.showToast(`Error: ${error}`, 'danger');
    }
  }

  private async showToast(message: string, color: 'success' | 'warning' | 'danger'): Promise<void> {
    await this.toastService.show(message, color);
  }
}
