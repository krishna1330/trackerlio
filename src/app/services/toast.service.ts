import { Injectable, inject } from '@angular/core';
import { ToastController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { checkmarkCircle, alertCircle, closeCircle } from 'ionicons/icons';

export type AppleToastType = 'success' | 'warning' | 'danger';

@Injectable({
  providedIn: 'root',
})
export class ToastService {
  private readonly toastCtrl = inject(ToastController);

  constructor() {
    addIcons({
      checkmarkCircle,
      alertCircle,
      closeCircle,
    });
  }

  /**
   * Presents a compact, Apple-style frosted top banner toast matching the active theme.
   */
  async show(
    message: string,
    type: AppleToastType = 'success',
    duration = 2500
  ): Promise<void> {
    const existing = await this.toastCtrl.getTop();
    if (existing) {
      await existing.dismiss();
    }

    const icon =
      type === 'success'
        ? 'checkmark-circle'
        : type === 'warning'
          ? 'alert-circle'
          : 'close-circle';

    const toast = await this.toastCtrl.create({
      message,
      duration,
      position: 'top',
      icon,
      cssClass: ['apple-toast', `apple-toast-${type}`],
    });

    await toast.present();
  }
}
