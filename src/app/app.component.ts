import { CommonModule } from '@angular/common';
import type { OnInit } from '@angular/core';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { StatusBar } from '@capacitor/status-bar';
import {
  IonApp,
  IonSplitPane,
  IonMenu,
  IonHeader,
  IonToolbar,
  IonContent,
  IonList,
  IonItem,
  IonLabel,
  IonIcon,
  IonAccordionGroup,
  IonAccordion,
  IonRouterOutlet,
  IonFooter,
  IonButton,
  IonBadge,
  MenuController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  calendar,
  calendarOutline,
  card,
  cardOutline,
  cash,
  cashOutline,
  checkmarkDone,
  checkmarkDoneOutline,
  chevronForwardOutline,
  grid,
  gridOutline,
  home,
  homeOutline,
  layers,
  layersOutline,
  logOutOutline,
  peopleOutline,
  personCircleOutline,
  pieChart,
  pieChartOutline,
  pricetags,
  pricetagsOutline,
  receipt,
  receiptOutline,
  statsChart,
  statsChartOutline,
  wallet,
  walletOutline,
} from 'ionicons/icons';
import { filter } from 'rxjs';

import { SupabaseService } from './common/services/supabase.service';
import { ThemeService } from './common/services/theme.service';

export interface MobileNavTab {
  label: string;
  route: string;
  icon: string;
  activeIcon: string;
}

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  styleUrls: ['app.component.scss'],
  imports: [
    CommonModule,
    RouterLink,
    RouterLinkActive,
    IonApp,
    IonSplitPane,
    IonMenu,
    IonHeader,
    IonToolbar,
    IonContent,
    IonList,
    IonItem,
    IonLabel,
    IonIcon,
    IonAccordionGroup,
    IonAccordion,
    IonRouterOutlet,
    IonFooter,
    IonButton,
    IonBadge,
  ],
})
export class AppComponent implements OnInit {
  private readonly supabase = inject(SupabaseService);
  private readonly themeService = inject(ThemeService);
  private readonly router = inject(Router);
  private readonly menuCtrl = inject(MenuController);

  readonly currentUser = this.supabase.currentUser;
  readonly isAdmin = this.supabase.isAdmin;
  readonly currentPath = signal<string>(this.router.url || '/home');

  readonly dockMode = computed<'common' | 'expense' | 'habit'>(() => {
    const p = this.currentPath();
    if (p.startsWith('/habit-tracker') || p.startsWith('/habits')) {
      return 'habit';
    }
    if (
      p.startsWith('/expense-tracker') ||
      p.startsWith('/expenses') ||
      p.startsWith('/incomes') ||
      p.startsWith('/categories') ||
      p.startsWith('/accounts') ||
      p.startsWith('/budgets')
    ) {
      return 'expense';
    }
    return 'common';
  });

  readonly commonDockTabs: MobileNavTab[] = [
    { label: 'Home', route: '/home', icon: 'home-outline', activeIcon: 'home' },
    { label: 'Finance', route: '/expense-tracker/dashboard', icon: 'wallet-outline', activeIcon: 'wallet' },
    { label: 'Habits', route: '/habit-tracker/dashboard', icon: 'checkmark-done-outline', activeIcon: 'checkmark-done' },
    { label: 'Plan Day', route: '/habit-tracker/daily', icon: 'calendar-outline', activeIcon: 'calendar' },
  ];

  readonly financeDockTabs: MobileNavTab[] = [
    { label: 'Home', route: '/home', icon: 'home-outline', activeIcon: 'home' },
    { label: 'Dashboard', route: '/expense-tracker/dashboard', icon: 'grid-outline', activeIcon: 'grid' },
    { label: 'Expenses', route: '/expenses', icon: 'receipt-outline', activeIcon: 'receipt' },
    { label: 'Incomes', route: '/incomes', icon: 'cash-outline', activeIcon: 'cash' },
    { label: 'Categories', route: '/categories', icon: 'pricetags-outline', activeIcon: 'pricetags' },
    { label: 'Accounts', route: '/accounts', icon: 'card-outline', activeIcon: 'card' },
    { label: 'Budgets', route: '/budgets', icon: 'pie-chart-outline', activeIcon: 'pie-chart' },
  ];

  readonly habitDockTabs: MobileNavTab[] = [
    { label: 'Home', route: '/home', icon: 'home-outline', activeIcon: 'home' },
    { label: 'Dashboard', route: '/habit-tracker/dashboard', icon: 'grid-outline', activeIcon: 'grid' },
    { label: 'Daily Plan', route: '/habit-tracker/daily', icon: 'calendar-outline', activeIcon: 'calendar' },
    { label: 'Library', route: '/habit-tracker/habits', icon: 'layers-outline', activeIcon: 'layers' },
    { label: 'Progress', route: '/habit-tracker/progress', icon: 'stats-chart-outline', activeIcon: 'stats-chart' },
  ];

  readonly mobileNavTabs = computed(() => {
    const mode = this.dockMode();
    if (mode === 'habit') return this.habitDockTabs;
    if (mode === 'expense') return this.financeDockTabs;
    return this.commonDockTabs;
  });

  readonly displayName = computed(() => {
    const profile = this.supabase.currentProfile();
    const user = this.currentUser();
    if (!user) return 'Guest';

    const firstName = (profile?.first_name || user.user_metadata?.['first_name'] || '').trim();
    const lastName = (profile?.last_name || user.user_metadata?.['last_name'] || '').trim();

    if (firstName || lastName) {
      return `${firstName} ${lastName}`.trim();
    }

    if (user.email) {
      const prefix = user.email.split('@')[0];
      return prefix.charAt(0).toUpperCase() + prefix.slice(1);
    }

    return 'User';
  });

  readonly userInitials = computed(() => {
    const profile = this.supabase.currentProfile();
    const user = this.currentUser();
    if (!user) return 'U';

    const firstName = (profile?.first_name || user.user_metadata?.['first_name'] || '').trim();
    const lastName = (profile?.last_name || user.user_metadata?.['last_name'] || '').trim();

    // First letters of first and last name
    if (firstName && lastName) {
      return `${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase();
    }

    // Single name handling
    if (firstName) {
      const parts = firstName.split(/\s+/);
      if (parts.length >= 2) {
        return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase();
      }
      return firstName.charAt(0).toUpperCase();
    }

    if (user.email) {
      return user.email.charAt(0).toUpperCase();
    }

    return 'U';
  });

  constructor() {
    addIcons({
      calendar,
      calendarOutline,
      card,
      cardOutline,
      cash,
      cashOutline,
      checkmarkDone,
      checkmarkDoneOutline,
      chevronForwardOutline,
      grid,
      gridOutline,
      home,
      homeOutline,
      layers,
      layersOutline,
      logOutOutline,
      peopleOutline,
      personCircleOutline,
      pieChart,
      pieChartOutline,
      pricetags,
      pricetagsOutline,
      receipt,
      receiptOutline,
      statsChart,
      statsChartOutline,
      wallet,
      walletOutline,
    });

    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed()
      )
      .subscribe((event) => {
        this.currentPath.set(event.urlAfterRedirects);
      });
  }

  async ngOnInit(): Promise<void> {
    this.themeService.initialize();
    if (Capacitor.isNativePlatform()) {
      try {
        const info = await StatusBar.getInfo();
        if (info && typeof info.height === 'number' && info.height > 0) {
          document.documentElement.style.setProperty('--app-status-bar-height', `${info.height}px`);
        }
      } catch (err) {
        console.warn('StatusBar initialization:', err);
      }
    }
  }

  async closeMenuOnMobile(): Promise<void> {
    // Closes the drawer on mobile after clicking a link
    await this.menuCtrl.close();
  }

  async onSignOut(): Promise<void> {
    await this.supabase.signOut();
    await this.closeMenuOnMobile();
    this.router.navigate(['/home']);
  }
}
