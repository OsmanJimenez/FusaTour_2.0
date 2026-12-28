import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

@Injectable({ providedIn: 'root' })
export class PreferencesService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly browser = isPlatformBrowser(this.platformId);

  readonly theme = signal<'light' | 'dark'>(this.initialTheme());
  readonly fontScale = signal(this.initialFontScale());

  init(): void {
    if (!this.browser) return;
    this.applyTheme();
    this.applyFontScale();
  }

  toggleTheme(): void {
    this.theme.set(this.theme() === 'dark' ? 'light' : 'dark');
    this.writeStorage('fusatour-theme', this.theme());
    this.applyTheme();
  }

  adjustFont(step: number): void {
    const next = Math.min(1.45, Math.max(0.85, Number((this.fontScale() + step).toFixed(2))));
    this.fontScale.set(next);
    this.writeStorage('fusatour-font-scale', String(next));
    this.applyFontScale();
  }

  resetFont(): void {
    this.fontScale.set(1);
    this.writeStorage('fusatour-font-scale', '1');
    this.applyFontScale();
  }

  // Native LiveUpdate must never acknowledge or activate an update if the
  // two existing local preferences cannot be durably read back.
  persistForRestart(): boolean {
    if (!this.browser) return false;
    try {
      const theme=this.theme(), scale=this.fontScale();
      if ((theme!=='light'&&theme!=='dark')||!Number.isFinite(scale)||scale<0.85||scale>1.45) return false;
      localStorage.setItem('fusatour-theme',theme);
      localStorage.setItem('fusatour-font-scale',String(scale));
      return localStorage.getItem('fusatour-theme')===theme&&localStorage.getItem('fusatour-font-scale')===String(scale)&&
        document.documentElement.dataset['atrTheme']===theme&&document.documentElement.style.getPropertyValue('--reading-scale')===String(scale);
    } catch { return false; }
  }

  private initialFontScale(): number {
    const scale=Number(this.readStorage('fusatour-font-scale','1'));
    return Number.isFinite(scale)&&scale>=0.85&&scale<=1.45?scale:1;
  }

  private applyTheme(): void {
    if (!this.browser) return;
    document.documentElement.classList.toggle('dark', this.theme() === 'dark');
    document.documentElement.dataset['atrTheme'] = this.theme();
  }

  private applyFontScale(): void {
    if (!this.browser) return;
    document.documentElement.style.setProperty('--reading-scale', String(this.fontScale()));
  }

  private initialTheme(): 'light' | 'dark' {
    const systemDark = this.browser && document.documentElement.classList.contains('native-android') &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    const stored = this.readStorage('fusatour-theme', systemDark ? 'dark' : 'light');
    return stored === 'dark' ? 'dark' : 'light';
  }

  private readStorage(key: string, fallback: string): string {
    if (!this.browser) return fallback;
    try {
      return localStorage.getItem(key) ?? fallback;
    } catch {
      return fallback;
    }
  }

  private writeStorage(key: string, value: string): void {
    if (!this.browser) return;
    try {
      localStorage.setItem(key, value);
    } catch {
      /* Storage is optional. */
    }
  }
}
