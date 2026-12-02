import { DOCUMENT } from '@angular/common';
import { DestroyRef, inject } from '@angular/core';

/** Controls that say they are invalid (reactive-form classes or `aria-invalid`). */
const INVALID_SELECTOR = [
  'input.ng-invalid',
  'select.ng-invalid',
  'textarea.ng-invalid',
  '[formcontrolname].ng-invalid',
  '[aria-invalid="true"]',
].join(', ');

const FOCUSABLE_SELECTOR =
  'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [contenteditable="true"], [tabindex]:not([tabindex="-1"])';

/** Long enough for the zoneless change detection to paint the touched / invalid state. */
const SETTLE_MS = 60;

function isVisible(el: Element): boolean {
  return el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
}

/**
 * The first visible invalid control of a form, as something that can take focus
 * (the control itself, or the first focusable element inside a custom control).
 */
export function firstInvalidControl(form: Element): HTMLElement | null {
  for (const el of Array.from(form.querySelectorAll<HTMLElement>(INVALID_SELECTOR))) {
    if (el === form || !isVisible(el)) {
      continue;
    }
    const target = el.matches(FOCUSABLE_SELECTOR)
      ? el
      : el.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
    if (target && isVisible(target)) {
      return target;
    }
  }
  return null;
}

/**
 * Move to the first invalid field after a form was submitted with errors. On a long
 * form the marked field is often scrolled out of view, so "Lagre" seemed to do nothing
 * (docs/ux-guide.md §2.4). Does nothing when the form is valid or focus is already in
 * an invalid field.
 */
export function revealFirstInvalid(form: Element, doc: Document): boolean {
  const active = doc.activeElement;
  if (active && form.contains(active) && active.closest(INVALID_SELECTOR)) {
    return false;
  }
  const target = firstInvalidControl(form);
  if (!target) {
    return false;
  }
  target.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  target.focus({ preventScroll: true });
  return true;
}

/**
 * App-wide: listen for form submits and reveal the first invalid field once the form
 * has marked its errors. Call once at startup (an app initializer); every form in the
 * app gets it without importing anything.
 */
export function installInvalidSubmitFocus(): void {
  const doc = inject(DOCUMENT);
  const view = doc.defaultView;
  if (!view) {
    return;
  }
  const onSubmit = (event: Event) => {
    const form = event.target;
    if (!(form instanceof view.HTMLFormElement)) {
      return;
    }
    view.setTimeout(() => revealFirstInvalid(form, doc), SETTLE_MS);
  };
  doc.addEventListener('submit', onSubmit);
  inject(DestroyRef).onDestroy(() => doc.removeEventListener('submit', onSubmit));
}
