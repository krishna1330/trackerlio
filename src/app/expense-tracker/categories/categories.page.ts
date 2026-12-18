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
  pricetagOutline,
  pricetagsOutline,
  createOutline,
  trashOutline,
  closeOutline,
  refreshOutline,
  alertCircleOutline,
  searchOutline,
  checkmarkCircleOutline,
} from 'ionicons/icons';

import { HeaderComponent } from '../../common/components/header/header.component';
import { ConfirmDialogService } from '../../common/services/confirm-dialog.service';
import { ToastService } from '../../common/services/toast.service';
import type { CreateCategoryDTO, UpdateCategoryDTO } from '../database-queries/category.query';
import { CategoryQueryService } from '../database-queries/category.query';
import type { Category } from '../models/database.types';

@Component({
  selector: 'app-categories',
  templateUrl: './categories.page.html',
  styleUrls: ['./categories.page.scss'],
  imports: [
    CommonModule,
    FormsModule,
    HeaderComponent,
    IonContent,
    IonSpinner,
    IonRefresher,
    IonRefresherContent,
    IonModal,
    IonIcon,
  ],
})
export class CategoriesPage implements OnInit {
  private readonly categoryQuery = inject(CategoryQueryService);
  private readonly toastService = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  readonly categories = signal<Category[]>([]);
  readonly loading = signal<boolean>(true);
  readonly errorMessage = signal<string | null>(null);
  readonly searchQuery = signal<string>('');

  // Modal State for Add / Edit
  readonly isModalOpen = signal<boolean>(false);
  readonly isEditing = signal<boolean>(false);
  readonly isSubmitting = signal<boolean>(false);
  editingCategoryId: string | null = null;

  // Form Fields
  categoryName = '';
  isActive = true;

  // Filtered categories based on search query
  readonly filteredCategories = computed(() => {
    const query = this.searchQuery().toLowerCase().trim();
    const list = this.categories();
    if (!query) return list;

    return list.filter((cat) => cat.category_name.toLowerCase().includes(query));
  });

  // Metrics
  readonly totalCount = computed(() => this.categories().length);
  readonly activeCount = computed(() => this.categories().filter((c) => c.is_active).length);

  constructor() {
    addIcons({
      pricetagOutline,
      pricetagsOutline,
      createOutline,
      trashOutline,
      closeOutline,
      refreshOutline,
      alertCircleOutline,
      searchOutline,
      checkmarkCircleOutline,
    });
  }

  ngOnInit(): void {
    this.loadCategories();
  }

  async loadCategories(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);

    const { data, error } = await this.categoryQuery.getCategories();

    if (error) {
      this.errorMessage.set(error);
      this.categories.set([]);
    } else {
      this.categories.set(data);
    }

    this.loading.set(false);
  }

  async handleRefresh(event: CustomEvent): Promise<void> {
    await this.loadCategories();
    (event.target as HTMLIonRefresherElement).complete();
  }

  // Open modal for Adding
  openAddModal(): void {
    this.isEditing.set(false);
    this.editingCategoryId = null;
    this.categoryName = '';
    this.isActive = true;
    this.isModalOpen.set(true);
  }

  // Open modal for Editing
  openEditModal(cat: Category): void {
    this.isEditing.set(true);
    this.editingCategoryId = cat.id;
    this.categoryName = cat.category_name;
    this.isActive = cat.is_active;
    this.isModalOpen.set(true);
  }

  closeModal(): void {
    this.isModalOpen.set(false);
  }

  // Save (Create or Update)
  async onSaveCategory(): Promise<void> {
    if (!this.categoryName.trim()) {
      this.showToast('Please enter a category name', 'warning');
      return;
    }

    this.isSubmitting.set(true);

    if (this.isEditing() && this.editingCategoryId) {
      // Update
      const updates: UpdateCategoryDTO = {
        category_name: this.categoryName.trim(),
        is_active: this.isActive,
      };

      const { error } = await this.categoryQuery.updateCategory(this.editingCategoryId, updates);
      this.isSubmitting.set(false);

      if (error) {
        this.showToast(`Error: ${error}`, 'danger');
      } else {
        this.showToast('Category updated successfully!', 'success');
        this.closeModal();
        await this.loadCategories();
      }
    } else {
      // Create
      const payload: CreateCategoryDTO = {
        category_name: this.categoryName.trim(),
        is_active: this.isActive,
      };

      const { error } = await this.categoryQuery.createCategory(payload);
      this.isSubmitting.set(false);

      if (error) {
        this.showToast(`Error: ${error}`, 'danger');
      } else {
        this.showToast('Category created successfully!', 'success');
        this.closeModal();
        await this.loadCategories();
      }
    }
  }

  // Delete
  async onDeleteCategory(cat: Category): Promise<void> {
    const confirmed = await this.confirmDialog.confirm({
      eyebrow: 'DELETE CATEGORY',
      title: 'Delete Category?',
      message: `Are you sure you want to delete category "${cat.category_name}"?`,
      confirmText: 'Delete',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!confirmed) return;

    const { success, error } = await this.categoryQuery.deleteCategory(cat.id, true);

    if (success) {
      this.showToast('Category deleted', 'success');
      await this.loadCategories();
    } else {
      this.showToast(`Error: ${error}`, 'danger');
    }
  }

  private async showToast(message: string, color: 'success' | 'warning' | 'danger'): Promise<void> {
    await this.toastService.show(message, color);
  }
}
