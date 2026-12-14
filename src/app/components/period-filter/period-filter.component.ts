import { CommonModule } from '@angular/common';
import { Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonIcon, IonSelect, IonSelectOption } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  calendarOutline,
  chevronBackOutline,
  chevronDownOutline,
  chevronForwardOutline,
} from 'ionicons/icons';

export interface PeriodMonthOption {
  value: number;
  label: string;
}

export interface PeriodChangeEvent {
  year: number;
  month: number;
}

@Component({
  selector: 'app-period-filter',
  templateUrl: './period-filter.component.html',
  styleUrls: ['./period-filter.component.scss'],
  imports: [CommonModule, FormsModule, IonIcon, IonSelect, IonSelectOption],
})
export class PeriodFilterComponent {
  readonly caption = input.required<string>();
  readonly periodLabel = input.required<string>();
  readonly years = input.required<readonly number[]>();
  readonly months = input.required<readonly PeriodMonthOption[]>();
  readonly selectedYear = input.required<number>();
  readonly selectedMonth = input.required<number>();

  readonly periodChange = output<PeriodChangeEvent>();
  private readonly destroyRef = inject(DestroyRef);
  readonly stepDirection = signal<'prev' | 'next' | null>(null);
  private transitionTimer: ReturnType<typeof setTimeout> | null = null;

  readonly canStepPrev = computed(() => {
    const yearList = this.years();
    if (yearList.length === 0) return false;
    const minYear = Math.min(...yearList);
    const year = this.selectedYear();
    const month = this.selectedMonth();

    if (month === 0 || month === 1) {
      return year > minYear;
    }
    return true;
  });

  readonly canStepNext = computed(() => {
    const yearList = this.years();
    if (yearList.length === 0) return false;
    const maxYear = Math.max(...yearList);
    const year = this.selectedYear();
    const month = this.selectedMonth();

    if (month === 0 || month === 12) {
      return year < maxYear;
    }
    return true;
  });

  constructor() {
    addIcons({
      calendarOutline,
      chevronBackOutline,
      chevronDownOutline,
      chevronForwardOutline,
    });

    this.destroyRef.onDestroy(() => {
      if (this.transitionTimer) {
        clearTimeout(this.transitionTimer);
      }
    });
  }

  onYearSelect(year: number): void {
    const numericYear = Number(year);
    if (!Number.isNaN(numericYear) && numericYear !== this.selectedYear()) {
      this.periodChange.emit({ year: numericYear, month: this.selectedMonth() });
    }
  }

  onMonthSelect(month: number): void {
    const numericMonth = Number(month);
    if (!Number.isNaN(numericMonth) && numericMonth !== this.selectedMonth()) {
      this.periodChange.emit({ year: this.selectedYear(), month: numericMonth });
    }
  }

  stepPeriod(delta: -1 | 1): void {
    if (delta === -1 && !this.canStepPrev()) return;
    if (delta === 1 && !this.canStepNext()) return;

    const currentYear = this.selectedYear();
    const currentMonth = this.selectedMonth();

    if (currentMonth === 0) {
      this.triggerStepFeedback(delta);
      this.periodChange.emit({ year: currentYear + delta, month: 0 });
      return;
    }

    let nextMonth = currentMonth + delta;
    let nextYear = currentYear;

    if (nextMonth < 1) {
      nextMonth = 12;
      nextYear -= 1;
    } else if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    }

    this.triggerStepFeedback(delta);
    this.periodChange.emit({ year: nextYear, month: nextMonth });
  }

  private triggerStepFeedback(delta: -1 | 1): void {
    this.stepDirection.set(null);
    if (this.transitionTimer) {
      clearTimeout(this.transitionTimer);
    }
    this.transitionTimer = setTimeout(() => {
      this.stepDirection.set(delta < 0 ? 'prev' : 'next');
      this.transitionTimer = setTimeout(() => {
        this.stepDirection.set(null);
        this.transitionTimer = null;
      }, 260);
    }, 0);
  }
}
