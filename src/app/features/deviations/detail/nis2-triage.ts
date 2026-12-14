import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { Nis2Clock } from '../../../core/deviations/deviation.models';
import { LocalDatePipe } from '../../../shared/locale/locale-pipes';
import { Icon } from '../../../shared/ui/icon/icon';
import { StatusBadge } from '../../../shared/ui/status-badge/status-badge';
import { obligationToneValue } from '../deviation-display';

/** The answer to "Vesentlig hendelse (NIS2)?": yes, no, or not assessed yet (null). */
export type Nis2Answer = boolean | null;

const ANSWERS: readonly { readonly value: Nis2Answer; readonly key: string }[] = [
  { value: true, key: 'yes' },
  { value: false, key: 'no' },
  { value: null, key: 'unknown' },
];

/**
 * "Vesentlig hendelse (NIS2)?" (NIS2 art. 23(3)) on a deviation with NIS2 among its standards
 * (`nis2_clock` is set). Ja / Nei / Ikke vurdert writes `PATCH reporting: {nis2_triage:
 * {significant}}`. While significant or not assessed, the three deadlines (24 t early warning,
 * 72 t notification, 1 mnd final report) show with their state; an overdue one turns red.
 */
@Component({
  selector: 'app-deviation-nis2-triage',
  imports: [TranslocoPipe, LocalDatePipe, Icon, StatusBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let c = clock();
    <section
      class="rounded-card border bg-surface p-5"
      [class]="
        c.overdue ? 'border-fail/40' : c.significant === false ? 'border-border' : 'border-warn/40'
      "
      aria-labelledby="dev-nis2-title"
      data-testid="nis2-triage"
    >
      <div class="mb-1 flex flex-wrap items-center gap-2">
        <app-icon name="shield" [size]="17" class="text-fg-muted" />
        <h2 id="dev-nis2-title" class="font-display text-section font-bold text-fg">
          {{ 'deviations.nis2Triage.title' | transloco }}
        </h2>
      </div>
      <p class="mb-3 text-meta text-fg-muted">{{ 'deviations.nis2Triage.intro' | transloco }}</p>

      <div
        class="inline-flex flex-wrap gap-1 rounded-tile border border-border bg-bg p-1"
        role="group"
        aria-labelledby="dev-nis2-title"
      >
        @for (a of answers; track a.key) {
          <button
            type="button"
            class="h-9 rounded-tile px-3 text-ui font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60"
            [class]="a.value === answer() ? 'bg-accent text-white' : 'text-fg hover:bg-surface-2'"
            [attr.aria-pressed]="a.value === answer()"
            [disabled]="!canEdit() || busy()"
            [attr.data-testid]="'nis2-answer-' + a.key"
            (click)="pick(a.value)"
          >
            {{ 'deviations.nis2Triage.answers.' + a.key | transloco }}
          </button>
        }
      </div>

      @if (c.significant === false) {
        <p class="mt-3 text-ui text-fg" data-testid="nis2-not-significant">
          {{ 'deviations.nis2Triage.notSignificant' | transloco }}
        </p>
      } @else {
        @if (c.significant === null) {
          <p class="mt-3 text-ui text-warn-ink" data-testid="nis2-unassessed">
            {{ 'deviations.nis2Triage.unassessed' | transloco }}
          </p>
        }
        @if (c.stages.length) {
          <ul class="mt-3 flex flex-col gap-2" data-testid="nis2-clock">
            @for (s of c.stages; track s.key) {
              <li
                class="flex flex-wrap items-center justify-between gap-2 rounded-tile border px-3 py-2"
                [class]="s.status === 'overdue' ? 'border-fail/40 bg-fail-soft' : 'border-border'"
                [attr.data-stage]="s.key"
              >
                <div class="min-w-0">
                  <p class="text-ui font-semibold text-fg">
                    {{ 'deviations.nis2Triage.stages.' + s.key | transloco }}
                  </p>
                  @if (s.due_at) {
                    <p
                      class="text-meta"
                      [class]="
                        s.status === 'overdue' ? 'font-semibold text-fail-ink' : 'text-fg-muted'
                      "
                    >
                      {{
                        'deviations.reporting.deadline'
                          | transloco: { date: (s.due_at | localDate) }
                      }}
                    </p>
                  }
                </div>
                <app-status-badge
                  meaning="lifecycle"
                  [value]="tone(s.status)"
                  [labelKey]="'deviations.reporting.status.' + s.status"
                />
              </li>
            }
          </ul>
        }
      }
    </section>
  `,
})
export class DeviationNis2Triage {
  readonly clock = input.required<Nis2Clock>();
  readonly canEdit = input(false);
  readonly busy = input(false);
  readonly answerChange = output<Nis2Answer>();

  protected readonly answers = ANSWERS;
  protected readonly answer = computed(() => this.clock().significant ?? null);
  protected readonly tone = obligationToneValue;

  protected pick(value: Nis2Answer): void {
    if (value === this.answer()) return;
    this.answerChange.emit(value);
  }
}
