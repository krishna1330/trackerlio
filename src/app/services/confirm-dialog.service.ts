import { Injectable, inject } from '@angular/core';
import { ModalController } from '@ionic/angular';

import { ConfirmModalComponent } from '../components/confirm-modal/confirm-modal.component';

export interface ConfirmDialogOptions {
  eyebrow?: string;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: 'danger' | 'warning' | 'primary';
}

@Injectable({
  providedIn: 'root',
})
export class ConfirmDialogService {
  private readonly modalCtrl = inject(ModalController);

  async confirm(options: ConfirmDialogOptions): Promise<boolean> {
    const modal = await this.modalCtrl.create({
      component: ConfirmModalComponent,
      cssClass: 'confirm-dialog-modal',
      componentProps: {
        eyebrow: options.eyebrow ?? (options.variant === 'danger' ? 'CONFIRM DELETE' : 'CONFIRM ACTION'),
        title: options.title,
        message: options.message,
        confirmText: options.confirmText ?? 'Delete',
        cancelText: options.cancelText ?? 'Cancel',
        variant: options.variant ?? 'danger',
      },
    });

    await modal.present();
    const { data } = await modal.onDidDismiss<boolean>();
    return data === true;
  }
}
