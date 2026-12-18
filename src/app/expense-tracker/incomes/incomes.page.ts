import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import type { OnInit } from '@angular/core';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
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
  alertCircleOutline,
  calendarNumberOutline,
  calendarOutline,
  cashOutline,
  chevronDownOutline,
  closeOutline,
  createOutline,
  refreshOutline,
  searchOutline,
  trashOutline,
  trendingUpOutline,
  walletOutline,
} from 'ionicons/icons';

import { HeaderComponent } from '../../common/components/header/header.component';
import type { PeriodChangeEvent } from '../../common/components/period-filter/period-filter.component';
import { PeriodFilterComponent } from '../../common/components/period-filter/period-filter.component';
import { PeriodSwipeDirective } from '../../common/directives/period-swipe.directive';
import { ConfirmDialogService } from '../../common/services/confirm-dialog.service';
import { ToastService } from '../../common/services/toast.service';
import type { CreateIncomeDTO, UpdateIncomeDTO } from '../database-queries/income.query';
import { IncomeQueryService } from '../database-queries/income.query';
import type { Account, Income } from '../models/database.types';

export interface MonthOption {
  value: number;
  label: string;
}

@Component({
  selector: 'app-incomes',
  templateUrl: './incomes.page.html',
  styleUrls: ['./incomes.page.scss'],
  imports: [
    CommonModule,
    DecimalPipe,
    DatePipe,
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
export class IncomesPage implements OnInit {
  private readonly incomeQuery = inject(IncomeQueryService);
  private readonly toastService = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  private readonly today = new Date();

  // Selected year and month (defaults to current year & current month)
  readonly selectedYear = signal<number>(this.today.getFullYear());
  readonly selectedMonth = signal<number>(this.today.getMonth() + 1);

  // Search filter inside the period
  readonly searchQuery = signal<string>('');

  // Available year options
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

  // 12 months
  readonly months: MonthOption[] = [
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

  // Data signals
  readonly incomes = signal<Income[]>([]);
  readonly accounts = signal<Account[]>([]);
  readonly loading = signal<boolean>(true);
  readonly errorMessage = signal<string | null>(null);

  // Add / Edit Income Modal state
  readonly isAddModalOpen = signal<boolean>(false);
  readonly isEditing = signal<boolean>(false);
  readonly isSubmitting = signal<boolean>(false);
  editingIncomeId: string | null = null;
  newIncomeSource = '';
  newIncomeAmount: number | null = null;
  newIncomeDate = this.getTodayDateString();
  newIncomeAccountId = '';
  newIncomeComments = '';

  // Filtered incomes based on search query
  readonly filteredIncomes = computed(() => {
    const query = this.searchQuery().toLowerCase().trim();
    const list = this.incomes();
    if (!query) return list;

    return list.filter((inc) => {
      const source = (inc.income_source || '').toLowerCase();
      const acc = (this.getAccountName(inc) || '').toLowerCase();
      const comments = (inc.comments || '').toLowerCase();
      return source.includes(query) || acc.includes(query) || comments.includes(query);
    });
  });

  // Computed summary values
  readonly totalIncomes = computed(() => {
    return this.filteredIncomes().reduce((sum, item) => sum + Number(item.amount || 0), 0);
  });

  readonly incomeCount = computed(() => this.filteredIncomes().length);

  readonly averageIncome = computed(() => {
    const count = this.incomeCount();
    return count > 0 ? Math.round(this.totalIncomes() / count) : 0;
  });

  readonly selectedMonthLabel = computed(() => {
    const found = this.months.find((m) => m.value === this.selectedMonth());
    return found ? found.label : '';
  });

  constructor() {
    addIcons({
      calendarOutline,
      calendarNumberOutline,
      walletOutline,
      cashOutline,
      trendingUpOutline,
      refreshOutline,
      alertCircleOutline,
      searchOutline,
      chevronDownOutline,
      closeOutline,
      trashOutline,
      createOutline,
    });
  }

  ngOnInit(): void {
    void this.loadIncomes();
    void this.loadAccounts();
  }

  getTodayDateString(): string {
    const d = new Date();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${month}-${day}`;
  }

  async loadAccounts(): Promise<void> {
    const res = await this.incomeQuery.getAccounts();
    if (res.data) {
      this.accounts.set(res.data);
    }
  }

  onPeriodChange(event: PeriodChangeEvent): void {
    const yearChanged = this.selectedYear() !== event.year;
    const monthChanged = this.selectedMonth() !== event.month;
    if (yearChanged || monthChanged) {
      this.selectedYear.set(event.year);
      this.selectedMonth.set(event.month);
      void this.loadIncomes();
    }
  }

  async loadIncomes(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);

    const year = this.selectedYear();
    const month = this.selectedMonth();
    const res = await this.incomeQuery.getIncomesByMonth(year, month);

    if (res.error) {
      this.errorMessage.set(res.error);
      this.incomes.set([]);
    } else {
      this.incomes.set(res.data);
    }

    this.loading.set(false);
  }

  async handleRefresh(event: CustomEvent): Promise<void> {
    await Promise.all([this.loadIncomes(), this.loadAccounts()]);
    (event.target as HTMLIonRefresherElement).complete();
  }

  getAccountName(income: Income): string | null {
    return (
      income.account?.account_name ||
      income.accounts?.account_name ||
      this.accounts().find((a) => a.id === income.account_id)?.account_name ||
      null
    );
  }

  openAddIncomeModal(): void {
    this.isEditing.set(false);
    this.editingIncomeId = null;
    this.newIncomeSource = '';
    this.newIncomeAmount = null;
    this.newIncomeDate = this.getTodayDateString();
    this.newIncomeAccountId = '';
    this.newIncomeComments = '';

    this.isAddModalOpen.set(true);
  }

  openEditIncomeModal(income: Income, event: Event): void {
    event.stopPropagation();
    this.isEditing.set(true);
    this.editingIncomeId = income.income_id;
    this.newIncomeSource = income.income_source || '';
    this.newIncomeAmount = income.amount;
    this.newIncomeDate = income.income_date || this.getTodayDateString();
    this.newIncomeAccountId = income.account_id || '';
    this.newIncomeComments = income.comments || '';

    this.isAddModalOpen.set(true);
  }

  closeAddIncomeModal(): void {
    this.isAddModalOpen.set(false);
  }

  async onSaveIncome(): Promise<void> {
    if (!this.newIncomeSource.trim()) {
      await this.showToast('Please enter an income name / source', 'warning');
      return;
    }

    if (!this.newIncomeAmount || this.newIncomeAmount <= 0) {
      await this.showToast('Please enter a valid amount (> 0)', 'warning');
      return;
    }

    if (!this.newIncomeDate) {
      await this.showToast('Please select a date', 'warning');
      return;
    }

    if (!this.newIncomeAccountId) {
      await this.showToast('Please select an account', 'warning');
      return;
    }

    this.isSubmitting.set(true);

    if (this.isEditing() && this.editingIncomeId) {
      const updates: UpdateIncomeDTO = {
        income_source: this.newIncomeSource.trim(),
        amount: Number(this.newIncomeAmount),
        income_date: this.newIncomeDate,
        account_id: this.newIncomeAccountId,
        comments: this.newIncomeComments.trim() || null,
      };

      const { error, warning } = await this.incomeQuery.updateIncome(this.editingIncomeId, updates);
      this.isSubmitting.set(false);

      if (error) {
        await this.showToast(`Error: ${error}`, 'danger');
      } else {
        await this.showToast(
          warning
            ? `Income updated, but account balance sync failed: ${warning}`
            : 'Income updated and account balance synced!',
          warning ? 'warning' : 'success'
        );
        this.closeAddIncomeModal();
        await Promise.all([this.loadIncomes(), this.loadAccounts()]);
      }
    } else {
      const payload: CreateIncomeDTO = {
        income_source: this.newIncomeSource.trim(),
        amount: Number(this.newIncomeAmount),
        income_date: this.newIncomeDate,
        account_id: this.newIncomeAccountId,
        comments: this.newIncomeComments.trim() || null,
        is_active: true,
      };

      const { error, warning } = await this.incomeQuery.createIncome(payload);
      this.isSubmitting.set(false);

      if (error) {
        await this.showToast(`Error: ${error}`, 'danger');
      } else {
        await this.showToast(
          warning
            ? `Income saved, but account balance sync failed: ${warning}`
            : 'Income added and credited to your account!',
          warning ? 'warning' : 'success'
        );
        this.closeAddIncomeModal();
        await Promise.all([this.loadIncomes(), this.loadAccounts()]);
      }
    }
  }

  async onDeleteIncome(income: Income, event: Event): Promise<void> {
    event.stopPropagation();
    const confirmed = await this.confirmDialog.confirm({
      eyebrow: 'DELETE INCOME',
      title: 'Delete Income?',
      message: `Are you sure you want to delete "${income.income_source}" (₹${income.amount})?`,
      confirmText: 'Delete',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!confirmed) return;

    const { success, error, warning } = await this.incomeQuery.deleteIncome(income.income_id, true);
    if (success) {
      await this.showToast(
        warning
          ? `Income removed, but account balance sync failed: ${warning}`
          : 'Income removed and account balance updated!',
        warning ? 'warning' : 'success'
      );
      await Promise.all([this.loadIncomes(), this.loadAccounts()]);
    } else {
      await this.showToast(`Error: ${error}`, 'danger');
    }
  }

  private async showToast(message: string, color: 'success' | 'warning' | 'danger'): Promise<void> {
    await this.toastService.show(message, color);
  }
}
