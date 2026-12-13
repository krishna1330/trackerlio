import { Injectable, computed, effect, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';

export type AppTheme = 'dark' | 'light';

const THEME_STORAGE_KEY = 'trackerlio_theme';

@Injectable({
  providedIn: 'root',
})
export class ThemeService {
  readonly theme = signal<AppTheme>(this.loadInitialTheme());
  readonly isDark = computed(() => this.theme() === 'dark');
  readonly isLight = computed(() => this.theme() === 'light');

  constructor() {
    this.applyTheme(this.theme());

    effect(() => {
      const activeTheme = this.theme();
      this.applyTheme(activeTheme);
      void this.syncNativeStatusBar(activeTheme);
    });
  }

  initialize(): void {
    const activeTheme = this.theme();
    this.applyTheme(activeTheme);
    void this.syncNativeStatusBar(activeTheme);
  }

  setTheme(mode: AppTheme): void {
    if (this.theme() !== mode) {
      this.theme.set(mode);
    }
    this.persistTheme(mode);
  }

  toggleTheme(): void {
    this.setTheme(this.isDark() ? 'light' : 'dark');
  }

  private loadInitialTheme(): AppTheme {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') {
        return saved;
      }
    } catch {
      // Ignore storage access errors in restricted contexts
    }
    return 'dark';
  }

  private persistTheme(mode: AppTheme): void {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, mode);
    } catch {
      // Ignore storage write errors
    }
  }

  private applyTheme(mode: AppTheme): void {
    if (typeof document === 'undefined') return;

    const root = document.documentElement;
    const body = document.body;
    const isDark = mode === 'dark';

    root.classList.toggle('theme-dark', isDark);
    root.classList.toggle('theme-light', !isDark);
    root.classList.toggle('ion-palette-dark', isDark);
    root.setAttribute('data-theme', mode);

    if (body) {
      body.classList.toggle('theme-dark', isDark);
      body.classList.toggle('theme-light', !isDark);
    }

    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', isDark ? '#0f101a' : '#ffffff');
    }

    const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
    if (colorSchemeMeta) {
      colorSchemeMeta.setAttribute('content', isDark ? 'dark' : 'light');
    }
  }

  private async syncNativeStatusBar(mode: AppTheme): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;

    try {
      if (mode === 'dark') {
        await StatusBar.setStyle({ style: Style.Dark });
        await StatusBar.setBackgroundColor({ color: '#0f101a' });
      } else {
        await StatusBar.setStyle({ style: Style.Light });
        await StatusBar.setBackgroundColor({ color: '#ffffff' });
      }
    } catch (err) {
      console.warn('StatusBar theme sync skipped:', err);
    }
  }
}
