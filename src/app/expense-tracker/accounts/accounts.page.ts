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
  cardOutline,
  walletOutline,
  businessOutline,
  createOutline,
  trashOutline,
  closeOutline,
  refreshOutline,
  alertCircleOutline,
  searchOutline,
  checkmarkCircleOutline,
  swapHorizontalOutline,
  swapVerticalOutline,
  calendarOutline,
  chevronDownOutline,
  receiptOutline,
  pricetagsOutline,
} from 'ionicons/icons';

import { HeaderComponent } from '../../common/components/header/header.component';
import type { PeriodChangeEvent } from '../../common/components/period-filter/period-filter.component';
import { PeriodFilterComponent } from '../../common/components/period-filter/period-filter.component';
import { PeriodSwipeDirective } from '../../common/directives/period-swipe.directive';
import { ConfirmDialogService } from '../../common/services/confirm-dialog.service';
import { ToastService } from '../../common/services/toast.service';
import type { CreateAccountDTO, UpdateAccountDTO } from '../database-queries/account.query';
import { AccountQueryService } from '../database-queries/account.query';
import { ExpenseQueryService } from '../database-queries/expense.query';
import type { Account, Expense } from '../models/database.types';

export interface AccountMonthOption {
  value: number;
  label: string;
}

export interface AccountCategoryBreakdownItem {
  id: string;
  name: string;
  total: number;
  count: number;
  percentage: number;
  expenses: Expense[];
}

@Component({
  selector: 'app-accounts',
  templateUrl: './accounts.page.html',
  styleUrls: ['./accounts.page.scss'],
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
export class AccountsPage implements OnInit, ViewWillEnter {
  private readonly accountQuery = inject(AccountQueryService);
  private readonly expenseQuery = inject(ExpenseQueryService);
  private readonly toastService = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  private readonly today = new Date();

  readonly accounts = signal<Account[]>([]);
  readonly loading = signal<boolean>(true);
  readonly errorMessage = signal<string | null>(null);
  readonly searchQuery = signal<string>('');

  // Expense history filter (defaults to current year & current month; month 0 = All Months)
  readonly selectedYear = signal<number>(this.today.getFullYear());
  readonly selectedMonth = signal<number>(this.today.getMonth() + 1);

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

  readonly months: AccountMonthOption[] = [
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
    const monthOpt = this.months.find((m) => m.value === this.selectedMonth());
    const monthLabel = monthOpt ? monthOpt.label : '';
    return `${monthLabel} ${this.selectedYear()}`;
  });

  // Expandable Account Expense History State
  readonly expandedAccountIds = signal<Set<string>>(new Set<string>());
  readonly accountExpenses = signal<Record<string, Expense[]>>({});
  readonly loadingAccountExpenses = signal<Record<string, boolean>>({});
  readonly accountViewMode = signal<Record<string, 'list' | 'category'>>({});
  readonly expandedAccountCategoryKeys = signal<Set<string>>(new Set<string>());

  // Modal State for Add / Edit
  readonly isModalOpen = signal<boolean>(false);
  readonly isEditing = signal<boolean>(false);
  readonly isSubmitting = signal<boolean>(false);
  editingAccountId: string | null = null;

  // Form Fields
  accountName = '';
  availableBalance: number | null = null;
  isCreditCard = false;
  isActive = true;

  // Modal State for Self Transfer
  readonly isTransferModalOpen = signal<boolean>(false);
  readonly isTransferSubmitting = signal<boolean>(false);
  transferFromAccountId = '';
  transferToAccountId = '';
  transferAmount: number | null = null;

  // Active accounts for self-transfer dropdowns
  readonly activeBankAccounts = computed(() => {
    return this.accounts().filter((acc) => acc.is_active !== false && !acc.is_credit_card);
  });

  readonly activeAccounts = computed(() => {
    return this.accounts().filter((acc) => acc.is_active !== false);
  });

  // Filtered accounts
  readonly filteredAccounts = computed(() => {
    const query = this.searchQuery().toLowerCase().trim();
    const list = this.accounts();
    if (!query) return list;

    return list.filter((acc) => acc.account_name.toLowerCase().includes(query));
  });

  // Summary Metrics
  readonly totalBalance = computed(() => {
    return this.accounts().reduce((sum, acc) => sum + Number(acc.available_balance || 0), 0);
  });

  readonly totalCount = computed(() => this.accounts().length);

  readonly creditCardCount = computed(() => {
    return this.accounts().filter((acc) => acc.is_credit_card).length;
  });

  constructor() {
    addIcons({
      cardOutline,
      walletOutline,
      businessOutline,
      createOutline,
      trashOutline,
      closeOutline,
      refreshOutline,
      alertCircleOutline,
      searchOutline,
      checkmarkCircleOutline,
      swapHorizontalOutline,
      swapVerticalOutline,
      calendarOutline,
      chevronDownOutline,
      receiptOutline,
      pricetagsOutline,
    });
  }

  private hasInitialized = false;

  ngOnInit(): void {
    this.hasInitialized = true;
    void this.loadAccounts();
  }

  ionViewWillEnter(): void {
    if (this.hasInitialized) {
      void this.loadAccounts(false);
      void this.reloadExpandedAccountExpenses();
    }
  }

  async loadAccounts(showSpinner: boolean = true): Promise<void> {
    if (showSpinner) {
      this.loading.set(true);
    }
    this.errorMessage.set(null);

    const { data, error } = await this.accountQuery.getAccounts();

    if (error) {
      this.errorMessage.set(error);
      this.accounts.set([]);
    } else {
      this.accounts.set(data);
    }

    this.loading.set(false);
  }

  async handleRefresh(event: CustomEvent): Promise<void> {
    this.accountExpenses.set({});
    await Promise.all([this.loadAccounts(), this.reloadExpandedAccountExpenses()]);
    (event.target as HTMLIonRefresherElement).complete();
  }

  // -----------------------------------------------------------------
  // Period Filter & Account Expenses Accordion
  // -----------------------------------------------------------------
  onPeriodChange(event: PeriodChangeEvent): void {
    const yearChanged = this.selectedYear() !== event.year;
    const monthChanged = this.selectedMonth() !== event.month;
    if (yearChanged || monthChanged) {
      this.selectedYear.set(event.year);
      this.selectedMonth.set(event.month);
      this.accountExpenses.set({});
      void this.reloadExpandedAccountExpenses();
    }
  }

  private async fetchExpensesForAccount(accountId: string): Promise<void> {
    this.loadingAccountExpenses.update((m) => ({ ...m, [accountId]: true }));
    const { data } = await this.expenseQuery.getExpensesByAccount(
      accountId,
      this.selectedYear(),
      this.selectedMonth()
    );
    this.accountExpenses.update((m) => ({ ...m, [accountId]: data }));
    this.loadingAccountExpenses.update((m) => ({ ...m, [accountId]: false }));
  }

  private async reloadExpandedAccountExpenses(): Promise<void> {
    const expanded = Array.from(this.expandedAccountIds());
    if (expanded.length === 0) return;
    await Promise.all(expanded.map((accId) => this.fetchExpensesForAccount(accId)));
  }

  async toggleAccountExpand(acc: Account, event?: Event): Promise<void> {
    if (event) event.stopPropagation();

    const current = new Set(this.expandedAccountIds());
    const isOpening = !current.has(acc.id);

    if (isOpening) {
      current.add(acc.id);
      this.expandedAccountIds.set(current);
      if (!this.accountExpenses()[acc.id]) {
        await this.fetchExpensesForAccount(acc.id);
      }
    } else {
      current.delete(acc.id);
      this.expandedAccountIds.set(current);
    }
  }

  isAccountExpanded(accountId: string): boolean {
    return this.expandedAccountIds().has(accountId);
  }

  getAccountViewMode(accountId: string): 'list' | 'category' {
    return this.accountViewMode()[accountId] || 'list';
  }

  setAccountViewMode(accountId: string, mode: 'list' | 'category', event: Event): void {
    event.stopPropagation();
    this.accountViewMode.update((m) => ({ ...m, [accountId]: mode }));
  }

  getAccountExpensesTotal(accountId: string): number {
    const list = this.accountExpenses()[accountId] || [];
    return list.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  }

  getExpenseCategoryName(exp: Expense): string {
    return exp.categories?.category_name || exp.category?.category_name || 'Miscellaneous';
  }

  getAccountCategoryBreakdown(accountId: string): AccountCategoryBreakdownItem[] {
    const list = this.accountExpenses()[accountId] || [];
    const total = this.getAccountExpensesTotal(accountId);
    const map = new Map<
      string,
      { id: string; name: string; total: number; count: number; expenses: Expense[] }
    >();

    for (const exp of list) {
      const catId = exp.category_id || 'uncategorized';
      const catName = this.getExpenseCategoryName(exp);
      const curr = map.get(catId) || { id: catId, name: catName, total: 0, count: 0, expenses: [] };
      curr.total += Number(exp.amount || 0);
      curr.count += 1;
      curr.expenses.push(exp);
      map.set(catId, curr);
    }

    return Array.from(map.values())
      .map((item) => ({
        ...item,
        percentage: total > 0 ? Math.round((item.total / total) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total);
  }

  toggleAccountCategoryExpand(accountId: string, categoryId: string, event: Event): void {
    event.stopPropagation();
    const key = `${accountId}::${categoryId}`;
    const current = new Set(this.expandedAccountCategoryKeys());
    if (current.has(key)) {
      current.delete(key);
    } else {
      current.add(key);
    }
    this.expandedAccountCategoryKeys.set(current);
  }

  isAccountCategoryExpanded(accountId: string, categoryId: string): boolean {
    return this.expandedAccountCategoryKeys().has(`${accountId}::${categoryId}`);
  }

  // Open modal for Adding
  openAddModal(): void {
    this.isEditing.set(false);
    this.editingAccountId = null;
    this.accountName = '';
    this.availableBalance = null;
    this.isCreditCard = false;
    this.isActive = true;
    this.isModalOpen.set(true);
  }

  // Open modal for Editing
  openEditModal(acc: Account, event: Event): void {
    event.stopPropagation();
    this.isEditing.set(true);
    this.editingAccountId = acc.id;
    this.accountName = acc.account_name;
    this.availableBalance = acc.available_balance;
    this.isCreditCard = acc.is_credit_card;
    this.isActive = acc.is_active;
    this.isModalOpen.set(true);
  }

  closeModal(): void {
    this.isModalOpen.set(false);
  }

  // Save (Create or Update)
  async onSaveAccount(): Promise<void> {
    if (!this.accountName.trim()) {
      this.showToast('Please enter an account name', 'warning');
      return;
    }

    if (this.availableBalance === null || isNaN(this.availableBalance)) {
      this.showToast('Please enter a valid balance', 'warning');
      return;
    }

    this.isSubmitting.set(true);

    if (this.isEditing() && this.editingAccountId) {
      // Update
      const updates: UpdateAccountDTO = {
        account_name: this.accountName.trim(),
        available_balance: Number(this.availableBalance),
        is_credit_card: this.isCreditCard,
        is_active: this.isActive,
      };

      const { error } = await this.accountQuery.updateAccount(this.editingAccountId, updates);
      this.isSubmitting.set(false);

      if (error) {
        this.showToast(`Error: ${error}`, 'danger');
      } else {
        this.showToast('Account updated successfully!', 'success');
        this.closeModal();
        await this.loadAccounts();
      }
    } else {
      // Create
      const payload: CreateAccountDTO = {
        account_name: this.accountName.trim(),
        available_balance: Number(this.availableBalance),
        is_credit_card: this.isCreditCard,
        is_active: this.isActive,
      };

      const { error } = await this.accountQuery.createAccount(payload);
      this.isSubmitting.set(false);

      if (error) {
        this.showToast(`Error: ${error}`, 'danger');
      } else {
        this.showToast('Account created successfully!', 'success');
        this.closeModal();
        await this.loadAccounts();
      }
    }
  }

  // Delete
  async onDeleteAccount(acc: Account, event: Event): Promise<void> {
    event.stopPropagation();
    const confirmed = await this.confirmDialog.confirm({
      eyebrow: 'DELETE ACCOUNT',
      title: 'Delete Account?',
      message: `Are you sure you want to delete "${acc.account_name}"?`,
      confirmText: 'Delete',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!confirmed) return;

    const { success, error } = await this.accountQuery.deleteAccount(acc.id, true);

    if (success) {
      this.showToast('Account deleted', 'success');
      await this.loadAccounts();
    } else {
      this.showToast(`Error: ${error}`, 'danger');
    }
  }

  // -----------------------------------------------------------------
  // Self Transfer / Pay Credit Card Bill Modal Actions
  // -----------------------------------------------------------------
  openTransferModal(): void {
    const banks = this.activeBankAccounts();
    const allActive = this.activeAccounts();

    if (banks.length === 0 || allActive.length < 2) {
      void this.showToast(
        'You need at least one Bank / Cash account and two active accounts to transfer funds.',
        'warning'
      );
      return;
    }

    this.transferFromAccountId = banks[0].id;
    const firstTarget = allActive.find((a) => a.id !== this.transferFromAccountId);
    this.transferToAccountId = firstTarget ? firstTarget.id : '';
    this.transferAmount = null;
    this.isTransferModalOpen.set(true);
  }

  closeTransferModal(): void {
    this.isTransferModalOpen.set(false);
  }

  onFromAccountChange(newFromId: string): void {
    this.transferFromAccountId = newFromId;
    if (this.transferToAccountId === newFromId) {
      const alt = this.activeAccounts().find((a) => a.id !== newFromId);
      this.transferToAccountId = alt ? alt.id : '';
    }
  }

  canSwapTransferAccounts(): boolean {
    if (!this.transferFromAccountId || !this.transferToAccountId) return false;
    const toAcc = this.accounts().find((a) => a.id === this.transferToAccountId);
    return Boolean(toAcc && !toAcc.is_credit_card);
  }

  swapTransferAccounts(): void {
    if (!this.canSwapTransferAccounts()) return;
    const prevFrom = this.transferFromAccountId;
    this.transferFromAccountId = this.transferToAccountId;
    this.transferToAccountId = prevFrom;
  }

  getSelectedDestinationAccount(): Account | null {
    return this.accounts().find((a) => a.id === this.transferToAccountId) ?? null;
  }

  getDestinationOutstandingBill(): number {
    const toAcc = this.getSelectedDestinationAccount();
    if (!toAcc || !toAcc.is_credit_card) return 0;
    const bal = Number(toAcc.available_balance || 0);
    return bal < 0 ? Math.round(-bal * 100) / 100 : 0;
  }

  fillFullCreditCardBill(): void {
    const bill = this.getDestinationOutstandingBill();
    if (bill > 0) {
      this.transferAmount = bill;
    }
  }

  getTransferValidationError(): string | null {
    const fromAcc = this.accounts().find((a) => a.id === this.transferFromAccountId);
    const toAcc = this.getSelectedDestinationAccount();
    if (!fromAcc || !toAcc) return null;

    const toBalance = Number(toAcc.available_balance || 0);
    const outstandingBill = toAcc.is_credit_card && toBalance < 0 ? Math.round(-toBalance * 100) / 100 : 0;

    if (toAcc.is_credit_card && outstandingBill <= 0) {
      return `${toAcc.account_name} has no outstanding bill to pay.`;
    }

    if (this.transferAmount === null || this.transferAmount <= 0) {
      return null;
    }

    const amount = Number(this.transferAmount);
    const fromBalance = Number(fromAcc.available_balance || 0);

    if (amount > fromBalance) {
      const formattedAvail = fromBalance.toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
      return `Insufficient balance in ${fromAcc.account_name} (Available: ₹${formattedAvail}).`;
    }

    if (toAcc.is_credit_card && amount > outstandingBill) {
      const formattedBill = outstandingBill.toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
      return `Transfer amount cannot exceed the outstanding bill amount of ₹${formattedBill} on ${toAcc.account_name}.`;
    }

    return null;
  }

  async onSubmitTransfer(): Promise<void> {
    if (!this.transferFromAccountId || !this.transferToAccountId) {
      await this.showToast('Please select both From and To accounts', 'warning');
      return;
    }

    if (this.transferFromAccountId === this.transferToAccountId) {
      await this.showToast('From and To accounts must be different', 'warning');
      return;
    }

    if (!this.transferAmount || this.transferAmount <= 0) {
      await this.showToast('Please enter a valid transfer amount (> 0)', 'warning');
      return;
    }

    const validationError = this.getTransferValidationError();
    if (validationError) {
      await this.showToast(validationError, 'danger');
      return;
    }

    this.isTransferSubmitting.set(true);
    const { success, error } = await this.accountQuery.transferFunds(
      this.transferFromAccountId,
      this.transferToAccountId,
      Number(this.transferAmount)
    );
    this.isTransferSubmitting.set(false);

    if (!success || error) {
      await this.showToast(error || 'Failed to transfer funds', 'danger');
      return;
    }

    const toAcc = this.getSelectedDestinationAccount();
    const msg = toAcc?.is_credit_card
      ? `Paid ₹${Number(this.transferAmount).toLocaleString('en-IN')} towards ${toAcc.account_name} bill!`
      : 'Funds transferred successfully!';
    await this.showToast(msg, 'success');
    this.closeTransferModal();
    await this.loadAccounts(false);
  }

  private async showToast(message: string, color: 'success' | 'warning' | 'danger'): Promise<void> {
    await this.toastService.show(message, color);
  }
}
