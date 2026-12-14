import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { Icon } from '../../../../shared/ui/icon/icon';

/** One choice: a code ("H225") and its text in the UI language. */
export interface StatementOption {
  readonly code: string;
  readonly text: string;
}

const MAX_HITS = 40;
let nextId = 0;

/** Options whose code or text contains every word of the query (case-insensitive). */
export function filterStatements(
  options: readonly StatementOption[],
  query: string,
  limit = MAX_HITS,
): StatementOption[] {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const hits = words.length
    ? options.filter((o) => {
        const hay = `${o.code} ${o.text}`.toLocaleLowerCase();
        return words.every((w) => hay.includes(w));
      })
    : options;
  return hits.slice(0, limit);
}

/**
 * A searchable multi-select over the hazard (H) or precautionary (P) statement
 * catalogue: picked statements as removable chips (code + text), a search box
 * over code and text, and a list of matches to toggle. Keyboard: arrows move,
 * Enter toggles, Escape clears the search.
 */
@Component({
  selector: 'app-statement-picker',
  imports: [TranslocoPipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="flex flex-col gap-2" [attr.data-testid]="testId()">
      @if (picked().length) {
        <ul class="flex flex-col gap-1.5" [attr.aria-label]="label()">
          @for (s of picked(); track s.code) {
            <li
              class="flex items-start gap-2 rounded-tile border border-border bg-surface-2 py-1.5 pr-1 pl-2.5 text-ui"
            >
              <span class="font-mono text-meta font-bold text-fg">{{ s.code }}</span>
              <span class="min-w-0 flex-1 text-fg">{{ s.text }}</span>
              <button
                type="button"
                class="inline-flex h-6 w-6 flex-none items-center justify-center rounded-full text-fg-muted hover:bg-surface hover:text-fail"
                [attr.aria-label]="'chemicals.picker.remove' | transloco: { code: s.code }"
                (click)="toggle(s.code)"
              >
                <app-icon name="x" [size]="12" />
              </button>
            </li>
          }
        </ul>
      }
      <div
        class="flex h-10 items-center gap-2 rounded-tile border border-border bg-bg px-3 focus-within:border-accent focus-within:ring-3 focus-within:ring-accent-soft"
      >
        <app-icon name="search" [size]="15" class="text-fg-subtle" />
        <input
          [id]="inputId()"
          type="search"
          role="combobox"
          aria-autocomplete="list"
          autocomplete="off"
          [attr.aria-controls]="listId"
          [attr.aria-expanded]="open()"
          [attr.aria-activedescendant]="open() && active() >= 0 ? listId + '-' + active() : null"
          [attr.aria-describedby]="describedBy() || null"
          class="cf-bare h-full min-w-0 flex-1 bg-transparent text-ui text-fg outline-none"
          [placeholder]="placeholderKey() | transloco"
          [value]="query()"
          (input)="onInput($any($event.target).value)"
          (focus)="open.set(true)"
          (blur)="open.set(false)"
          (keydown)="onKeydown($event)"
          [attr.data-testid]="testId() + '-input'"
        />
      </div>
      @if (open() && (query().trim() || hits().length)) {
        <ul
          [id]="listId"
          role="listbox"
          aria-multiselectable="true"
          class="flex max-h-64 flex-col overflow-y-auto rounded-tile border border-border bg-surface p-1"
        >
          @for (o of hits(); track o.code; let i = $index) {
            <li
              [id]="listId + '-' + i"
              role="option"
              [attr.aria-selected]="isPicked(o.code)"
              class="flex cursor-pointer items-start gap-2 rounded-lg px-2.5 py-2 text-ui hover:bg-surface-2"
              [class.bg-surface-2]="i === active()"
              tabindex="-1"
              (mousedown)="$event.preventDefault()"
              (click)="toggle(o.code)"
              (keydown.enter)="toggle(o.code)"
              [attr.data-testid]="testId() + '-option'"
            >
              <span
                class="mt-0.5 inline-flex h-4 w-4 flex-none items-center justify-center rounded border"
                [class]="isPicked(o.code) ? 'border-accent bg-accent text-white' : 'border-border'"
                aria-hidden="true"
              >
                @if (isPicked(o.code)) {
                  <app-icon name="check" [size]="11" />
                }
              </span>
              <span class="font-mono text-meta font-bold text-fg">{{ o.code }}</span>
              <span class="min-w-0 flex-1 text-fg">{{ o.text }}</span>
            </li>
          } @empty {
            <li class="px-2.5 py-2 text-ui text-fg-muted">
              {{ 'chemicals.picker.noHits' | transloco }}
            </li>
          }
        </ul>
      }
    </div>
  `,
})
export class StatementPicker {
  readonly options = input.required<readonly StatementOption[]>();
  readonly value = input<readonly string[]>([]);
  readonly inputId = input(`cf-statement-${++nextId}`);
  readonly label = input('');
  readonly placeholderKey = input('chemicals.picker.placeholder');
  readonly describedBy = input('');
  readonly testId = input('statement-picker');
  readonly valueChange = output<readonly string[]>();

  protected readonly listId = `cf-statement-list-${++nextId}`;
  protected readonly query = signal('');
  protected readonly open = signal(false);
  protected readonly active = signal(-1);

  private readonly byCode = computed(() => new Map(this.options().map((o) => [o.code, o])));
  /** Picked codes in the order picked; unknown codes still show (as the bare code). */
  protected readonly picked = computed<StatementOption[]>(() =>
    this.value().map((code) => this.byCode().get(code) ?? { code, text: '' }),
  );
  protected readonly hits = computed(() => filterStatements(this.options(), this.query()));

  protected isPicked(code: string): boolean {
    return this.value().includes(code);
  }

  protected onInput(text: string): void {
    this.query.set(text);
    this.open.set(true);
    this.active.set(text.trim() ? 0 : -1);
  }

  protected toggle(code: string): void {
    const current = this.value();
    this.valueChange.emit(
      current.includes(code) ? current.filter((c) => c !== code) : [...current, code],
    );
  }

  protected onKeydown(event: KeyboardEvent): void {
    const items = this.hits();
    if (event.key === 'ArrowDown' && items.length) {
      event.preventDefault();
      this.open.set(true);
      this.active.set((this.active() + 1) % items.length);
    } else if (event.key === 'ArrowUp' && items.length) {
      event.preventDefault();
      this.active.set((this.active() - 1 + items.length) % items.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const hit = items[this.active()];
      if (hit) {
        this.toggle(hit.code);
      }
    } else if (event.key === 'Escape' && this.query()) {
      event.stopPropagation();
      this.query.set('');
      this.active.set(-1);
    }
  }
}
