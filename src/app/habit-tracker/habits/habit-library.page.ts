import { CommonModule } from '@angular/common';
import type { OnInit } from '@angular/core';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { ViewWillEnter } from '@ionic/angular';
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
  calendarOutline,
  checkmarkCircleOutline,
  closeOutline,
  createOutline,
  flameOutline,
  layersOutline,
  pauseCircleOutline,
  playCircleOutline,
  searchOutline,
  sparklesOutline,
  trashOutline,
} from 'ionicons/icons';

import { HeaderComponent } from '../../common/components/header/header.component';
import { ConfirmDialogService } from '../../common/services/confirm-dialog.service';
import { ToastService } from '../../common/services/toast.service';
import type { CreateHabitDTO, UpdateHabitDTO } from '../database-queries/habit.query';
import { HabitQueryService } from '../database-queries/habit.query';
import type { Habit, HabitType } from '../models/habit.types';
import { HABIT_COLOR_OPTIONS, HABIT_UNIT_PRESETS } from '../models/habit.types';

@Component({
  selector: 'app-habit-library',
  templateUrl: './habit-library.page.html',
  styleUrls: ['./habit-library.page.scss'],
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    HeaderComponent,
    IonContent,
    IonSpinner,
    IonRefresher,
    IonRefresherContent,
    IonModal,
    IonIcon,
  ],
})
export class HabitLibraryPage implements OnInit, ViewWillEnter {
  private readonly habitQuery = inject(HabitQueryService);
  private readonly toastService = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  readonly habits = signal<Habit[]>([]);
  readonly loading = signal<boolean>(true);
  readonly errorMessage = signal<string | null>(null);
  readonly searchQuery = signal<string>('');
  readonly statusFilter = signal<'all' | 'active' | 'paused'>('all');

  readonly colorOptions = HABIT_COLOR_OPTIONS;
  readonly unitPresets = HABIT_UNIT_PRESETS;
  readonly weekDays = [1, 2, 3, 4, 5, 6, 7];

  // Modal state
  readonly isModalOpen = signal<boolean>(false);
  readonly isEditing = signal<boolean>(false);
  readonly isSubmitting = signal<boolean>(false);
  editingHabitId: string | null = null;

  habitName = '';
  description = '';
  habitType: HabitType = 'boolean';
  defaultTargetValue: number | null = null;
  unit = '';
  weeklyGoalDays = 7;
  color = '#7c3aed';
  isActive = true;

  readonly filteredHabits = computed(() => {
    const query = this.searchQuery().toLowerCase().trim();
    const filter = this.statusFilter();

    return this.habits().filter((h) => {
      if (filter === 'active' && !h.is_active) return false;
      if (filter === 'paused' && h.is_active) return false;
      if (!query) return true;

      const name = h.habit_name.toLowerCase();
      const desc = (h.description || '').toLowerCase();
      const u = (h.unit || '').toLowerCase();
      return name.includes(query) || desc.includes(query) || u.includes(query);
    });
  });

  readonly totalCount = computed(() => this.habits().length);
  readonly activeCount = computed(() => this.habits().filter((h) => h.is_active).length);
  readonly targetCount = computed(
    () => this.habits().filter((h) => h.habit_type === 'target').length
  );

  constructor() {
    addIcons({
      alertCircleOutline,
      calendarOutline,
      checkmarkCircleOutline,
      closeOutline,
      createOutline,
      flameOutline,
      layersOutline,
      pauseCircleOutline,
      playCircleOutline,
      searchOutline,
      sparklesOutline,
      trashOutline,
    });
  }

  ngOnInit(): void {
    void this.loadHabits();
  }

  ionViewWillEnter(): void {
    void this.loadHabits();
  }

  async loadHabits(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);

    const { data, error } = await this.habitQuery.getHabits(false);
    if (error) {
      this.errorMessage.set(error);
      this.habits.set([]);
    } else {
      this.habits.set(data);
    }

    this.loading.set(false);
  }

  async handleRefresh(event: CustomEvent): Promise<void> {
    await this.loadHabits();
    (event.target as HTMLIonRefresherElement).complete();
  }

  openAddModal(): void {
    this.isEditing.set(false);
    this.editingHabitId = null;
    this.habitName = '';
    this.description = '';
    this.habitType = 'boolean';
    this.defaultTargetValue = null;
    this.unit = '';
    this.weeklyGoalDays = 7;
    this.color = '#7c3aed';
    this.isActive = true;
    this.isModalOpen.set(true);
  }

  openEditModal(habit: Habit): void {
    this.isEditing.set(true);
    this.editingHabitId = habit.id;
    this.habitName = habit.habit_name;
    this.description = habit.description || '';
    this.habitType = habit.habit_type;
    this.defaultTargetValue = habit.default_target_value;
    this.unit = habit.unit || '';
    this.weeklyGoalDays = habit.weekly_goal_days || 7;
    this.color = habit.color || '#7c3aed';
    this.isActive = habit.is_active;
    this.isModalOpen.set(true);
  }

  closeModal(): void {
    this.isModalOpen.set(false);
  }

  setHabitType(type: HabitType): void {
    this.habitType = type;
  }

  selectUnitPreset(preset: string): void {
    this.unit = preset;
  }

  async onSaveHabit(): Promise<void> {
    const trimmedName = this.habitName.trim();
    if (!trimmedName) {
      await this.toastService.show('Please enter a habit name.', 'warning');
      return;
    }

    if (this.habitType === 'target') {
      const targetNum = Number(this.defaultTargetValue || 0);
      if (!targetNum || targetNum <= 0) {
        await this.toastService.show(
          'Please enter a valid daily target greater than 0.',
          'warning'
        );
        return;
      }
    }

    this.isSubmitting.set(true);

    if (this.isEditing() && this.editingHabitId) {
      const updates: UpdateHabitDTO = {
        habit_name: trimmedName,
        description: this.description.trim() || null,
        habit_type: this.habitType,
        default_target_value:
          this.habitType === 'target' ? Number(this.defaultTargetValue) : null,
        unit: this.habitType === 'target' ? this.unit.trim() || null : null,
        weekly_goal_days: this.weeklyGoalDays,
        color: this.color,
        is_active: this.isActive,
      };

      const { error } = await this.habitQuery.updateHabit(this.editingHabitId, updates);
      this.isSubmitting.set(false);

      if (error) {
        await this.toastService.show(`Error: ${error}`, 'danger');
      } else {
        await this.toastService.show('Habit updated successfully!', 'success');
        this.closeModal();
        await this.loadHabits();
      }
      return;
    }

    const payload: CreateHabitDTO = {
      habit_name: trimmedName,
      description: this.description.trim() || null,
      habit_type: this.habitType,
      default_target_value:
        this.habitType === 'target' ? Number(this.defaultTargetValue) : null,
      unit: this.habitType === 'target' ? this.unit.trim() || null : null,
      weekly_goal_days: this.weeklyGoalDays,
      color: this.color,
      is_active: this.isActive,
    };

    const { error } = await this.habitQuery.createHabit(payload);
    this.isSubmitting.set(false);

    if (error) {
      await this.toastService.show(`Error: ${error}`, 'danger');
    } else {
      await this.toastService.show('Habit added to your library!', 'success');
      this.closeModal();
      await this.loadHabits();
    }
  }

  async onToggleHabitActive(habit: Habit): Promise<void> {
    const nextState = !habit.is_active;
    const { error } = await this.habitQuery.updateHabit(habit.id, { is_active: nextState });

    if (error) {
      await this.toastService.show(`Error: ${error}`, 'danger');
      return;
    }

    await this.toastService.show(
      nextState ? `"${habit.habit_name}" resumed.` : `"${habit.habit_name}" paused.`,
      'success'
    );
    await this.loadHabits();
  }

  async onDeleteHabit(habit: Habit): Promise<void> {
    const confirmed = await this.confirmDialog.confirm({
      eyebrow: 'DELETE HABIT',
      title: 'Delete Habit?',
      message: `Delete "${habit.habit_name}" and all of its scheduled history?`,
      confirmText: 'Delete',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!confirmed) return;

    const { success, error } = await this.habitQuery.deleteHabit(habit.id);
    if (success) {
      await this.toastService.show('Habit deleted.', 'success');
      await this.loadHabits();
    } else {
      await this.toastService.show(`Error: ${error}`, 'danger');
    }
  }
}
