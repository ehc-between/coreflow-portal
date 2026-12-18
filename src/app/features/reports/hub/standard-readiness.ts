import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { Observable, Subscription, catchError, forkJoin, of, shareReplay } from 'rxjs';
import { LanguageService } from '../../../core/i18n/language.service';
import { GapFillInFields } from '../../../core/locations/locations.models';
import { SelectedOrgService } from '../../../core/org/selected-org.service';
import { StandardsApi } from '../../../core/standards/standards-api';
import {
  AuditPrep,
  FrameworkReadiness,
  RequirementGap,
} from '../../../core/standards/standards.models';
import { pluralKey } from '../../../shared/i18n/plural';
import { LocalDatePipe, LocalDuePipe } from '../../../shared/locale/locale-pipes';
import { StandardChoice } from '../../../shared/outputs/generate-dialog';
import { localized } from '../../../shared/outputs/output-display';
import { LocationFillIn } from '../../../shared/requirement-locations/location-fill-in';
import { TEXT_LINK } from '../../../shared/requirement-locations/location-links';
import { Badge } from '../../../shared/ui/badge/badge';
import { Button } from '../../../shared/ui/button/button';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { ErrorState } from '../../../shared/ui/error-state/error-state';
import { LoadingState } from '../../../shared/ui/loading-state/loading-state';
import { ProgressBar } from '../../../shared/ui/progress-bar/progress-bar';
import { ReportsStatusLink } from '../components/status-link';
import { frameworkLabelKey, isTranslated } from '../data/report-display';
import { ReportRow, StandardOutputs, shortStandardLabel, standardRows } from './report-groups';
import { STEPS, Step, StepState, auditOverdue, stepStates } from './standard-readiness.logic';

/** Gaps listed per standard; the rest are on the standard's gaps page. */
const GAP_PREVIEW = 5;

type Gap = RequirementGap & GapFillInFields;

interface Detail {
  readonly gaps: readonly Gap[];
  readonly gapTotal: number;
  readonly prep: AuditPrep | null;
}

type DetailState =
  | { readonly status: 'loading' }
  | { readonly status: 'error' }
  | { readonly status: 'loaded'; readonly detail: Detail };

const CHIP =
  'inline-flex min-h-9 max-w-full items-center truncate rounded-full border px-3.5 text-ui whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none';
const CHIP_OFF = 'border-border bg-surface text-fg hover:bg-surface-2';
const CHIP_ON = 'border-accent bg-accent-soft text-accent';

const STEP_DOT: Readonly<Record<StepState, string>> = {
  // Ink on soft tones (AA); the solid fills need an on-colour token this branch lacks.
  done: 'bg-pass-soft text-pass-ink',
  current: 'border-2 border-accent bg-accent-soft text-fg',
  todo: 'bg-surface-2 text-fg-muted',
};

/**
 * "Klar for revisjon" on the Rapporter hub (S5, #150): per enabled standard, how many
 * requirements are documented (kravdekning), what is missing (each gap links to where it
 * is filled in), the documentation itself, and the standard's reports. The path is
 * explicit in three steps: fill in what is missing → review and make (the make dialog
 * checks for gaps first) → download and share (Arkiv). The next audit date, when it has
 * passed, and documentation older than a year are flagged. Needs the standards module
 * and `standards:read` (the hub decides).
 */
@Component({
  selector: 'app-standard-readiness',
  imports: [
    RouterLink,
    TranslocoPipe,
    Badge,
    Button,
    EmptyState,
    ErrorState,
    LoadingState,
    LocalDatePipe,
    LocalDuePipe,
    LocationFillIn,
    ProgressBar,
    ReportsStatusLink,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <section
      class="mb-8 rounded-card border border-border bg-surface p-5"
      aria-labelledby="standard-readiness-title"
      data-testid="standard-readiness"
    >
      <h2 id="standard-readiness-title" class="font-display text-section font-bold text-fg">
        {{ 'reports.readiness.title' | transloco }}
      </h2>
      <p class="mt-1 max-w-[70ch] text-ui text-fg-muted">
        {{ 'reports.readiness.intro' | transloco }}
      </p>
      <app-reports-status-link class="mt-1" />

      @if (failed()) {
        <div class="mt-4" data-testid="standard-readiness-failed">
          <app-error-state bodyKey="reports.readiness.error" (retry)="retry.emit()" />
        </div>
      } @else if (standards().length === 0) {
        <div class="mt-4">
          <app-empty-state
            [compact]="true"
            titleKey="reports.readiness.empty.title"
            bodyKey="reports.readiness.empty.body"
            ctaKey="reports.readiness.empty.cta"
            ctaLink="/settings/standards"
            data-testid="standard-readiness-empty"
          />
        </div>
      } @else {
        @if (standards().length > 1) {
          <div
            class="mt-4 flex flex-wrap gap-2"
            role="group"
            [attr.aria-label]="'reports.readiness.pick' | transloco"
          >
            @for (s of standards(); track s.key) {
              <button
                type="button"
                [class]="chip(s.key === selectedKey())"
                [attr.aria-pressed]="s.key === selectedKey()"
                (click)="select(s.key)"
                [attr.data-testid]="'readiness-pick-' + s.key"
              >
                {{ chipLabel(s) }}
              </button>
            }
          </div>
        }

        @switch (state().status) {
          @case ('loading') {
            <div class="mt-4"><app-loading-state [rows]="3" /></div>
          }
          @case ('error') {
            <div class="mt-4">
              <app-error-state bodyKey="reports.readiness.error" (retry)="reload()" />
            </div>
          }
          @case ('loaded') {
            @if (detail(); as d) {
              <div class="mt-4" data-testid="standard-readiness-detail">
                <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h3 class="text-card font-bold text-fg">{{ selectedName() }}</h3>
                  @if (score(); as r) {
                    <span class="text-ui font-semibold text-fg" data-testid="readiness-score">
                      {{ 'reports.readiness.coverage' | transloco: { score: r.score } }}
                    </span>
                  }
                </div>
                @if (score(); as r) {
                  <div class="mt-2">
                    <app-progress-bar
                      [value]="r.score"
                      [label]="'reports.readiness.coverage' | transloco: { score: r.score }"
                    />
                  </div>
                  <p class="mt-1.5 text-meta text-fg-muted">
                    {{
                      'reports.readiness.counts'
                        | transloco: { covered: r.covered, applicable: r.applicable }
                    }}
                    @if (r.partial > 0) {
                      · {{ 'reports.readiness.partial' | transloco: { count: r.partial } }}
                    }
                  </p>
                }

                <div class="mt-2 flex flex-wrap gap-2">
                  @if (overdueAudit(); as a) {
                    <app-badge tone="fail" data-testid="readiness-audit-overdue">
                      {{
                        'reports.readiness.auditOverdue' | transloco: { date: (a.date | localDue) }
                      }}
                    </app-badge>
                  } @else if (d.prep?.next_audit?.date; as date) {
                    <app-badge tone="neutral">
                      {{ 'reports.readiness.nextAudit' | transloco: { date: (date | localDue) } }}
                    </app-badge>
                  }
                  @if (stale() > 0) {
                    <app-badge tone="warn" data-testid="readiness-stale">
                      {{ 'reports.readiness.stale' | transloco: { count: stale() } }}
                    </app-badge>
                  }
                </div>

                <ol class="mt-5 flex flex-col gap-4" data-testid="readiness-steps">
                  @for (step of steps; track step; let i = $index) {
                    <li class="grid grid-cols-[28px_minmax(0,1fr)] gap-3">
                      <span
                        class="flex size-7 items-center justify-center rounded-full text-meta font-bold"
                        [class]="stepDot[stepState()[step]]"
                        aria-hidden="true"
                        >{{ stepState()[step] === 'done' ? '✓' : i + 1 }}</span
                      >
                      <div class="min-w-0" [attr.data-testid]="'readiness-step-' + step">
                        <h4 class="text-ui font-bold text-fg">
                          {{ 'reports.readiness.steps.' + step + '.title' | transloco }}
                          <span class="sr-only"
                            >({{
                              'reports.readiness.stepState.' + stepState()[step] | transloco
                            }})</span
                          >
                        </h4>
                        @switch (step) {
                          @case ('fill') {
                            @if (d.gapTotal === 0) {
                              <p
                                class="mt-0.5 text-meta text-pass-ink"
                                data-testid="readiness-complete"
                              >
                                {{ 'reports.readiness.steps.fill.done' | transloco }}
                              </p>
                            } @else {
                              <p class="mt-0.5 text-meta text-fg-muted">
                                {{
                                  'reports.readiness.steps.fill.missing'
                                    | transloco: { count: d.gapTotal }
                                }}
                              </p>
                              <ul class="mt-2 flex flex-col gap-2">
                                @for (gap of d.gaps; track gap.ref) {
                                  <li
                                    class="rounded-tile border border-border px-3 py-2"
                                    data-testid="readiness-gap"
                                  >
                                    <p class="text-ui text-fg [overflow-wrap:anywhere]">
                                      <span class="font-semibold">{{ gap.number }}</span>
                                      {{ gap.title }}
                                      @if (gap.status === 'partial') {
                                        <span class="text-meta text-fg-muted">
                                          · {{ 'reports.readiness.partialOne' | transloco }}
                                        </span>
                                      }
                                    </p>
                                    <app-location-fill-in [gap]="gap" />
                                  </li>
                                }
                              </ul>
                              <a
                                [routerLink]="['/standards/gaps', selectedKey()]"
                                [class]="textLink"
                                class="mt-2 inline-block text-ui"
                                data-testid="readiness-all-gaps"
                              >
                                {{
                                  pluralKey('reports.readiness.allGaps', d.gapTotal)
                                    | transloco: { count: d.gapTotal }
                                }}
                              </a>
                            }
                            <a
                              [routerLink]="['/standards', selectedKey()]"
                              [class]="textLink"
                              class="mt-1 block w-fit text-ui"
                              data-testid="readiness-evidence"
                            >
                              {{ 'reports.readiness.evidence' | transloco }}
                            </a>
                          }
                          @case ('make') {
                            <p class="mt-0.5 text-meta text-fg-muted">
                              {{ 'reports.readiness.steps.make.body' | transloco }}
                            </p>
                            @if (rows().length === 0) {
                              <p class="mt-2 text-meta text-fg-muted">
                                {{ 'reports.readiness.noReports' | transloco }}
                              </p>
                            }
                            <ul class="mt-2 flex flex-col">
                              @for (row of rows(); track row.id; let first = $first) {
                                <li
                                  class="flex flex-wrap items-center justify-between gap-2 py-2"
                                  [class.border-t]="!first"
                                  [class.border-border]="!first"
                                  data-testid="readiness-report"
                                >
                                  <div class="min-w-0">
                                    <p class="text-ui font-semibold text-fg">{{ title(row) }}</p>
                                    @if (row.output.last; as last) {
                                      <p class="text-meta text-fg-muted">
                                        {{
                                          'reports.hub.meta.lastMade'
                                            | transloco
                                              : {
                                                  date:
                                                    (last.generated_at | localDate: 'mediumDate'),
                                                }
                                        }}
                                      </p>
                                    }
                                  </div>
                                  <div class="flex items-center gap-2">
                                    <app-badge [tone]="row.status.tone">
                                      {{
                                        'reports.hub.status.' + row.status.key
                                          | transloco: { count: row.status.count ?? 0 }
                                      }}
                                    </app-badge>
                                    <app-button
                                      variant="secondary"
                                      size="sm"
                                      (click)="make.emit(row)"
                                      data-testid="readiness-make"
                                    >
                                      {{ 'reports.readiness.make' | transloco }}
                                    </app-button>
                                  </div>
                                </li>
                              }
                            </ul>
                          }
                          @case ('share') {
                            <p class="mt-0.5 text-meta text-fg-muted">
                              {{ 'reports.readiness.steps.share.body' | transloco }}
                            </p>
                            <a
                              [routerLink]="archiveLink()"
                              [class]="textLink"
                              class="mt-1 inline-block text-ui"
                              data-testid="readiness-archive"
                            >
                              {{ 'reports.readiness.archive' | transloco }}
                            </a>
                          }
                        }
                      </div>
                    </li>
                  }
                </ol>
              </div>
            }
          }
        }
      }
    </section>
  `,
})
export class StandardReadiness {
  private readonly api = inject(StandardsApi);
  private readonly org = inject(SelectedOrgService);
  private readonly language = inject(LanguageService);

  /** The org's enabled standards. */
  readonly standards = input<readonly StandardChoice[]>([]);
  /** Per-standard report outputs the hub has loaded (with readiness). */
  readonly outputs = input<readonly StandardOutputs[]>([]);
  readonly archiveLink = input('/reports/saved');
  /** Opens the hub's make dialog (it checks for gaps before making the file). */
  readonly make = output<ReportRow>();
  /** The hub could not read the enabled standards: show an error, not "none chosen". */
  readonly failed = input(false);
  /** Retry from the error state (the hub reloads). */
  readonly retry = output<void>();

  protected readonly steps = STEPS;
  protected readonly stepDot = STEP_DOT;
  protected readonly pluralKey = pluralKey;
  /** Readiness covers every standard: read once per org (and on retry), not per chip. */
  private readinessCache: {
    orgId: string;
    data: Observable<readonly FrameworkReadiness[]>;
  } | null = null;
  protected readonly textLink = TEXT_LINK;

  private readonly picked = signal<string | null>(null);
  private readonly readiness = signal<readonly FrameworkReadiness[]>([]);
  protected readonly state = signal<DetailState>({ status: 'loading' });
  private readonly reloads = signal(0);
  private sub: Subscription | null = null;
  private readonly today = new Date();

  protected readonly selectedKey = computed(() => {
    const keys = this.standards().map((s) => s.key);
    const picked = this.picked();
    return picked && keys.includes(picked) ? picked : (keys[0] ?? null);
  });
  /** The standard's nb / en label from the reports scope ("ISO 27001 – informasjonssikkerhet"). */
  protected readonly selectedName = computed(() => {
    const s = this.standards().find((c) => c.key === this.selectedKey());
    return s ? this.label(s) : '';
  });
  protected readonly detail = computed(() => {
    const s = this.state();
    return s.status === 'loaded' ? s.detail : null;
  });
  protected readonly score = computed(
    () => this.readiness().find((r) => r.standard_key === this.selectedKey()) ?? null,
  );
  /** Covered requirements whose newest documentation is older than a year. */
  protected readonly stale = computed(() => {
    const r = this.score();
    return r ? Math.max(0, r.covered - r.fresh) : 0;
  });
  protected readonly rows = computed(() => {
    const std = this.outputs().find((s) => s.standardKey === this.selectedKey());
    return std ? standardRows(std) : [];
  });
  protected readonly overdueAudit = computed(() => {
    const audit = this.detail()?.prep?.next_audit ?? null;
    return auditOverdue(audit, this.today) ? audit : null;
  });
  protected readonly stepState = computed<Readonly<Record<Step, StepState>>>(() =>
    stepStates(this.detail()?.gapTotal ?? 1, this.rows()),
  );

  constructor() {
    effect(() => {
      const orgId = this.org.currentOrgId();
      const key = this.selectedKey();
      this.language.active();
      this.reloads();
      if (orgId && key) {
        untracked(() => this.load(orgId, key));
      }
    });
    inject(DestroyRef).onDestroy(() => this.sub?.unsubscribe());
  }

  protected chip(on: boolean): string {
    return `${CHIP} ${on ? CHIP_ON : CHIP_OFF}`;
  }

  protected select(key: string): void {
    this.picked.set(key);
  }

  protected reload(): void {
    this.readinessCache = null;
    this.reloads.update((n) => n + 1);
  }

  /** Localized label; the catalogue name (English) only when the scope has none. */
  private label(s: StandardChoice): string {
    this.language.active();
    const key = frameworkLabelKey(s.key);
    const text = this.language.translate(key);
    return isTranslated(text, key) ? text : s.name.split(' — ')[0];
  }

  /** Short chip text: "ISO 27001". */
  protected chipLabel(s: StandardChoice): string {
    return shortStandardLabel(this.label(s));
  }

  protected title(row: ReportRow): string {
    return localized(row.output.title, this.language.active());
  }

  private readinessOf(orgId: string): Observable<readonly FrameworkReadiness[]> {
    if (this.readinessCache?.orgId !== orgId) {
      const data = this.api.readiness(orgId).pipe(shareReplay({ bufferSize: 1, refCount: false }));
      this.readinessCache = { orgId, data };
    }
    return this.readinessCache.data;
  }

  private load(orgId: string, key: string): void {
    this.sub?.unsubscribe();
    this.state.set({ status: 'loading' });
    this.sub = forkJoin({
      readiness: this.readinessOf(orgId),
      gaps: this.api.gaps(orgId, key, { limit: GAP_PREVIEW }),
      // The audit date is extra: without it the view still works.
      prep: this.api.auditPrep(orgId, key).pipe(catchError(() => of(null))),
    }).subscribe({
      next: ({ readiness, gaps, prep }) => {
        this.readiness.set(readiness);
        this.state.set({
          status: 'loaded',
          detail: { gaps: gaps.items as readonly Gap[], gapTotal: gaps.total, prep },
        });
      },
      error: () => {
        this.readinessCache = null;
        this.state.set({ status: 'error' });
      },
    });
  }
}
