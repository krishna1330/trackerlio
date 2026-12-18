import type { Animation } from '@ionic/angular';
import { createAnimation } from '@ionic/angular';

const getModalRoot = (el: HTMLElement): HTMLElement | ShadowRoot => el.shadowRoot ?? el;

export const appModalEnterAnimation = (baseEl: HTMLElement): Animation => {
  const root = getModalRoot(baseEl);
  const backdropEl = root.querySelector('ion-backdrop');
  const wrapperEls = root.querySelectorAll('.modal-wrapper, .modal-shadow');
  const isMobile = typeof window !== 'undefined' && window.innerWidth <= 640;

  const backdropAnimation = createAnimation()
    .fromTo('opacity', '0.01', 'var(--backdrop-opacity)')
    .beforeStyles({ 'pointer-events': 'none' })
    .afterClearStyles(['pointer-events']);

  if (backdropEl) {
    backdropAnimation.addElement(backdropEl);
  }

  const wrapperAnimation = createAnimation()
    .beforeStyles({ opacity: '1', 'will-change': 'transform' })
    .afterClearStyles(['will-change']);

  if (wrapperEls.length > 0) {
    wrapperAnimation.addElement(wrapperEls);
  }

  if (isMobile) {
    wrapperAnimation.fromTo('transform', 'translate3d(0, 100%, 0)', 'translate3d(0, 0, 0)');
  } else {
    wrapperAnimation.keyframes([
      { offset: 0, opacity: '0.01', transform: 'translate3d(0, 10px, 0) scale(0.97)' },
      { offset: 1, opacity: '1', transform: 'translate3d(0, 0, 0) scale(1)' },
    ]);
  }

  return createAnimation()
    .addElement(baseEl)
    .easing('cubic-bezier(0.22, 1, 0.36, 1)')
    .duration(isMobile ? 200 : 170)
    .addAnimation([backdropAnimation, wrapperAnimation]);
};

export const appModalLeaveAnimation = (baseEl: HTMLElement): Animation => {
  const root = getModalRoot(baseEl);
  const backdropEl = root.querySelector('ion-backdrop');
  const wrapperEls = root.querySelectorAll('.modal-wrapper, .modal-shadow');
  const isMobile = typeof window !== 'undefined' && window.innerWidth <= 640;

  const backdropAnimation = createAnimation().fromTo('opacity', 'var(--backdrop-opacity)', '0');

  if (backdropEl) {
    backdropAnimation.addElement(backdropEl);
  }

  const wrapperAnimation = createAnimation()
    .beforeStyles({ 'will-change': 'transform' })
    .afterClearStyles(['will-change']);

  if (wrapperEls.length > 0) {
    wrapperAnimation.addElement(wrapperEls);
  }

  if (isMobile) {
    wrapperAnimation.fromTo('transform', 'translate3d(0, 0, 0)', 'translate3d(0, 100%, 0)');
  } else {
    wrapperAnimation.keyframes([
      { offset: 0, opacity: '1', transform: 'translate3d(0, 0, 0) scale(1)' },
      { offset: 1, opacity: '0', transform: 'translate3d(0, 8px, 0) scale(0.98)' },
    ]);
  }

  return createAnimation()
    .addElement(baseEl)
    .easing('cubic-bezier(0.32, 0, 0.67, 0)')
    .duration(isMobile ? 160 : 130)
    .addAnimation([backdropAnimation, wrapperAnimation]);
};
