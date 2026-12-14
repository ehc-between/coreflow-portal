import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { LanguageService } from '../../../core/i18n/language.service';
import { NotificationService } from '../../../core/notifications/notification.service';
import { SelectedOrgService } from '../../../core/org/selected-org.service';
import { EntityChip } from '../../../shared/kit/entity-chip';
import { Badge } from '../../../shared/ui/badge/badge';
import { Button } from '../../../shared/ui/button/button';
import { DateInput } from '../../../shared/ui/date-input/date-input';
import { FormField } from '../../../shared/ui/form-field/form-field';
import { Icon } from '../../../shared/ui/icon/icon';
import { SlideOver } from '../../../shared/ui/slide-over/slide-over';
import { StatusBadge } from '../../../shared/ui/status-badge/status-badge';
import { LinkedRef } from '../../hse/data/hse.models';
import { HseDirectorySelect } from '../../hse/shared/hse-shared';
import { HseRecordPicker } from '../../hse/shared/record-picker';
import { WorkEnvironmentApi, workEnvErrorKey } from './data/work-environment-api';
import {
  assessmentTone,
  factorLabel,
  groupByCategory,
  isFinding,
  riskPreview,
} from './data/work-environment-format';
import {
  ASSESSMENTS,
  Assessment,
  CatalogueFactor,
  FACTOR_CATEGORIES,
  FactorCategory,
  FactorUpdate,
  WorkEnvFactor,
  WorkEnvSurvey,
} from './data/work-environment.models';

const SCALE = [1, 2, 3, 4, 5] as const;

/** The inline assessment form of one factor (what the user edits). */
interface FactorDraft {
  assessment: Assessment;
  finding: string;
  likelihood: number | null;
  consequence: number | null;
  risk: LinkedRef | null;
  chemicals: LinkedRef[];
}

function draftOf(f: WorkEnvFactor): FactorDraft {
  return {
    assessment: f.assessment,
    finding: f.finding ?? '',
    likelihood: f.likelihood,
    consequence: f.consequence,
    risk: f.risk,
    chemicals: [...f.chemicals],
  };
}

/** The PATCH body of an edited factor. */
export function factorBody(d: FactorDraft): FactorUpdate {
  return {
    assessment: d.assessment,
    finding: d.finding.trim() || null,
    likelihood: d.likelihood,
    consequence: d.consequence,
    risk_id: d.risk?.id ?? null,
    chemical_ids: d.chemicals.map((c) => c.id),
  };
}

/** Left-border colour of a row by its assessment (scannable matrix). */
const BORDER: Record<Assessment, string> = {
  ok: 'border-l-pass',
  improve: 'border-l-warn',
  must_fix: 'border-l-fail',
  not_assessed: 'border-l-border',
  not_relevant: 'border-l-border',
};

/** The picked segment of the assessment control (static classes for Tailwind). */
const SEGMENT_ON: Record<Assessment, string> = {
  ok: 'border-pass bg-pass-soft text-pass-ink',
  improve: 'border-warn bg-warn-soft text-warn-ink',
  must_fix: 'border-fail bg-fail-soft text-fail',
  not_assessed: 'border-fg-muted bg-surface-2 text-fg',
  not_relevant: 'border-fg-muted bg-surface-2 text-fg-muted',
};

/**
 * The factor matrix of a work environment survey: the factors grouped by category,
 * one compact row each, coloured by the assessment (OK green, bør forbedres amber, må
 * utbedres red, not assessed / not relevant grey). "Bare avvik" narrows it to the
 * findings. With write access every row opens an inline assessment (assessment,
 * finding, likelihood × consequence, linked risk / chemicals) and "+ Tiltak" creates
 * a follow-up task; factors can be added from the catalogue or as the org's own.
 */
@Component({
  selector: 'app-we-factor-matrix',
  imports: [
    TranslocoPipe,
    Badge,
    Button,
    DateInput,
    EntityChip,
    FormField,
    HseDirectorySelect,
    HseRecordPicker,
    Icon,
    SlideOver,
    StatusBadge,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <section class="rounded-card border border-border bg-surface p-5" data-testid="we-matrix">
      <div class="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 class="font-display text-card font-bold text-fg">
            {{ 'workEnvironment.detail.matrixTitle' | transloco }}
          </h2>
          <p class="mt-0.5 text-ui text-fg-muted">
            {{ 'workEnvironment.detail.matrixHint' | transloco }}
          </p>
        </div>
        <label
          class="inline-flex h-9 cursor-pointer items-center gap-2 rounded-tile border border-border px-3 text-ui font-semibold text-fg"
        >
          <input
            type="checkbox"
            class="h-4 w-4 accent-[var(--accent)]"
            [checked]="onlyFindings()"
            (change)="onlyFindings.set($any($event.target).checked)"
            data-testid="we-only-findings"
          />
          {{ 'workEnvironment.detail.onlyFindings' | transloco }}
        </label>
      </div>

      @if (groups().length === 0) {
        <p class="py-4 text-center text-ui text-fg-muted" data-testid="we-matrix-empty">
          {{
            (onlyFindings()
              ? 'workEnvironment.detail.noFindings'
              : 'workEnvironment.detail.noFactors'
            ) | transloco
          }}
        </p>
      }

      <div class="flex flex-col gap-4">
        @for (g of groups(); track g.category) {
          <div [attr.data-testid]="'we-group-' + g.category">
            <h3
              class="mb-1.5 flex items-center gap-2 text-meta font-semibold tracking-wide text-fg-muted uppercase"
            >
              {{ 'workEnvironment.categories.' + g.category | transloco }}
              <span class="font-normal normal-case">· {{ g.items.length }}</span>
            </h3>
            <ul class="flex flex-col gap-1">
              @for (f of g.items; track f.id) {
                <li
                  class="rounded-tile border border-l-4 border-border bg-bg"
                  [class]="border[f.assessment]"
                  [attr.data-testid]="'we-factor-' + (f.key || f.id)"
                  [attr.data-assessment]="f.assessment"
                >
                  <div class="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                    <span
                      class="min-w-[12rem] flex-1 text-ui font-semibold text-fg"
                      [class.text-fg-muted]="f.assessment === 'not_relevant'"
                      >{{ label(f) }}</span
                    >
                    <app-badge [tone]="tone(f.assessment)" data-testid="we-factor-assessment">
                      {{ 'workEnvironment.assessment.' + f.assessment | transloco }}
                    </app-badge>
                    @if (f.risk_level; as level) {
                      <app-status-badge
                        meaning="severity"
                        [value]="level"
                        [labelKey]="'workEnvironment.riskLevel.' + level"
                      />
                    }
                    @if (f.actions.open) {
                      <span class="text-meta text-fg-muted">{{
                        'workEnvironment.detail.actionsCount' | transloco: { open: f.actions.open }
                      }}</span>
                    } @else if (f.actions.done) {
                      <span class="text-meta text-pass-ink">{{
                        'workEnvironment.detail.actionsDone' | transloco: { done: f.actions.done }
                      }}</span>
                    } @else if (finding(f)) {
                      <span
                        class="text-meta font-semibold text-warn-ink"
                        data-testid="we-no-action"
                        >{{ 'workEnvironment.detail.noAction' | transloco }}</span
                      >
                    }
                    @if (canWrite()) {
                      <span class="ml-auto flex items-center gap-1">
                        @if (finding(f)) {
                          <app-button
                            variant="secondary"
                            size="sm"
                            (click)="openAction(f)"
                            [attr.data-testid]="'we-add-action-' + (f.key || f.id)"
                          >
                            <app-icon name="plus" [size]="13" />
                            {{ 'workEnvironment.detail.addAction' | transloco }}
                          </app-button>
                        }
                        <app-button
                          variant="ghost"
                          size="sm"
                          (click)="toggle(f)"
                          [attr.aria-expanded]="editing() === f.id"
                          [attr.data-testid]="'we-edit-' + (f.key || f.id)"
                        >
                          {{
                            (editing() === f.id
                              ? 'workEnvironment.detail.close'
                              : 'workEnvironment.detail.edit'
                            ) | transloco
                          }}
                        </app-button>
                      </span>
                    }
                  </div>
                  @if (f.finding && editing() !== f.id) {
                    <p class="px-3 pb-2 text-ui whitespace-pre-line text-fg-muted">
                      {{ f.finding }}
                    </p>
                  }
                  @if (editing() === f.id) {
                    @let d = draft();
                    <div
                      class="flex flex-col gap-4 border-t border-border px-3 py-3"
                      data-testid="we-factor-editor"
                    >
                      <div
                        class="flex flex-wrap gap-1.5"
                        role="radiogroup"
                        [attr.aria-label]="'workEnvironment.fields.assessment' | transloco"
                      >
                        @for (a of assessments; track a) {
                          <button
                            type="button"
                            role="radio"
                            class="h-9 rounded-tile border px-3 text-ui font-semibold"
                            [class]="segment(a, d.assessment === a)"
                            [attr.aria-checked]="d.assessment === a"
                            (click)="set('assessment', a)"
                            [attr.data-testid]="'we-assess-' + a"
                          >
                            {{ 'workEnvironment.assessment.' + a | transloco }}
                          </button>
                        }
                      </div>
                      <app-form-field
                        [label]="'workEnvironment.fields.finding' | transloco"
                        [inputId]="'we-finding-' + f.id"
                      >
                        <textarea
                          [id]="'we-finding-' + f.id"
                          rows="3"
                          [value]="d.finding"
                          (input)="set('finding', $any($event.target).value)"
                          data-testid="we-finding"
                        ></textarea>
                      </app-form-field>
                      <div class="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-3">
                        <app-form-field
                          [label]="'workEnvironment.fields.likelihood' | transloco"
                          [inputId]="'we-l-' + f.id"
                        >
                          <select
                            [id]="'we-l-' + f.id"
                            (change)="setScale('likelihood', $any($event.target).value)"
                          >
                            <option value="" [selected]="!d.likelihood">–</option>
                            @for (n of scale; track n) {
                              <option [value]="n" [selected]="d.likelihood === n">{{ n }}</option>
                            }
                          </select>
                        </app-form-field>
                        <app-form-field
                          [label]="'workEnvironment.fields.consequence' | transloco"
                          [inputId]="'we-c-' + f.id"
                        >
                          <select
                            [id]="'we-c-' + f.id"
                            (change)="setScale('consequence', $any($event.target).value)"
                          >
                            <option value="" [selected]="!d.consequence">–</option>
                            @for (n of scale; track n) {
                              <option [value]="n" [selected]="d.consequence === n">{{ n }}</option>
                            }
                          </select>
                        </app-form-field>
                        <div class="flex items-end pb-2">
                          @if (preview(); as p) {
                            <app-status-badge
                              meaning="severity"
                              [value]="p.level"
                              [labelKey]="'workEnvironment.riskLevel.' + p.level"
                            />
                            <span class="ml-2 text-meta text-fg-muted">{{
                              'workEnvironment.detail.riskScore'
                                | transloco: { score: p.score, l: d.likelihood, c: d.consequence }
                            }}</span>
                          }
                        </div>
                      </div>
                      <app-form-field
                        [label]="'workEnvironment.fields.risk' | transloco"
                        [inputId]="'we-risk-' + f.id"
                      >
                        <app-hse-record-picker
                          entityType="risk"
                          [inputId]="'we-risk-' + f.id"
                          [value]="d.risk"
                          (valueChange)="set('risk', $event)"
                          testId="we-risk"
                        />
                      </app-form-field>
                      @if (f.category === 'chemical') {
                        <app-form-field
                          [label]="'workEnvironment.fields.chemicals' | transloco"
                          [inputId]="'we-chem-' + f.id"
                        >
                          @if (d.chemicals.length) {
                            <span class="mb-2 flex flex-wrap gap-1.5">
                              @for (c of d.chemicals; track c.id) {
                                <span class="inline-flex items-center gap-1">
                                  <app-entity-chip [ref]="chip('chemical', c)" />
                                  <button
                                    type="button"
                                    class="text-fg-muted hover:text-fail"
                                    [attr.aria-label]="'hse.picker.remove' | transloco"
                                    (click)="removeChemical(c.id)"
                                  >
                                    <app-icon name="x" [size]="12" />
                                  </button>
                                </span>
                              }
                            </span>
                          }
                          <app-hse-record-picker
                            entityType="chemical"
                            [inputId]="'we-chem-' + f.id"
                            [value]="null"
                            (valueChange)="addChemical($event)"
                            testId="we-chemical"
                          />
                        </app-form-field>
                      }
                      <div class="flex flex-wrap items-center justify-between gap-2">
                        <app-button
                          variant="ghost"
                          size="sm"
                          (click)="remove(f)"
                          [disabled]="busy()"
                          data-testid="we-remove-factor"
                        >
                          <app-icon name="trash" [size]="13" />
                          {{ 'workEnvironment.detail.removeFactor' | transloco }}
                        </app-button>
                        <span class="flex gap-2">
                          <app-button variant="secondary" size="sm" (click)="editing.set(null)">{{
                            'workEnvironment.detail.cancel' | transloco
                          }}</app-button>
                          <app-button
                            size="sm"
                            [loading]="busy()"
                            [disabled]="busy()"
                            (click)="save(f)"
                            data-testid="we-save-factor"
                          >
                            {{ 'workEnvironment.detail.save' | transloco }}
                          </app-button>
                        </span>
                      </div>
                    </div>
                  }
                </li>
              }
            </ul>
          </div>
        }
      </div>

      @if (canWrite()) {
        <div
          class="mt-4 flex flex-wrap items-end gap-3 border-t border-border pt-4"
          data-testid="we-add-factor"
        >
          <label class="flex min-w-[14rem] flex-col gap-1 text-ui font-semibold text-fg-muted">
            {{ 'workEnvironment.detail.addBuiltin' | transloco }}
            <select
              class="h-10 rounded-tile border border-border bg-bg px-3 text-ui font-normal text-fg"
              (change)="pickBuiltin($any($event.target))"
              data-testid="we-add-builtin"
            >
              <option value="">{{ 'workEnvironment.detail.pickFactor' | transloco }}</option>
              @for (g of available(); track g.category) {
                <optgroup [label]="'workEnvironment.categories.' + g.category | transloco">
                  @for (c of g.items; track $index) {
                    <option [value]="$index + ':' + g.category">{{ label(c) }}</option>
                  }
                </optgroup>
              }
            </select>
          </label>
          <span class="text-meta text-fg-subtle">·</span>
          <label
            class="flex min-w-[14rem] flex-1 flex-col gap-1 text-ui font-semibold text-fg-muted"
          >
            {{ 'workEnvironment.detail.addOwn' | transloco }}
            <input
              type="text"
              maxlength="200"
              class="h-10 rounded-tile border border-border bg-bg px-3 text-ui font-normal text-fg"
              [placeholder]="'workEnvironment.form.ownFactorPlaceholder' | transloco"
              [value]="ownName()"
              (input)="ownName.set($any($event.target).value)"
              data-testid="we-own-name"
            />
          </label>
          <label class="flex flex-col gap-1 text-ui font-semibold text-fg-muted">
            {{ 'workEnvironment.fields.category' | transloco }}
            <select
              class="h-10 rounded-tile border border-border bg-bg px-3 text-ui font-normal text-fg"
              (change)="ownCategory.set($any($event.target).value)"
              data-testid="we-own-category"
            >
              @for (c of categories; track c) {
                <option [value]="c" [selected]="c === ownCategory()">
                  {{ 'workEnvironment.categories.' + c | transloco }}
                </option>
              }
            </select>
          </label>
          <app-button
            variant="secondary"
            [disabled]="!ownName().trim() || busy()"
            (click)="addOwn()"
            data-testid="we-own-add"
          >
            <app-icon name="plus" [size]="14" />
            {{ 'workEnvironment.detail.add' | transloco }}
          </app-button>
        </div>
      }
    </section>

    <app-slide-over
      [open]="!!actionFor()"
      [title]="'workEnvironment.action.title' | transloco"
      [subtitle]="actionFor() ? label(actionFor()!) : ''"
      [closeLabel]="'workEnvironment.detail.close' | transloco"
      (closed)="actionFor.set(null)"
    >
      <form
        class="flex flex-col gap-4"
        (submit)="$event.preventDefault(); createAction()"
        novalidate
        data-testid="we-action-form"
      >
        <p class="text-ui text-fg-muted">{{ 'workEnvironment.action.subtitle' | transloco }}</p>
        <app-form-field
          [label]="'workEnvironment.action.what' | transloco"
          inputId="we-action-title"
          [required]="true"
          [error]="
            actionTried() && !actionTitle().trim()
              ? ('workEnvironment.form.required' | transloco)
              : ''
          "
        >
          <input
            id="we-action-title"
            type="text"
            required
            maxlength="255"
            [value]="actionTitle()"
            (input)="actionTitle.set($any($event.target).value)"
            data-testid="we-action-title"
          />
        </app-form-field>
        <app-form-field
          [label]="'workEnvironment.action.assignee' | transloco"
          inputId="we-action-assignee"
        >
          <app-hse-directory-select
            kind="user"
            inputId="we-action-assignee"
            [value]="actionAssignee()"
            (valueChange)="actionAssignee.set($event)"
          />
        </app-form-field>
        <app-form-field [label]="'workEnvironment.action.due' | transloco" inputId="we-action-due">
          <app-date-input
            inputId="we-action-due"
            [value]="actionDue()"
            (valueChange)="actionDue.set($event ?? '')"
          />
        </app-form-field>
        <div class="flex justify-end gap-2">
          <app-button variant="secondary" (click)="actionFor.set(null)">{{
            'workEnvironment.detail.cancel' | transloco
          }}</app-button>
          <app-button
            type="submit"
            [loading]="busy()"
            [disabled]="busy()"
            data-testid="we-action-create"
            >{{ 'workEnvironment.action.create' | transloco }}</app-button
          >
        </div>
      </form>
    </app-slide-over>
  `,
})
export class WeFactorMatrix {
  private readonly api = inject(WorkEnvironmentApi);
  private readonly selectedOrg = inject(SelectedOrgService);
  private readonly notifications = inject(NotificationService);
  private readonly language = inject(LanguageService);

  readonly survey = input.required<WorkEnvSurvey>();
  readonly catalogue = input<readonly CatalogueFactor[]>([]);
  readonly canWrite = input(false);
  /** Something changed (a factor or an action): the page reloads the round. */
  readonly changed = output<void>();

  protected readonly assessments = ASSESSMENTS;
  protected readonly categories = FACTOR_CATEGORIES;
  protected readonly scale = SCALE;
  protected readonly border = BORDER;
  protected readonly tone = assessmentTone;
  protected readonly finding = isFinding;

  protected readonly onlyFindings = signal(false);
  protected readonly editing = signal<string | null>(null);
  protected readonly draft = signal<FactorDraft>({
    assessment: 'not_assessed',
    finding: '',
    likelihood: null,
    consequence: null,
    risk: null,
    chemicals: [],
  });
  protected readonly busy = signal(false);
  protected readonly ownName = signal('');
  protected readonly ownCategory = signal<FactorCategory>('psychosocial');

  protected readonly actionFor = signal<WorkEnvFactor | null>(null);
  protected readonly actionTitle = signal('');
  protected readonly actionAssignee = signal('');
  protected readonly actionDue = signal('');
  protected readonly actionTried = signal(false);

  protected readonly groups = computed(() => {
    const all = this.survey().factors ?? [];
    return groupByCategory(this.onlyFindings() ? all.filter(isFinding) : all);
  });
  /** Built-in catalogue factors not yet in the round, by category. */
  protected readonly available = computed(() => {
    const have = new Set((this.survey().factors ?? []).map((f) => f.key).filter(Boolean));
    return groupByCategory(this.catalogue().filter((c) => c.builtin && c.key && !have.has(c.key)));
  });
  protected readonly preview = computed(() =>
    riskPreview(this.draft().likelihood, this.draft().consequence),
  );

  protected label(f: WorkEnvFactor | CatalogueFactor): string {
    return factorLabel(f, (k) => this.language.translate(k));
  }

  protected segment(a: Assessment, on: boolean): string {
    if (!on) {
      return 'border-border bg-bg text-fg-muted hover:bg-surface-2';
    }
    return SEGMENT_ON[a];
  }

  protected chip(type: string, ref: LinkedRef) {
    return {
      entity_type: type,
      entity_id: ref.id,
      title: ref.title ?? ref.code ?? '',
      code: ref.code,
      url: ref.url,
    };
  }

  protected toggle(f: WorkEnvFactor): void {
    if (this.editing() === f.id) {
      this.editing.set(null);
      return;
    }
    this.draft.set(draftOf(f));
    this.editing.set(f.id);
  }

  protected set<K extends keyof FactorDraft>(key: K, value: FactorDraft[K]): void {
    this.draft.update((d) => ({ ...d, [key]: value }));
  }

  protected setScale(key: 'likelihood' | 'consequence', raw: string): void {
    const n = Number(raw);
    this.set(key, Number.isInteger(n) && n >= 1 && n <= 5 ? n : null);
  }

  protected addChemical(ref: LinkedRef | null): void {
    if (ref && !this.draft().chemicals.some((c) => c.id === ref.id)) {
      this.set('chemicals', [...this.draft().chemicals, ref]);
    }
  }

  protected removeChemical(id: string): void {
    this.set(
      'chemicals',
      this.draft().chemicals.filter((c) => c.id !== id),
    );
  }

  private orgAndId(): [string, string] | null {
    const orgId = this.selectedOrg.currentOrgId();
    return orgId ? [orgId, this.survey().id] : null;
  }

  protected save(f: WorkEnvFactor): void {
    const ids = this.orgAndId();
    if (!ids || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.api.updateFactor(ids[0], ids[1], f.id, factorBody(this.draft())).subscribe({
      next: () => {
        this.busy.set(false);
        this.editing.set(null);
        this.changed.emit();
      },
      error: (e: unknown) => this.fail(e),
    });
  }

  protected remove(f: WorkEnvFactor): void {
    const ids = this.orgAndId();
    if (!ids || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.api.deleteFactor(ids[0], ids[1], f.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.editing.set(null);
        this.changed.emit();
      },
      error: (e: unknown) => this.fail(e),
    });
  }

  protected pickBuiltin(select: HTMLSelectElement): void {
    const value = select.value;
    select.value = '';
    if (!value) {
      return;
    }
    const [index, category] = value.split(':');
    const group = this.available().find((g) => g.category === category);
    const factor = group?.items[Number(index)];
    if (factor?.key) {
      this.add({ key: factor.key });
    }
  }

  protected addOwn(): void {
    const name = this.ownName().trim();
    if (name) {
      this.add({ name, category: this.ownCategory() }, () => this.ownName.set(''));
    }
  }

  private add(body: { key?: string; name?: string; category?: FactorCategory }, done?: () => void) {
    const ids = this.orgAndId();
    if (!ids || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.api.addFactor(ids[0], ids[1], body).subscribe({
      next: () => {
        this.busy.set(false);
        done?.();
        if (body.name) {
          this.api.invalidateCatalogue(ids[0]);
        }
        this.changed.emit();
      },
      error: (e: unknown) => this.fail(e),
    });
  }

  protected openAction(f: WorkEnvFactor): void {
    this.actionTitle.set(f.finding?.split('\n')[0]?.slice(0, 200) || this.label(f));
    this.actionAssignee.set(this.survey().responsible?.id ?? '');
    this.actionDue.set('');
    this.actionTried.set(false);
    this.actionFor.set(f);
  }

  protected createAction(): void {
    this.actionTried.set(true);
    const ids = this.orgAndId();
    const f = this.actionFor();
    const title = this.actionTitle().trim();
    if (!ids || !f || !title || this.busy()) {
      return;
    }
    this.busy.set(true);
    const assignee = this.actionAssignee();
    const due = this.actionDue();
    this.api
      .createAction(ids[0], ids[1], f.id, {
        title,
        assignee: assignee ? { type: 'user', value: assignee } : null,
        due_at: due ? `${due}T09:00:00` : null,
        priority: f.assessment === 'must_fix' ? 'high' : 'normal',
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.actionFor.set(null);
          this.notifications.success('workEnvironment.action.created');
          this.changed.emit();
        },
        error: (e: unknown) => this.fail(e),
      });
  }

  private fail(error: unknown): void {
    this.busy.set(false);
    this.notifications.error(workEnvErrorKey(error));
  }
}
