import { inject } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';
import { LanguageService } from '../i18n/language.service';

/**
 * A page that can hold unsaved input. Return false once the input is saved (set a flag
 * before navigating to the saved record), so the save itself is never questioned.
 */
export interface HasUnsavedChanges {
  hasUnsavedChanges(): boolean;
}

/**
 * Ask before leaving a form with unsaved input: Avbryt, a breadcrumb, the menu or the
 * browser's back button never throw work away silently (docs/ux-guide.md §2.4).
 *
 *   { path: 'new', canDeactivate: [unsavedChangesGuard], loadComponent: … }
 */
export const unsavedChangesGuard: CanDeactivateFn<HasUnsavedChanges> = (page) => {
  if (!page?.hasUnsavedChanges?.()) {
    return true;
  }
  const message = inject(LanguageService).translate('common.unsavedLeave');
  return globalThis.confirm?.(message) ?? true;
};
