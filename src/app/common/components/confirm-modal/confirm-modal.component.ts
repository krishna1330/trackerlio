import { Component, Input, inject } from '@angular/core';
import { IonIcon, ModalController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  alertCircleOutline,
  closeOutline,
  helpCircleOutline,
  trashOutline,
} from 'ionicons/icons';

@Component({
  selector: 'app-confirm-modal',
  templateUrl: './confirm-modal.component.html',
  styleUrls: ['./confirm-modal.component.scss'],
  imports: [IonIcon],
})
export class ConfirmModalComponent {
  private readonly modalCtrl = inject(ModalController);

  @Input() eyebrow = 'CONFIRM ACTION';
  @Input() title = 'Are you sure?';
  @Input() message = '';
  @Input() confirmText = 'Confirm';
  @Input() cancelText = 'Cancel';
  @Input() variant: 'danger' | 'warning' | 'primary' = 'danger';

  constructor() {
    addIcons({
      trashOutline,
      alertCircleOutline,
      helpCircleOutline,
      closeOutline,
    });
  }

  get iconName(): string {
    if (this.variant === 'warning') return 'alert-circle-outline';
    if (this.variant === 'primary') return 'help-circle-outline';
    return 'trash-outline';
  }

  onCancel(): void {
    void this.modalCtrl.dismiss(false, 'cancel');
  }

  onConfirm(): void {
    void this.modalCtrl.dismiss(true, 'confirm');
  }
}
