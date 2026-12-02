import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LanguageService } from '../i18n/language.service';
import { firstInvalidControl, revealFirstInvalid } from './invalid-submit-focus';
import { HasUnsavedChanges, unsavedChangesGuard } from './unsaved-changes.guard';

function form(html: string): HTMLFormElement {
  const el = document.createElement('form');
  el.innerHTML = html;
  document.body.appendChild(el);
  return el;
}

describe('invalid-submit focus', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('finds the first visible invalid control, in document order', () => {
    const f = form(`
      <input id="ok" class="ng-valid" />
      <input id="hidden" class="ng-invalid" style="display:none" />
      <app-picker formcontrolname="owner" class="ng-invalid"><button id="inner">x</button></app-picker>
      <input id="later" class="ng-invalid" />
    `);
    // jsdom has no layout: treat every element that is not display:none as visible.
    vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(function (this: Element) {
      const hidden = (this as HTMLElement).style?.display === 'none';
      return (hidden ? [] : [{}]) as unknown as DOMRectList;
    });
    expect(firstInvalidControl(f)?.id).toBe('inner');
    vi.restoreAllMocks();
  });

  it('focuses the field, and leaves focus alone when it is already in an invalid field', () => {
    const f = form(`<input id="a" aria-invalid="true" /><input id="b" aria-invalid="true" />`);
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    expect(revealFirstInvalid(f, document)).toBe(true);
    expect(document.activeElement?.id).toBe('a');
    (f.querySelector('#b') as HTMLElement).focus();
    expect(revealFirstInvalid(f, document)).toBe(false);
    expect(document.activeElement?.id).toBe('b');
    vi.restoreAllMocks();
  });

  it('does nothing for a valid form', () => {
    const f = form(`<input class="ng-valid" />`);
    expect(revealFirstInvalid(f, document)).toBe(false);
  });
});

describe('unsavedChangesGuard', () => {
  const run = (page: HasUnsavedChanges | null) =>
    TestBed.runInInjectionContext(() =>
      unsavedChangesGuard(
        page as HasUnsavedChanges,
        {} as ActivatedRouteSnapshot,
        {} as RouterStateSnapshot,
        {} as RouterStateSnapshot,
      ),
    );

  afterEach(() => vi.restoreAllMocks());

  it('lets a clean page go without asking', () => {
    TestBed.configureTestingModule({
      providers: [{ provide: LanguageService, useValue: { translate: (k: string) => k } }],
    });
    const confirm = vi.spyOn(globalThis, 'confirm');
    expect(run({ hasUnsavedChanges: () => false })).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });

  it('asks before leaving unsaved input, and stays when the user says no', () => {
    TestBed.configureTestingModule({
      providers: [{ provide: LanguageService, useValue: { translate: (k: string) => k } }],
    });
    const confirm = vi.spyOn(globalThis, 'confirm').mockReturnValue(false);
    expect(run({ hasUnsavedChanges: () => true })).toBe(false);
    expect(confirm).toHaveBeenCalledWith('common.unsavedLeave');
  });
});
