import { CommonModule } from '@angular/common';
import type { OnInit } from '@angular/core';
import { Component, inject, computed } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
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
  home,
  homeOutline,
  wallet,
  walletOutline,
  receipt,
  receiptOutline,
  pricetags,
  pricetagsOutline,
  peopleOutline,
  logOutOutline,
  chevronForwardOutline,
  personCircleOutline,
  card,
  cardOutline,
  pieChart,
  pieChartOutline,
  cash,
  cashOutline,
} from 'ionicons/icons';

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

  readonly mobileNavTabs: MobileNavTab[] = [
    { label: 'Home', route: '/home', icon: 'home-outline', activeIcon: 'home' },
    { label: 'Expenses', route: '/expenses', icon: 'receipt-outline', activeIcon: 'receipt' },
    { label: 'Incomes', route: '/incomes', icon: 'cash-outline', activeIcon: 'cash' },
    { label: 'Categories', route: '/categories', icon: 'pricetags-outline', activeIcon: 'pricetags' },
    { label: 'Accounts', route: '/accounts', icon: 'card-outline', activeIcon: 'card' },
    { label: 'Budgets', route: '/budgets', icon: 'pie-chart-outline', activeIcon: 'pie-chart' },
  ];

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
      home,
      homeOutline,
      wallet,
      walletOutline,
      receipt,
      receiptOutline,
      pricetags,
      pricetagsOutline,
      peopleOutline,
      logOutOutline,
      chevronForwardOutline,
      personCircleOutline,
      card,
      cardOutline,
      pieChart,
      pieChartOutline,
      cash,
      cashOutline,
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
