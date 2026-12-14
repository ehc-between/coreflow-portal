import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { catchError, debounceTime, distinctUntilChanged, map, of, switchMap } from 'rxjs';
import { SelectedOrgService } from '../../../core/org/selected-org.service';
import { Icon } from '../../../shared/ui/icon/icon';
import { PeopleApi } from '../data/people-api';

/** The picked employee (enough to show and submit). */
export interface PickedEmployee {
  readonly id: string;
  readonly full_name: string;
  readonly code: string | null;
  readonly position_id: string | null;
  readonly subtitle: string | null;
}

let nextId = 0;

/**
 * Pick one current employee from the People register by name (search-as-you-type
 * over `GET /people/employees?q=`). Keyboard: arrows move, Enter picks, Escape
 * clears. `locked` shows the picked employee without "Change" (edit mode).
 */
@Component({
  selector: 'app-hs-employee-picker',
  imports: [TranslocoPipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (value(); as v) {
      <div
        class="flex min-h-10 flex-wrap items-center gap-2 rounded-tile border border-border bg-bg px-3 py-1.5"
        data-testid="hs-employee-picked"
      >
        <span class="min-w-0 flex-1 text-ui text-fg">
          <span class="font-semibold">{{ v.full_name }}</span>
          @if (v.subtitle) {
            <span class="text-fg-muted"> · {{ v.subtitle }}</span>
          }
        </span>
        @if (!locked()) {
          <button
            type="button"
            class="inline-flex h-8 items-center gap-1 rounded-tile px-2 text-ui font-semibold text-fg-muted hover:bg-surface-2 hover:text-fail"
            (click)="valueChange.emit(null)"
          >
            <app-icon name="x" [size]="13" />
            {{ 'healthSurveillance.picker.change' | transloco }}
          </button>
        }
      </div>
    } @else {
      <div
        class="flex h-10 items-center gap-2 rounded-tile border border-border bg-bg px-3 focus-within:border-accent focus-within:ring-3 focus-within:ring-accent-soft"
        [class.border-fail]="invalid()"
      >
        <app-icon name="search" [size]="15" class="text-fg-subtle" />
        <input
          [id]="inputId()"
          type="search"
          role="combobox"
          aria-autocomplete="list"
          autocomplete="off"
          [attr.aria-controls]="listId"
          [attr.aria-expanded]="results().length > 0"
          [attr.aria-activedescendant]="active() >= 0 ? listId + '-' + active() : null"
          [attr.aria-invalid]="invalid() || null"
          data-bare
          class="cf-bare h-full min-w-0 flex-1 bg-transparent text-ui text-fg outline-none"
          [placeholder]="'healthSurveillance.picker.employeePlaceholder' | transloco"
          [value]="query()"
          (input)="query.set($any($event.target).value)"
          (keydown)="onKeydown($event)"
          data-testid="hs-employee-input"
        />
      </div>
      @if (query().trim().length >= 1) {
        <ul
          [id]="listId"
          role="listbox"
          class="mt-1.5 flex max-h-64 flex-col overflow-y-auto rounded-tile border border-border bg-surface p-1"
        >
          @for (e of results(); track e.id; let i = $index) {
            <li
              [id]="listId + '-' + i"
              role="option"
              [attr.aria-selected]="i === active()"
              class="flex cursor-pointer flex-col rounded-lg px-2.5 py-2 text-ui hover:bg-surface-2"
              [class.bg-surface-2]="i === active()"
              tabindex="-1"
              (click)="choose(e)"
              (keydown.enter)="choose(e)"
              (mousedown)="$event.preventDefault()"
            >
              <span class="font-semibold text-fg">{{ e.full_name }}</span>
              @if (e.subtitle) {
                <span class="text-meta text-fg-muted">{{ e.subtitle }}</span>
              }
            </li>
          } @empty {
            <li class="px-2.5 py-2 text-ui text-fg-muted">
              {{
                (searching()
                  ? 'healthSurveillance.common.loading'
                  : 'healthSurveillance.picker.noHits'
                ) | transloco
              }}
            </li>
          }
        </ul>
      }
    }
  `,
})
export class HsEmployeePicker {
  private readonly api = inject(PeopleApi);
  private readonly selectedOrg = inject(SelectedOrgService);

  readonly value = input<PickedEmployee | null>(null);
  readonly inputId = input(`cf-hs-employee-${++nextId}`);
  readonly locked = input(false);
  readonly invalid = input(false);
  readonly valueChange = output<PickedEmployee | null>();

  protected readonly listId = `cf-hs-employee-list-${++nextId}`;
  protected readonly query = signal('');
  protected readonly results = signal<readonly PickedEmployee[]>([]);
  protected readonly searching = signal(false);
  protected readonly active = signal(-1);

  constructor() {
    const sub = toObservable(computed(() => this.query().trim()))
      .pipe(
        debounceTime(250),
        distinctUntilChanged(),
        switchMap((q) => {
          const orgId = this.selectedOrg.currentOrgId();
          if (!orgId || !q) {
            return of<readonly PickedEmployee[]>([]);
          }
          this.searching.set(true);
          return this.api
            .listEmployees(orgId, {
              q,
              status: ['onboarding', 'active', 'on_leave', 'offboarding'],
              limit: 20,
            })
            .pipe(
              map((page) =>
                page.items.map((e) => ({
                  id: e.id,
                  full_name: e.full_name,
                  code: e.code,
                  position_id: e.position?.id ?? null,
                  subtitle:
                    [e.position?.name ?? e.job_title, e.department?.name]
                      .filter(Boolean)
                      .join(' · ') || null,
                })),
              ),
              catchError(() => of<readonly PickedEmployee[]>([])),
            );
        }),
      )
      .subscribe((items) => {
        this.searching.set(false);
        this.results.set(items);
        this.active.set(items.length > 0 ? 0 : -1);
      });
    inject(DestroyRef).onDestroy(() => sub.unsubscribe());
  }

  protected onKeydown(event: KeyboardEvent): void {
    const items = this.results();
    if (event.key === 'ArrowDown' && items.length) {
      event.preventDefault();
      this.active.set((this.active() + 1) % items.length);
    } else if (event.key === 'ArrowUp' && items.length) {
      event.preventDefault();
      this.active.set((this.active() - 1 + items.length) % items.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const hit = items[this.active()];
      if (hit) {
        this.choose(hit);
      }
    } else if (event.key === 'Escape' && this.query()) {
      event.stopPropagation();
      this.query.set('');
    }
  }

  protected choose(e: PickedEmployee): void {
    this.valueChange.emit(e);
    this.query.set('');
    this.results.set([]);
  }
}
