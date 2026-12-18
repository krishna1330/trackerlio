import type { Routes } from '@angular/router';

import { adminGuard } from './common/guards/admin.guard';
import { authGuard } from './common/guards/auth.guard';

export const routes: Routes = [
  {
    path: 'home',
    loadComponent: () => import('./common/home/home.page').then((m) => m.HomePage),
  },
  {
    path: 'expense-tracker/dashboard',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./expense-tracker/dashboard/expense-dashboard.page').then(
        (m) => m.ExpenseDashboardPage
      ),
  },
  {
    path: 'expense-tracker',
    redirectTo: 'expense-tracker/dashboard',
    pathMatch: 'full',
  },
  {
    path: 'users',
    canActivate: [adminGuard],
    loadComponent: () => import('./common/users/users.page').then((m) => m.UsersPage),
  },
  {
    path: 'expenses',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./expense-tracker/expenses/expense.page').then((m) => m.ExpensePage),
  },
  {
    path: 'incomes',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./expense-tracker/incomes/incomes.page').then((m) => m.IncomesPage),
  },
  {
    path: 'categories',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./expense-tracker/categories/categories.page').then((m) => m.CategoriesPage),
  },
  {
    path: 'accounts',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./expense-tracker/accounts/accounts.page').then((m) => m.AccountsPage),
  },
  {
    path: 'budgets',
    canActivate: [authGuard],
    // Budgets management
    loadComponent: () =>
      import('./expense-tracker/budgets/budgets.page').then((m) => m.BudgetsPage),
  },
  {
    path: 'habit-tracker/dashboard',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./habit-tracker/dashboard/habit-dashboard.page').then((m) => m.HabitDashboardPage),
  },
  {
    path: 'habit-tracker/daily',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./habit-tracker/daily/daily-habits.page').then((m) => m.DailyHabitsPage),
  },
  {
    path: 'habit-tracker/habits',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./habit-tracker/habits/habit-library.page').then((m) => m.HabitLibraryPage),
  },
  {
    path: 'habit-tracker/progress',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./habit-tracker/progress/habit-progress.page').then((m) => m.HabitProgressPage),
  },
  {
    path: 'habit-tracker',
    redirectTo: 'habit-tracker/dashboard',
    pathMatch: 'full',
  },
  {
    path: 'habits',
    redirectTo: 'habit-tracker/dashboard',
    pathMatch: 'full',
  },
  {
    path: 'profile',
    canActivate: [authGuard],
    loadComponent: () => import('./common/profile/profile.page').then((m) => m.ProfilePage),
  },
  {
    path: 'change-password',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./common/change-password/change-password.page').then((m) => m.ChangePasswordPage),
  },
  {
    path: 'expense-tracker/expenses',
    redirectTo: 'expenses',
    pathMatch: 'full',
  },
  {
    path: 'expense-tracker/incomes',
    redirectTo: 'incomes',
    pathMatch: 'full',
  },
  {
    path: 'expense-tracker/categories',
    redirectTo: 'categories',
    pathMatch: 'full',
  },
  {
    path: 'expense-tracker/accounts',
    redirectTo: 'accounts',
    pathMatch: 'full',
  },
  {
    path: 'expense-tracker/budgets',
    redirectTo: 'budgets',
    pathMatch: 'full',
  },
  {
    path: '',
    redirectTo: 'home',
    pathMatch: 'full',
  },
];
