import { DestroyRef, Directive, ElementRef, NgZone, inject, output } from '@angular/core';

@Directive({
  selector: '[appPeriodSwipe]',
})
export class PeriodSwipeDirective {
  private readonly elRef = inject(ElementRef<HTMLElement>);
  private readonly ngZone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);

  readonly swipePrev = output<void>();
  readonly swipeNext = output<void>();

  private startX = 0;
  private startY = 0;
  private startTime = 0;
  private tracking = false;

  constructor() {
    const host = this.elRef.nativeElement;

    const onTouchStart = (event: TouchEvent): void => {
      if (typeof window === 'undefined' || window.innerWidth > 991) {
        return;
      }
      if (event.touches.length !== 1) {
        this.tracking = false;
        return;
      }

      const touch = event.touches[0];
      if (touch.clientX < 12 || touch.clientX > window.innerWidth - 12) {
        this.tracking = false;
        return;
      }

      if (this.shouldIgnoreTarget(event.target, host)) {
        this.tracking = false;
        return;
      }

      this.startX = touch.clientX;
      this.startY = touch.clientY;
      this.startTime = Date.now();
      this.tracking = true;
    };

    const onTouchMove = (event: TouchEvent): void => {
      if (!this.tracking || event.touches.length !== 1) {
        return;
      }

      const touch = event.touches[0];
      const dx = touch.clientX - this.startX;
      const dy = touch.clientY - this.startY;

      // Cancel swipe detection immediately if user is scrolling vertically
      if (Math.abs(dy) > 26 && Math.abs(dy) > Math.abs(dx)) {
        this.tracking = false;
      }
    };

    const onTouchEnd = (event: TouchEvent): void => {
      if (!this.tracking || event.changedTouches.length === 0) {
        this.tracking = false;
        return;
      }

      this.tracking = false;
      const touch = event.changedTouches[0];
      const dx = touch.clientX - this.startX;
      const dy = touch.clientY - this.startY;
      const elapsed = Date.now() - this.startTime;

      const isFastHorizontalSwipe =
        elapsed <= 650 && Math.abs(dx) >= 52 && Math.abs(dx) > Math.abs(dy) * 1.4;

      if (!isFastHorizontalSwipe) {
        return;
      }

      this.ngZone.run(() => {
        // Left-to-right swipe (dx > 0) pulls in previous month; right-to-left (dx < 0) advances to next month
        if (dx > 0) {
          this.swipePrev.emit();
        } else {
          this.swipeNext.emit();
        }
      });
    };

    const onTouchCancel = (): void => {
      this.tracking = false;
    };

    this.ngZone.runOutsideAngular(() => {
      host.addEventListener('touchstart', onTouchStart, { passive: true });
      host.addEventListener('touchmove', onTouchMove, { passive: true });
      host.addEventListener('touchend', onTouchEnd, { passive: true });
      host.addEventListener('touchcancel', onTouchCancel, { passive: true });
    });

    this.destroyRef.onDestroy(() => {
      host.removeEventListener('touchstart', onTouchStart);
      host.removeEventListener('touchmove', onTouchMove);
      host.removeEventListener('touchend', onTouchEnd);
      host.removeEventListener('touchcancel', onTouchCancel);
    });
  }

  private shouldIgnoreTarget(target: EventTarget | null, host: HTMLElement): boolean {
    if (!(target instanceof HTMLElement)) {
      return false;
    }

    if (target.closest('input, textarea, select, ion-select, ion-modal, .no-period-swipe')) {
      return true;
    }

    let cursor: HTMLElement | null = target;
    while (cursor && cursor !== host) {
      if (cursor.scrollWidth > cursor.clientWidth + 6) {
        return true;
      }
      cursor = cursor.parentElement;
    }

    return false;
  }
}
