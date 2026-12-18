import { CommonModule } from '@angular/common';
import type { OnInit} from '@angular/core';
import { Component, inject, signal, computed } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  IonContent,
  IonSpinner,
  IonRefresher,
  IonRefresherContent,
  IonModal,
  IonIcon,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  pieChartOutline,
  calendarOutline,
  createOutline,
  trashOutline,
  closeOutline,
  refreshOutline,
  alertCircleOutline,
  searchOutline,
  checkmarkCircleOutline,
  walletOutline,
  trendingUpOutline,
  trendingDownOutline,
  chevronDownOutline,
  alertOutline,
  repeatOutline,
  checkmarkOutline,
} from 'ionicons/icons';

import { HeaderComponent } from '../../common/components/header/header.component';
import type { PeriodChangeEvent } from '../../common/components/period-filter/period-filter.component';
import { PeriodFilterComponent } from '../../common/components/period-filter/period-filter.component';
import { PeriodSwipeDirective } from '../../common/directives/period-swipe.directive';
import { ConfirmDialogService } from '../../common/services/confirm-dialog.service';
import { ToastService } from '../../common/services/toast.service';
import type { CreateBudgetDTO, UpdateBudgetDTO } from '../database-queries/budget.query';
import { BudgetQueryService } from '../database-queries/budget.query';
import { REPEAT_MONTH_OPTIONS } from '../database-queries/expense.query';
import type { Budget, Category } from '../models/database.types';

export interface MonthOption {
  value: number;
  label: string;
}

@Component({
  selector: 'app-budgets',
  templateUrl: './budgets.page.html',
  styleUrls: ['./budgets.page.scss'],
  imports: [
    CommonModule,
    FormsModule,
    HeaderComponent,
    PeriodFilterComponent,
    PeriodSwipeDirective,
    IonContent,
    IonSpinner,
    IonRefresher,
    IonRefresherContent,
    IonModal,
    IonIcon,
  ],
})
export class BudgetsPage implements OnInit {
  private readonly budgetQuery = inject(BudgetQueryService);
  private readonly toastService = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  private readonly today = new Date();

  // Selected period
  readonly selectedYear = signal<number>(this.today.getFullYear());
  readonly selectedMonth = signal<number>(this.today.getMonth() + 1);

  // Data signals
  readonly budgets = signal<Budget[]>([]);
  readonly userCategories = signal<Category[]>([]);
  readonly categorySpending = signal<Record<string, number>>({});
  readonly categoryMonthlySpending = signal<Record<string, number>>({});
  readonly loading = signal<boolean>(true);
  readonly errorMessage = signal<string | null>(null);
  readonly searchQuery = signal<string>('');

  // Modal State for Add / Edit
  readonly isModalOpen = signal<boolean>(false);
  readonly isEditing = signal<boolean>(false);
  readonly isSubmitting = signal<boolean>(false);
  readonly repeatMonthOptions = REPEAT_MONTH_OPTIONS;
  readonly selectedRepeatMonths = signal<number>(0);
  readonly isRepeatMenuOpen = signal<boolean>(false);
  customRepeatMonthsInput: number | null = null;
  editingBudgetId: string | null = null;

  // Form Fields
  formCategoryId = '';
  formAmount: number | null = null;
  formYear = this.today.getFullYear();
  formMonth = this.today.getMonth() + 1;
  formIsActive = true;

  // Years & Months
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

  readonly modalMonths: MonthOption[] = [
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

  readonly months: MonthOption[] = [
    { value: 0, label: 'All Months' },
    ...this.modalMonths,
  ];

  // Month label
  readonly selectedMonthLabel = computed(() => {
    const found = this.months.find((m) => m.value === this.selectedMonth());
    return found ? found.label : '';
  });

  // Filtered budgets by search query
  readonly filteredBudgets = computed(() => {
    const query = this.searchQuery().toLowerCase().trim();
    const list = this.budgets();
    if (!query) return list;

    return list.filter((b) => {
      const catName = this.getCategoryName(b).toLowerCase();
      return catName.includes(query);
    });
  });

  // Summary Metrics
  readonly totalBudget = computed(() => {
    return this.filteredBudgets().reduce((sum, b) => sum + Number(b.amount || 0), 0);
  });

  readonly totalSpent = computed(() => {
    return this.filteredBudgets().reduce((sum, b) => {
      return sum + this.getSpent(b);
    }, 0);
  });

  readonly totalRemaining = computed(() => {
    return this.totalBudget() - this.totalSpent();
  });

  readonly overallPercentage = computed(() => {
    const budget = this.totalBudget();
    if (budget <= 0) return 0;
    return Math.round((this.totalSpent() / budget) * 100);
  });

  constructor() {
    addIcons({
      pieChartOutline,
      calendarOutline,
      createOutline,
      trashOutline,
      closeOutline,
      refreshOutline,
      alertCircleOutline,
      searchOutline,
      checkmarkCircleOutline,
      walletOutline,
      trendingUpOutline,
      trendingDownOutline,
      chevronDownOutline,
      alertOutline,
      repeatOutline,
      checkmarkOutline,
    });
  }

  ngOnInit(): void {
    this.loadData();
    this.loadUserCategories();
  }

  async loadUserCategories(): Promise<void> {
    const { data } = await this.budgetQuery.getUserCategories();
    if (data) {
      this.userCategories.set(data);
      if (data.length > 0 && !this.formCategoryId) {
        this.formCategoryId = data[0].id;
      }
    }
  }

  async loadData(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);

    const year = this.selectedYear();
    const month = this.selectedMonth();

    if (month === 0) {
      const [budgetRes, yearlySpendingMap] = await Promise.all([
        this.budgetQuery.getBudgetsByMonth(year, 0),
        this.budgetQuery.getCategoryMonthlySpendingForYear(year),
      ]);

      if (budgetRes.error) {
        this.errorMessage.set(budgetRes.error);
        this.budgets.set([]);
      } else {
        this.budgets.set(budgetRes.data);
      }

      this.categoryMonthlySpending.set(yearlySpendingMap);
      this.categorySpending.set({});
    } else {
      const [budgetRes, spendingMap] = await Promise.all([
        this.budgetQuery.getBudgetsByMonth(year, month),
        this.budgetQuery.getCategorySpendingForMonth(year, month),
      ]);

      if (budgetRes.error) {
        this.errorMessage.set(budgetRes.error);
        this.budgets.set([]);
      } else {
        this.budgets.set(budgetRes.data);
      }

      this.categorySpending.set(spendingMap);
      this.categoryMonthlySpending.set({});
    }

    this.loading.set(false);
  }

  async handleRefresh(event: CustomEvent): Promise<void> {
    await Promise.all([this.loadData(), this.loadUserCategories()]);
    (event.target as HTMLIonRefresherElement).complete();
  }

  onPeriodChange(event: PeriodChangeEvent): void {
    const yearChanged = this.selectedYear() !== event.year;
    const monthChanged = this.selectedMonth() !== event.month;
    if (yearChanged || monthChanged) {
      this.selectedYear.set(event.year);
      this.selectedMonth.set(event.month);
      this.loadData();
    }
  }

  getCategoryName(b: Budget): string {
    return (
      b.category?.category_name ||
      b.categories?.category_name ||
      this.userCategories().find((c) => c.id === b.category_id)?.category_name ||
      'Category'
    );
  }

  getSpent(b: Budget): number {
    if (this.selectedMonth() === 0) {
      return this.categoryMonthlySpending()[`${b.category_id}::${b.month}`] || 0;
    }
    return this.categorySpending()[b.category_id] || 0;
  }

  getMonthLabel(monthNum: number): string {
    const found = this.modalMonths.find((m) => m.value === monthNum);
    return found ? found.label : '';
  }

  getRemaining(b: Budget): number {
    return Number(b.amount || 0) - this.getSpent(b);
  }

  getPercentage(b: Budget): number {
    const amount = Number(b.amount || 0);
    if (amount <= 0) return 0;
    const spent = this.getSpent(b);
    return Math.round((spent / amount) * 100);
  }

  isExceeded(b: Budget): boolean {
    return this.getSpent(b) > Number(b.amount || 0);
  }

  getAbsoluteRemaining(b: Budget): number {
    return Math.abs(this.getRemaining(b));
  }

  getExceededAmount(b: Budget): number {
    return Math.max(0, this.getSpent(b) - Number(b.amount || 0));
  }

  getAbsoluteTotalRemaining(): number {
    return Math.abs(this.totalRemaining());
  }

  // Open modal for Adding
  openAddModal(): void {
    this.isEditing.set(false);
    this.editingBudgetId = null;
    this.formAmount = null;
    this.formYear = this.selectedYear();
    this.formMonth = this.selectedMonth() > 0 ? this.selectedMonth() : this.today.getMonth() + 1;
    this.formIsActive = true;
    this.selectedRepeatMonths.set(0);
    this.customRepeatMonthsInput = null;
    this.isRepeatMenuOpen.set(false);

    if (this.userCategories().length > 0 && !this.formCategoryId) {
      this.formCategoryId = this.userCategories()[0].id;
    }

    this.isModalOpen.set(true);
  }

  // Open modal for Editing
  openEditModal(budget: Budget, event: Event): void {
    event.stopPropagation();
    this.isEditing.set(true);
    this.editingBudgetId = budget.id;
    this.formCategoryId = budget.category_id;
    this.formAmount = budget.amount;
    this.formYear = budget.year;
    this.formMonth = budget.month;
    this.formIsActive = budget.is_active;
    this.selectedRepeatMonths.set(0);
    this.customRepeatMonthsInput = null;
    this.isRepeatMenuOpen.set(false);
    this.isModalOpen.set(true);
  }

  closeModal(): void {
    this.isRepeatMenuOpen.set(false);
    this.isModalOpen.set(false);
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

  // Save (Create or Update)
  async onSaveBudget(): Promise<void> {
    if (!this.formCategoryId) {
      this.showToast('Please select a category', 'warning');
      return;
    }

    if (!this.formAmount || this.formAmount <= 0) {
      this.showToast('Please enter a valid budget amount (> 0)', 'warning');
      return;
    }

    this.isSubmitting.set(true);

    if (this.isEditing() && this.editingBudgetId) {
      const updates: UpdateBudgetDTO = {
        category_id: this.formCategoryId,
        year: Number(this.formYear),
        month: Number(this.formMonth),
        amount: Number(this.formAmount),
        is_active: this.formIsActive,
      };

      const { error } = await this.budgetQuery.updateBudget(this.editingBudgetId, updates);
      this.isSubmitting.set(false);

      if (error) {
        this.showToast(`Error: ${error}`, 'danger');
      } else {
        this.showToast('Budget updated successfully!', 'success');
        this.closeModal();
        await this.loadData();
      }
    } else {
      const payload: CreateBudgetDTO = {
        category_id: this.formCategoryId,
        year: Number(this.formYear),
        month: Number(this.formMonth),
        amount: Number(this.formAmount),
        is_active: this.formIsActive,
      };

      const repeatMonths = this.selectedRepeatMonths();

      if (repeatMonths > 0) {
        const { addedCount, skippedCount, error } = await this.budgetQuery.createRecurringBudgets(
          payload,
          repeatMonths
        );
        this.isSubmitting.set(false);

        if (error) {
          this.showToast(`Error: ${error}`, 'danger');
        } else if (addedCount === 0) {
          this.showToast(
            `All ${skippedCount} selected months already have an active budget for this category.`,
            'warning'
          );
        } else {
          const msg =
            skippedCount > 0
              ? `Budget allocated for ${addedCount} new ${addedCount === 1 ? 'month' : 'months'} (skipped ${skippedCount} existing).`
              : `Budget allocated for this month + next ${repeatMonths} ${repeatMonths === 1 ? 'month' : 'months'}!`;
          this.showToast(msg, 'success');
          this.closeModal();
          await this.loadData();
        }
        return;
      }

      const { error } = await this.budgetQuery.createBudget(payload);
      this.isSubmitting.set(false);

      if (error) {
        this.showToast(`Error: ${error}`, 'danger');
      } else {
        this.showToast('Budget set successfully!', 'success');
        this.closeModal();
        await this.loadData();
      }
    }
  }

  // Delete
  async onDeleteBudget(budget: Budget, event: Event): Promise<void> {
    event.stopPropagation();
    const catName = this.getCategoryName(budget);
    const confirmed = await this.confirmDialog.confirm({
      eyebrow: 'DELETE BUDGET',
      title: 'Delete Budget?',
      message: `Are you sure you want to delete the budget for "${catName}" (₹${budget.amount})?`,
      confirmText: 'Delete',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!confirmed) return;

    const { success, error } = await this.budgetQuery.deleteBudget(budget.id, true);

    if (success) {
      this.showToast('Budget deleted', 'success');
      await this.loadData();
    } else {
      this.showToast(`Error: ${error}`, 'danger');
    }
  }

  private async showToast(message: string, color: 'success' | 'warning' | 'danger'): Promise<void> {
    await this.toastService.show(message, color);
  }
}
