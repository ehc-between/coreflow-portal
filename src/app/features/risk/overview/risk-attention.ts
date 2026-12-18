import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { LocalDayPipe } from '../../../shared/locale/locale-pipes';
import { Badge, BadgeTone } from '../../../shared/ui/badge/badge';
import { Icon } from '../../../shared/ui/icon/icon';
import { currentRating } from '../data/risk-display';
import { Rating, Risk, TreatmentPlanItem } from '../data/risk.models';
import { RatingBadge } from '../shared/rating-badge';

/**
 * What needs attention in the risk area, most serious first:
 *  - `untreated`: open risks above the appetite with no open treatment;
 *  - `treatmentOverdue`: treatment actions past their due date;
 *  - `reviewOverdue`: risks whose next assessment date has passed;
 *  - `unrated`: open risks without a likelihood x consequence rating (incomplete assessment);
 *  - `effectiveness`: completed treatments nobody has checked yet;
 *  - `treatmentDue`: treatment actions due within {@link UPCOMING_DAYS} days.
 */
export const ATTENTION_KINDS = [
  'untreated',
  'treatmentOverdue',
  'reviewOverdue',
  'unrated',
  'effectiveness',
  'treatmentDue',
] as const;
export type AttentionKind = (typeof ATTENTION_KINDS)[number];

/** Treatments due within this many days count as "upcoming". */
export const UPCOMING_DAYS = 14;

/** One task row: what it is, why it matters, who owns it, when, and one action. */
export interface AttentionItem {
  readonly key: string;
  readonly kind: AttentionKind;
  readonly riskId: string;
  /** The risk code (RSK-0001). */
  readonly code: string;
  /** The risk title, or the treatment title for treatment rows. */
  readonly title: string;
  /** For treatment rows: the risk the treatment belongs to. */
  readonly riskTitle: string | null;
  readonly owner: string | null;
  readonly date: string | null;
  /** `next` = next assessment date, `due` = treatment due date. */
  readonly dateKind: 'next' | 'due';
  readonly overdue: boolean;
  readonly rating: Rating | null;
  readonly reasonKey: string;
  readonly reasonParams: Readonly<Record<string, unknown>>;
  readonly actionKey: string;
  readonly link: readonly unknown[];
  readonly queryParams: Readonly<Record<string, string>> | null;
}

export interface AttentionSources {
  readonly aboveAppetite: readonly Risk[];
  readonly reviewsDue: readonly Risk[];
  readonly unrated: readonly Risk[];
  /** Open treatments (planned + in progress), any due date. */
  readonly openTreatments: readonly TreatmentPlanItem[];
  readonly effectivenessChecks: readonly TreatmentPlanItem[];
}

const RANK: Record<AttentionKind, number> = Object.fromEntries(
  ATTENTION_KINDS.map((k, i) => [k, i]),
) as Record<AttentionKind, number>;

/** `YYYY-MM-DD` of a date (local calendar day). */
function day(value: Date): string {
  const y = value.getFullYear();
  const m = String(value.getMonth() + 1).padStart(2, '0');
  const d = String(value.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function riskItem(
  risk: Risk,
  kind: 'untreated' | 'reviewOverdue' | 'unrated',
  canWrite: boolean,
): AttentionItem {
  const editable = canWrite && risk.can_edit;
  const rating = currentRating(risk);
  const base = {
    key: `${kind}:${risk.id}`,
    kind,
    riskId: risk.id,
    code: risk.code,
    title: risk.title,
    riskTitle: null,
    owner: risk.owner?.name ?? null,
    date: risk.next_review_at,
    dateKind: 'next' as const,
    overdue: risk.review_overdue,
    rating,
  };
  const open = {
    actionKey: 'risk.attention.actions.open',
    link: ['/risk/risks', risk.id],
    queryParams: null,
  };
  if (kind === 'untreated') {
    const accept = risk.treatment_strategy === 'accept';
    // "Above the appetite" needs an appetite, so the limit is always known here.
    return {
      ...base,
      reasonKey: accept
        ? 'risk.attention.reasons.untreatedAccept'
        : 'risk.attention.reasons.untreated',
      reasonParams: {
        score: rating?.score ?? risk.current_score ?? '',
        max: risk.appetite_max_score ?? '',
      },
      ...(editable && !accept
        ? {
            actionKey: 'risk.attention.actions.planTreatment',
            link: ['/risk/risks', risk.id],
            queryParams: { action: 'treatment' },
          }
        : open),
    };
  }
  if (kind === 'reviewOverdue') {
    return {
      ...base,
      reasonKey: 'risk.attention.reasons.reviewOverdue',
      reasonParams: {},
      ...(editable
        ? {
            actionKey: 'risk.attention.actions.reassess',
            link: ['/risk/risks', risk.id],
            queryParams: { action: 'review' },
          }
        : open),
    };
  }
  return {
    ...base,
    reasonKey: 'risk.attention.reasons.unrated',
    reasonParams: {},
    ...(editable
      ? {
          actionKey: 'risk.attention.actions.completeAssessment',
          link: ['/risk/risks', risk.id, 'edit'],
          queryParams: { step: 'assess' },
        }
      : open),
  };
}

function treatmentItem(
  t: TreatmentPlanItem,
  kind: 'treatmentOverdue' | 'treatmentDue' | 'effectiveness',
): AttentionItem {
  return {
    key: `${kind}:${t.id}`,
    kind,
    riskId: t.risk.id,
    code: t.risk.code,
    title: t.title,
    riskTitle: t.risk.title,
    owner: t.owner?.name ?? null,
    date: kind === 'effectiveness' ? t.completed_at : t.due_at,
    dateKind: 'due',
    overdue: kind === 'treatmentOverdue',
    rating: null,
    reasonKey: `risk.attention.reasons.${kind}`,
    reasonParams: { code: t.risk.code },
    actionKey:
      kind === 'effectiveness'
        ? 'risk.attention.actions.checkEffect'
        : 'risk.attention.actions.followUp',
    link: ['/risk/risks', t.risk.id],
    queryParams: { treatment: t.id },
  };
}

/**
 * The attention list from the five targeted queries: one row per risk for the risk-level
 * kinds (the most serious kind wins), one row per treatment, sorted by seriousness and then
 * by date (earliest first, undated last).
 */
export function buildAttention(
  sources: AttentionSources,
  canWrite: boolean,
  today: Date = new Date(),
): AttentionItem[] {
  const horizon = new Date(today);
  horizon.setDate(horizon.getDate() + UPCOMING_DAYS);
  const limit = day(horizon);

  const byRisk = new Map<string, AttentionItem>();
  const keep = (item: AttentionItem): void => {
    const existing = byRisk.get(item.riskId);
    if (!existing || RANK[item.kind] < RANK[existing.kind]) {
      byRisk.set(item.riskId, item);
    }
  };
  for (const r of sources.aboveAppetite) {
    if (r.treatments.open === 0 && r.status !== 'accepted') {
      keep(riskItem(r, 'untreated', canWrite));
    }
  }
  for (const r of sources.reviewsDue) {
    keep(riskItem(r, 'reviewOverdue', canWrite));
  }
  for (const r of sources.unrated) {
    keep(riskItem(r, 'unrated', canWrite));
  }

  const treatments = new Map<string, AttentionItem>();
  for (const t of sources.openTreatments) {
    if (t.overdue) {
      treatments.set(t.id, treatmentItem(t, 'treatmentOverdue'));
    } else if (t.due_at && t.due_at.slice(0, 10) <= limit) {
      treatments.set(t.id, treatmentItem(t, 'treatmentDue'));
    }
  }
  for (const t of sources.effectivenessChecks) {
    if (!treatments.has(t.id)) {
      treatments.set(t.id, treatmentItem(t, 'effectiveness'));
    }
  }

  // Within a kind: the highest rating first (risk rows), then the earliest date.
  return [...byRisk.values(), ...treatments.values()].sort(
    (a, b) =>
      RANK[a.kind] - RANK[b.kind] ||
      (b.rating?.score ?? -1) - (a.rating?.score ?? -1) ||
      (a.date ?? '9999').localeCompare(b.date ?? '9999') ||
      a.code.localeCompare(b.code),
  );
}

const TONES: Record<AttentionKind, BadgeTone> = {
  untreated: 'fail',
  treatmentOverdue: 'warn',
  reviewOverdue: 'warn',
  unrated: 'info',
  effectiveness: 'info',
  treatmentDue: 'neutral',
};

/** Rows shown before "Vis alle". */
export const ATTENTION_PREVIEW = 6;

/**
 * The "Trenger oppfølging" list on the risk overview: each row says what it is (code and
 * title), why it matters (status badge + one sentence), who owns it, when (next assessment
 * or due date, amber when overdue) and has one action link. Stacks at 375 px.
 */
@Component({
  selector: 'app-risk-attention',
  imports: [RouterLink, TranslocoPipe, LocalDayPipe, Badge, Icon, RatingBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <ul class="divide-y divide-border" data-testid="risk-attention-list">
      @for (item of visible(); track item.key) {
        <li
          class="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:gap-4"
          [attr.data-testid]="'attention-' + item.kind"
        >
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <app-badge [tone]="tones[item.kind]">{{
                'risk.attention.kinds.' + item.kind | transloco
              }}</app-badge>
              <span class="font-mono text-meta text-fg-subtle">{{ item.code }}</span>
              @if (item.rating) {
                <app-rating-badge
                  [score]="item.rating.score"
                  [level]="item.rating.level"
                  [label]="item.rating.label"
                  [color]="item.rating.color"
                />
              }
            </div>
            <a
              [routerLink]="['/risk/risks', item.riskId]"
              class="mt-1 block text-body font-semibold break-words text-fg hover:underline focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
              >{{ item.title }}</a
            >
            @if (item.riskTitle) {
              <p class="text-meta text-fg-muted">
                {{ 'risk.attention.forRisk' | transloco: { title: item.riskTitle } }}
              </p>
            }
            <p class="mt-1 text-ui text-fg-muted">
              {{ item.reasonKey | transloco: item.reasonParams }}
            </p>
            <p class="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-meta text-fg-muted">
              <span>
                <span class="font-semibold"
                  >{{
                    (item.riskTitle ? 'risk.fields.owner' : 'risk.fields.riskOwner') | transloco
                  }}:</span
                >
                {{ item.owner ?? ('risk.common.notSet' | transloco) }}
              </span>
              <span [class.text-warn-ink]="item.overdue" [class.font-semibold]="item.overdue">
                <span class="font-semibold"
                  >{{
                    (item.kind === 'effectiveness'
                      ? 'risk.attention.dates.completed'
                      : 'risk.attention.dates.' + item.dateKind
                    ) | transloco
                  }}:</span
                >
                {{ item.date ? (item.date | localDay) : ('risk.common.notSet' | transloco) }}
                @if (item.overdue) {
                  · {{ 'risk.attention.overdue' | transloco }}
                }
              </span>
            </p>
          </div>
          <a
            [routerLink]="item.link"
            [queryParams]="item.queryParams"
            class="inline-flex h-9 flex-none items-center justify-center gap-2 self-start rounded-tile border border-border bg-surface px-4 text-ui font-semibold whitespace-nowrap text-fg hover:border-border-strong hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none sm:self-center"
            [attr.data-testid]="'attention-action-' + item.kind"
          >
            {{ item.actionKey | transloco }}
            <app-icon name="arrow" [size]="14" />
          </a>
        </li>
      }
    </ul>
    @if (items().length > preview) {
      <button
        type="button"
        class="mt-2 rounded-tile px-2 py-1 text-ui font-semibold text-accent hover:underline focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
        [attr.aria-expanded]="expanded()"
        data-testid="attention-toggle"
        (click)="expanded.set(!expanded())"
      >
        {{
          expanded()
            ? ('risk.attention.showFewer' | transloco)
            : ('risk.attention.showAll' | transloco: { count: items().length })
        }}
      </button>
    }
  `,
})
export class RiskAttention {
  readonly items = input.required<readonly AttentionItem[]>();

  protected readonly preview = ATTENTION_PREVIEW;
  protected readonly tones = TONES;
  protected readonly expanded = signal(false);
  protected readonly visible = computed(() =>
    this.expanded() ? this.items() : this.items().slice(0, ATTENTION_PREVIEW),
  );
}
