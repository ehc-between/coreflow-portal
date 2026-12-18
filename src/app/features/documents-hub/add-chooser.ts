import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { Icon } from '../../shared/ui/icon/icon';
import { TypeFlag, isHandbookType } from './documents-hub-data';

/** One answer to "Hva vil du legge til?", in plain words, and where it goes. */
export interface AddChoice {
  readonly key: string;
  readonly link: string;
  /** The document type this choice preselects, resolved against the org's types. */
  readonly preset?: string;
}

/** A choice as shown: the type it resolved to, or none (the form asks). */
export interface ShownChoice {
  readonly key: string;
  readonly link: string;
  readonly query: Readonly<Record<string, string>> | null;
  /** A preset was wanted but the org has no such type: the form asks for one. */
  readonly pickType: boolean;
  /** The resolved type is a work procedure, shown in Håndbok. */
  readonly inHandbook: boolean;
}

/**
 * The org's type for `kind`: the exact key, else the first key starting with it
 * (`plan` → `plan_bcp`, as `?kind=plan` matches elsewhere). Null when none.
 */
export function resolveTypeKey(
  kind: string,
  types: readonly (TypeFlag & { readonly active?: boolean })[],
): string | null {
  const active = types.filter((t) => t.active !== false);
  return (
    active.find((t) => t.key === kind)?.key ??
    active.find((t) => t.key.startsWith(kind))?.key ??
    null
  );
}

/** The choices with their presets resolved; no preset (and a hint) when the type is missing. */
export function shownChoices(
  types: readonly (TypeFlag & { readonly active?: boolean })[],
): ShownChoice[] {
  return ADD_CHOICES.map((choice) => {
    const key = choice.preset ? resolveTypeKey(choice.preset, types) : null;
    return {
      key: choice.key,
      link: choice.link,
      query: key ? { type: key } : null,
      pickType: !!choice.preset && !key,
      inHandbook: !!key && isHandbookType(key, types),
    };
  });
}

/**
 * The choices of "Legg til dokument" (S4, #149): the user says what they have, not which
 * document type or register it belongs to. Procedures are documents too; they show in
 * Håndbok. A file from someone else (certificate, report, customer requirement) is an
 * external document, which takes the file as an attachment.
 */
export const ADD_CHOICES: readonly AddChoice[] = [
  { key: 'policy', link: '/documents/new', preset: 'policy' },
  { key: 'procedure', link: '/documents/new', preset: 'procedure' },
  { key: 'plan', link: '/documents/new', preset: 'plan' },
  { key: 'external', link: '/documents/external/new' },
  { key: 'template', link: '/documents/templates' },
  { key: 'other', link: '/documents/new' },
];

/**
 * The "Hva vil du legge til?" panel under the page header. It opens from the primary
 * action and takes focus; Escape and "Lukk" close it (the opener gets focus back).
 */
@Component({
  selector: 'app-documents-add-chooser',
  imports: [RouterLink, TranslocoPipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block', '(keydown.escape)': 'closed.emit()' },
  template: `
    <section
      [id]="panelId()"
      class="mb-6 rounded-card border border-accent-border bg-surface p-5"
      aria-labelledby="documents-add-title"
      data-testid="documents-add-chooser"
    >
      <div class="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2
            #heading
            id="documents-add-title"
            tabindex="-1"
            class="text-card font-semibold text-fg focus-visible:outline-none"
          >
            {{ 'hubs.documents.add.title' | transloco }}
          </h2>
          <p class="mt-0.5 text-ui text-fg-muted">{{ 'hubs.documents.add.intro' | transloco }}</p>
        </div>
        <button
          type="button"
          class="inline-flex h-8 flex-none items-center gap-1 rounded-tile px-2 text-ui font-semibold text-fg-muted hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
          (click)="closed.emit()"
          data-testid="documents-add-close"
        >
          <app-icon name="x" [size]="14" />
          {{ 'hubs.documents.add.close' | transloco }}
        </button>
      </div>
      <ul class="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        @for (choice of choices(); track choice.key) {
          <li class="min-w-0">
            <a
              [routerLink]="choice.link"
              [queryParams]="choice.query"
              class="flex h-full flex-col gap-0.5 rounded-tile border border-border bg-bg p-3.5 text-fg no-underline hover:border-accent focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
              data-testid="documents-add-choice"
              [attr.data-key]="choice.key"
            >
              <b class="text-body font-semibold">{{
                'hubs.documents.add.choices.' + choice.key + '.label' | transloco
              }}</b>
              <span class="text-ui text-fg-muted">{{
                'hubs.documents.add.choices.' + choice.key + '.hint' | transloco
              }}</span>
              @if (choice.inHandbook) {
                <span class="text-meta text-fg-subtle" data-testid="documents-add-handbook">{{
                  'hubs.documents.add.inHandbook' | transloco
                }}</span>
              }
              @if (choice.pickType) {
                <span class="text-meta text-fg-subtle" data-testid="documents-add-pick-type">{{
                  'hubs.documents.add.pickType' | transloco
                }}</span>
              }
            </a>
          </li>
        }
      </ul>
    </section>
  `,
})
export class DocumentsAddChooser {
  private readonly injector = inject(Injector);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  /** The panel's id, for the opener's `aria-controls`. */
  readonly panelId = input('documents-add-panel');
  /** The org's document types (key + Håndbok flag), to resolve the presets. */
  readonly types = input<readonly (TypeFlag & { readonly active?: boolean })[]>([]);
  readonly closed = output<void>();

  protected readonly choices = computed(() => shownChoices(this.types()));

  constructor() {
    afterNextRender(() => this.heading().nativeElement.focus(), { injector: this.injector });
  }
}
