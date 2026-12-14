import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { providePageContext } from '../../../core/ai/page-context';
import { HasUnsavedChanges } from '../../../core/forms/unsaved-changes.guard';
import { LanguageService } from '../../../core/i18n/language.service';
import { NotificationService } from '../../../core/notifications/notification.service';
import { SelectedOrgService } from '../../../core/org/selected-org.service';
import { AssigneeOptionsService } from '../../../shared/tasks/assignee-options';
import { Button } from '../../../shared/ui/button/button';
import { DateInput } from '../../../shared/ui/date-input/date-input';
import { ErrorState } from '../../../shared/ui/error-state/error-state';
import { FormActions } from '../../../shared/ui/form-actions/form-actions';
import { FormSection } from '../../../shared/ui/form-section/form-section';
import { Icon } from '../../../shared/ui/icon/icon';
import { LoadingState } from '../../../shared/ui/loading-state/loading-state';
import { PageHeader } from '../../../shared/ui/page-header/page-header';
import { LinkedRef } from '../../hse/data/hse.models';
import { HseDirectorySelect, HseField, directoryOptions } from '../../hse/shared/hse-shared';
import { HseRecordPicker } from '../../hse/shared/record-picker';
import { PeopleLookups } from '../data/people-lookups';
import { WorkEnvironmentApi, workEnvErrorKey } from './data/work-environment-api';
import {
  WE_ENTITY,
  WE_MODULE,
  WE_PEOPLE_CRUMB,
  WE_ROOT,
  WE_ROOT_CRUMB,
  factorLabel,
  factorsBody,
  groupByCategory,
  pickKey,
} from './data/work-environment-format';
import {
  CatalogueFactor,
  FACTOR_CATEGORIES,
  FactorCategory,
  METHODS,
  Method,
  SURVEY_SCOPES,
  SURVEY_STATUSES,
  SurveyCreate,
  SurveyScope,
  SurveyStatus,
  WorkEnvCatalogue,
  WorkEnvSurvey,
} from './data/work-environment.models';

/** The form's values (what the inputs hold). */
export interface WeDraft {
  title: string;
  scope: SurveyScope;
  department_id: string;
  location: string;
  position_id: string;
  period_start: string;
  period_end: string;
  status: SurveyStatus;
  responsible_user_id: string;
  participant_user_ids: readonly string[];
  participants: string;
  safety_rep_involved: boolean | null;
  safety_rep_user_id: string;
  methods: readonly Method[];
  feedback_survey: LinkedRef | null;
  interval_months: number;
  next_due_on: string;
  summary: string;
  /** Factor selection keys (create only, see `pickKey`). */
  factors: readonly string[];
}

export const EMPTY_WE_DRAFT: WeDraft = {
  title: '',
  scope: 'org',
  department_id: '',
  location: '',
  position_id: '',
  period_start: '',
  period_end: '',
  status: 'planned',
  responsible_user_id: '',
  participant_user_ids: [],
  participants: '',
  safety_rep_involved: null,
  safety_rep_user_id: '',
  methods: [],
  feedback_survey: null,
  interval_months: 12,
  next_due_on: '',
  summary: '',
  factors: [],
};

export function weDraftOf(s: WorkEnvSurvey): WeDraft {
  return {
    title: s.title,
    scope: s.scope,
    department_id: s.department_id ?? '',
    location: s.location ?? '',
    position_id: s.position_id ?? '',
    period_start: s.period_start ?? '',
    period_end: s.period_end ?? '',
    status: s.status,
    responsible_user_id: s.responsible?.id ?? '',
    participant_user_ids: [...s.participant_user_ids],
    participants: s.participants.join('\n'),
    safety_rep_involved: s.safety_rep_involved,
    safety_rep_user_id: s.safety_rep?.id ?? '',
    methods: [...s.methods],
    feedback_survey: s.feedback_survey,
    interval_months: s.interval_months,
    next_due_on: s.next_due_on ?? '',
    summary: s.summary ?? '',
    factors: [],
  };
}

/** The create / update body of a draft (`factors` and `status` only on create). */
export function weBody(d: WeDraft, create: boolean): SurveyCreate {
  const text = (v: string) => v.trim() || null;
  const body: SurveyCreate = {
    title: d.title.trim(),
    scope: d.scope,
    department_id: d.scope === 'department' ? d.department_id || null : null,
    location: d.scope === 'location' ? text(d.location) : null,
    position_id: d.scope === 'position' ? d.position_id || null : null,
    period_start: d.period_start || null,
    period_end: d.period_end || null,
    responsible_user_id: d.responsible_user_id || null,
    participant_user_ids: d.participant_user_ids,
    participants: d.participants
      .split('\n')
      .map((p) => p.trim())
      .filter(Boolean),
    safety_rep_involved: d.safety_rep_involved,
    safety_rep_user_id: d.safety_rep_involved ? d.safety_rep_user_id || null : null,
    methods: d.methods,
    feedback_survey_id: d.feedback_survey?.id ?? null,
    interval_months: d.interval_months || 12,
    summary: text(d.summary),
    status: d.status,
  };
  if (create) {
    return { ...body, factors: factorsBody(d.factors) };
  }
  return { ...body, next_due_on: d.next_due_on || null };
}

/**
 * `/people/work-environment/new` and `/:id/edit` ("Start kartlegging" / "Rediger
 * kartlegging"), on the form anatomy (docs/ux-guide.md §2.4): Grunnlag (title, what is
 * surveyed, period, status), Deltakere (responsible, participants, the safety
 * representative, method, the optional anonymous questionnaire), Faktorer (create only:
 * the catalogue by category with the proposal for the org's industry preselected, plus
 * own factors) and Oppfølging (interval and summary). Factors of an existing round are
 * managed on its page (the matrix).
 */
@Component({
  selector: 'app-we-form',
  imports: [
    RouterLink,
    TranslocoPipe,
    Button,
    DateInput,
    ErrorState,
    FormActions,
    FormSection,
    HseDirectorySelect,
    HseField,
    HseRecordPicker,
    Icon,
    LoadingState,
    PageHeader,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-[808px] px-4 pt-6 pb-12 sm:px-8 sm:pt-7">
      <app-page-header
        [titleKey]="id() ? 'workEnvironment.form.editTitle' : 'workEnvironment.form.newTitle'"
        [breadcrumbs]="breadcrumbs()"
      >
        @if (code()) {
          <span meta class="font-mono">{{ code() }}</span>
        }
      </app-page-header>

      @if (state() === 'loading') {
        <app-loading-state [rows]="6" />
      } @else if (state() === 'error') {
        <app-error-state
          titleKey="hse.common.notFoundTitle"
          bodyKey="hse.common.notFound"
          (retry)="reload()"
        />
      } @else {
        @let d = draft();
        <form class="flex flex-col gap-5" (submit)="$event.preventDefault(); save()" novalidate>
          <app-form-section
            [title]="'workEnvironment.form.basics' | transloco"
            [description]="'workEnvironment.form.basicsHint' | transloco"
          >
            <app-hse-field
              span="full"
              labelKey="workEnvironment.fields.title"
              inputId="we-title"
              [required]="true"
              [errorKey]="
                submitted() && !d.title.trim() ? 'workEnvironment.errors.title_required' : null
              "
            >
              <input
                id="we-title"
                type="text"
                required
                maxlength="200"
                autocomplete="off"
                [placeholder]="'workEnvironment.form.titlePlaceholder' | transloco"
                [value]="d.title"
                (input)="set('title', $any($event.target).value)"
                [attr.aria-invalid]="submitted() && !d.title.trim()"
                data-testid="we-title"
              />
            </app-hse-field>
            <app-hse-field labelKey="workEnvironment.fields.scope" inputId="we-scope">
              <select
                id="we-scope"
                (change)="set('scope', $any($event.target).value)"
                data-testid="we-scope"
              >
                @for (s of scopes; track s) {
                  <option [value]="s" [selected]="s === d.scope">
                    {{ 'workEnvironment.scope.' + s | transloco }}
                  </option>
                }
              </select>
            </app-hse-field>
            @switch (d.scope) {
              @case ('department') {
                <app-hse-field labelKey="workEnvironment.fields.department" inputId="we-dept">
                  <app-hse-directory-select
                    kind="department"
                    inputId="we-dept"
                    [value]="d.department_id"
                    (valueChange)="set('department_id', $event)"
                  />
                </app-hse-field>
              }
              @case ('location') {
                <app-hse-field labelKey="workEnvironment.fields.location" inputId="we-location">
                  <input
                    id="we-location"
                    type="text"
                    maxlength="200"
                    [value]="d.location"
                    (input)="set('location', $any($event.target).value)"
                  />
                </app-hse-field>
              }
              @case ('position') {
                <app-hse-field labelKey="workEnvironment.fields.position" inputId="we-position">
                  <select id="we-position" (change)="set('position_id', $any($event.target).value)">
                    <option value="" [selected]="!d.position_id">
                      {{ 'hse.common.none' | transloco }}
                    </option>
                    @for (p of positions(); track p.id) {
                      <option [value]="p.id" [selected]="p.id === d.position_id">
                        {{ p.title }}
                      </option>
                    }
                  </select>
                </app-hse-field>
              }
              @default {
                <span aria-hidden="true"></span>
              }
            }
            <app-hse-field labelKey="workEnvironment.fields.period_start" inputId="we-from">
              <app-date-input
                inputId="we-from"
                [value]="d.period_start"
                (valueChange)="set('period_start', $event ?? '')"
              />
            </app-hse-field>
            <app-hse-field labelKey="workEnvironment.fields.period_end" inputId="we-until">
              <app-date-input
                inputId="we-until"
                [value]="d.period_end"
                (valueChange)="set('period_end', $event ?? '')"
              />
            </app-hse-field>
            @if (id()) {
              <app-hse-field labelKey="workEnvironment.fields.status" inputId="we-status">
                <select id="we-status" (change)="set('status', $any($event.target).value)">
                  @for (s of statuses; track s) {
                    <option [value]="s" [selected]="s === d.status">
                      {{ 'workEnvironment.status.' + s | transloco }}
                    </option>
                  }
                </select>
              </app-hse-field>
            }
          </app-form-section>

          <app-form-section
            [title]="'workEnvironment.form.people' | transloco"
            [description]="'workEnvironment.form.peopleHint' | transloco"
          >
            <app-hse-field labelKey="workEnvironment.fields.responsible" inputId="we-responsible">
              <app-hse-directory-select
                kind="user"
                inputId="we-responsible"
                [value]="d.responsible_user_id"
                (valueChange)="set('responsible_user_id', $event)"
              />
            </app-hse-field>
            <app-hse-field labelKey="workEnvironment.fields.participants" inputId="we-participant">
              <app-hse-directory-select
                kind="user"
                inputId="we-participant"
                value=""
                (valueChange)="addParticipant($event)"
              />
            </app-hse-field>
            @if (d.participant_user_ids.length) {
              <ul class="flex flex-wrap gap-1.5 sm:col-span-2" data-testid="we-participants">
                @for (uid of d.participant_user_ids; track uid) {
                  <li
                    class="inline-flex h-8 items-center gap-1 rounded-full border border-border bg-surface-2 pr-1 pl-3 text-ui"
                  >
                    {{ userName(uid) }}
                    <button
                      type="button"
                      class="inline-flex h-6 w-6 items-center justify-center rounded-full text-fg-muted hover:text-fail"
                      [attr.aria-label]="
                        'hse.picker.removeNamed' | transloco: { name: userName(uid) }
                      "
                      (click)="removeParticipant(uid)"
                    >
                      <app-icon name="x" [size]="12" />
                    </button>
                  </li>
                }
              </ul>
            }
            <app-hse-field
              span="full"
              labelKey="workEnvironment.fields.participantsOther"
              inputId="we-others"
              hintKey="workEnvironment.form.participantsHint"
            >
              <textarea
                id="we-others"
                rows="2"
                [value]="d.participants"
                (input)="set('participants', $any($event.target).value)"
              ></textarea>
            </app-hse-field>
            <fieldset class="sm:col-span-2">
              <legend class="flex min-h-6 items-center text-ui font-semibold text-fg-muted">
                {{ 'workEnvironment.fields.safety_rep_involved' | transloco }}
              </legend>
              <div class="mt-1 grid grid-cols-3 gap-2">
                @for (o of repOptions; track o.key) {
                  <label
                    class="flex h-10 cursor-pointer items-center gap-2 rounded-tile border border-border px-3 text-ui text-fg"
                  >
                    <input
                      type="radio"
                      name="we-rep"
                      class="h-4 w-4 accent-[var(--accent)]"
                      [checked]="d.safety_rep_involved === o.value"
                      (change)="set('safety_rep_involved', o.value)"
                      [attr.data-testid]="'we-rep-' + o.key"
                    />
                    {{ 'workEnvironment.form.' + o.key | transloco }}
                  </label>
                }
              </div>
              <p class="mt-1 text-meta text-fg-muted">
                {{ 'workEnvironment.form.safetyRepHint' | transloco }}
              </p>
            </fieldset>
            @if (d.safety_rep_involved) {
              <app-hse-field labelKey="workEnvironment.fields.safety_rep" inputId="we-rep-user">
                <app-hse-directory-select
                  kind="user"
                  inputId="we-rep-user"
                  [value]="d.safety_rep_user_id"
                  (valueChange)="set('safety_rep_user_id', $event)"
                />
              </app-hse-field>
            }
            <fieldset class="sm:col-span-2">
              <legend class="flex min-h-6 items-center text-ui font-semibold text-fg-muted">
                {{ 'workEnvironment.fields.methods' | transloco }}
              </legend>
              <div class="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-3">
                @for (m of methods; track m) {
                  <label
                    class="flex h-10 cursor-pointer items-center gap-2 rounded-tile border border-border px-3 text-ui text-fg"
                  >
                    <input
                      type="checkbox"
                      class="h-4 w-4 accent-[var(--accent)]"
                      [checked]="d.methods.includes(m)"
                      (change)="toggleMethod(m)"
                    />
                    {{ 'workEnvironment.methods.' + m | transloco }}
                  </label>
                }
              </div>
            </fieldset>
            <app-hse-field
              span="full"
              labelKey="workEnvironment.fields.feedback_survey"
              inputId="we-survey"
              hintKey="workEnvironment.form.surveyHint"
            >
              <app-hse-record-picker
                entityType="survey"
                inputId="we-survey"
                placeholderKey="workEnvironment.form.surveyPlaceholder"
                [value]="d.feedback_survey"
                (valueChange)="set('feedback_survey', $event)"
                testId="we-survey"
              />
            </app-hse-field>
          </app-form-section>

          @if (!id()) {
            <app-form-section
              [title]="'workEnvironment.form.factorsTitle' | transloco"
              [description]="'workEnvironment.form.factorsHint' | transloco"
              [columns]="1"
            >
              <div class="flex flex-wrap items-center gap-2" data-testid="we-factor-tools">
                @if (industriesText()) {
                  <span class="text-meta text-fg-muted">{{
                    'workEnvironment.form.factorsProposed'
                      | transloco: { industries: industriesText() }
                  }}</span>
                }
                <span class="text-meta font-semibold text-fg">{{
                  'workEnvironment.form.factorsSelected' | transloco: { count: d.factors.length }
                }}</span>
                <span class="ml-auto flex gap-2">
                  <app-button variant="secondary" size="sm" (click)="selectAll()">{{
                    'workEnvironment.form.selectAll' | transloco
                  }}</app-button>
                  <app-button variant="secondary" size="sm" (click)="selectProposed()">{{
                    'workEnvironment.form.selectProposed' | transloco
                  }}</app-button>
                </span>
              </div>
              @for (g of groups(); track g.category) {
                <fieldset [attr.data-testid]="'we-pick-' + g.category">
                  <legend
                    class="mb-1.5 flex min-h-6 items-center text-ui font-semibold text-fg-muted"
                  >
                    {{ 'workEnvironment.categories.' + g.category | transloco }}
                  </legend>
                  <div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    @for (f of g.items; track pickKeyOf(f)) {
                      <label
                        class="flex min-h-10 cursor-pointer items-center gap-2 rounded-tile border px-3 py-1.5 text-ui text-fg"
                        [class.border-accent]="d.factors.includes(pickKeyOf(f))"
                        [class.bg-accent-soft]="d.factors.includes(pickKeyOf(f))"
                        [class.border-border]="!d.factors.includes(pickKeyOf(f))"
                      >
                        <input
                          type="checkbox"
                          class="h-4 w-4 flex-none accent-[var(--accent)]"
                          [checked]="d.factors.includes(pickKeyOf(f))"
                          (change)="toggleFactor(pickKeyOf(f))"
                          [attr.data-testid]="'we-pick-' + (f.key || f.name)"
                        />
                        <span class="min-w-0">{{ label(f) }}</span>
                      </label>
                    }
                  </div>
                </fieldset>
              }
              <div class="flex flex-wrap items-end gap-2">
                <app-hse-field
                  labelKey="workEnvironment.form.ownFactor"
                  inputId="we-own"
                  class="flex-1"
                >
                  <input
                    id="we-own"
                    type="text"
                    maxlength="200"
                    [placeholder]="'workEnvironment.form.ownFactorPlaceholder' | transloco"
                    [value]="ownName()"
                    (input)="ownName.set($any($event.target).value)"
                    (keydown.enter)="$event.preventDefault(); addOwn()"
                    data-testid="we-own-name"
                  />
                </app-hse-field>
                <app-hse-field labelKey="workEnvironment.fields.category" inputId="we-own-cat">
                  <select id="we-own-cat" (change)="ownCategory.set($any($event.target).value)">
                    @for (c of categories; track c) {
                      <option [value]="c" [selected]="c === ownCategory()">
                        {{ 'workEnvironment.categories.' + c | transloco }}
                      </option>
                    }
                  </select>
                </app-hse-field>
                <app-button
                  variant="secondary"
                  class="mb-0.5"
                  [disabled]="!ownName().trim()"
                  (click)="addOwn()"
                  data-testid="we-own-add"
                >
                  <app-icon name="plus" [size]="14" />
                  {{ 'workEnvironment.form.addOwn' | transloco }}
                </app-button>
              </div>
            </app-form-section>
          }

          <app-form-section
            [title]="'workEnvironment.form.followUp' | transloco"
            [description]="'workEnvironment.form.followUpHint' | transloco"
          >
            <app-hse-field
              labelKey="workEnvironment.fields.interval_months"
              inputId="we-interval"
              hintKey="workEnvironment.form.intervalHint"
            >
              <input
                id="we-interval"
                type="number"
                min="1"
                max="60"
                [value]="d.interval_months"
                (input)="set('interval_months', +$any($event.target).value || 12)"
              />
            </app-hse-field>
            @if (id()) {
              <app-hse-field labelKey="workEnvironment.fields.next_due_on" inputId="we-next">
                <app-date-input
                  inputId="we-next"
                  [value]="d.next_due_on"
                  (valueChange)="set('next_due_on', $event ?? '')"
                />
              </app-hse-field>
            } @else {
              <span aria-hidden="true"></span>
            }
            <app-hse-field
              span="full"
              labelKey="workEnvironment.fields.summary"
              inputId="we-summary"
            >
              <textarea
                id="we-summary"
                rows="4"
                [value]="d.summary"
                (input)="set('summary', $any($event.target).value)"
              ></textarea>
            </app-hse-field>
          </app-form-section>

          <app-form-actions
            [message]="
              submitted() && !d.title.trim() ? ('workEnvironment.form.fixErrors' | transloco) : ''
            "
          >
            <a [routerLink]="backLink()" tabindex="-1">
              <app-button variant="secondary">{{
                'workEnvironment.detail.cancel' | transloco
              }}</app-button>
            </a>
            <app-button
              type="submit"
              [loading]="saving()"
              [disabled]="saving()"
              data-testid="we-save"
            >
              {{
                (id() ? 'workEnvironment.detail.save' : 'workEnvironment.form.create') | transloco
              }}
            </app-button>
          </app-form-actions>
        </form>
      }
    </div>
  `,
})
export class WeForm implements HasUnsavedChanges {
  private readonly api = inject(WorkEnvironmentApi);
  private readonly selectedOrg = inject(SelectedOrgService);
  private readonly router = inject(Router);
  private readonly notifications = inject(NotificationService);
  private readonly language = inject(LanguageService);
  private readonly directory = inject(AssigneeOptionsService);
  private readonly lookups = inject(PeopleLookups);

  readonly id = input<string | undefined>(undefined);

  protected readonly scopes = SURVEY_SCOPES;
  protected readonly statuses = SURVEY_STATUSES;
  protected readonly methods = METHODS;
  protected readonly categories = FACTOR_CATEGORIES;
  protected readonly repOptions = [
    { key: 'yes', value: true },
    { key: 'no', value: false },
    { key: 'unknown', value: null },
  ] as const;
  protected readonly pickKeyOf = pickKey;

  protected readonly state = signal<'loading' | 'ready' | 'error'>(
    inject(ActivatedRoute).snapshot.paramMap.has('id') ? 'loading' : 'ready',
  );
  protected readonly code = signal('');
  protected readonly draft = signal<WeDraft>(EMPTY_WE_DRAFT);
  protected readonly catalogue = signal<WorkEnvCatalogue | null>(null);
  /** Own factors added in this form (not in the catalogue yet). */
  protected readonly extra = signal<readonly CatalogueFactor[]>([]);
  protected readonly ownName = signal('');
  protected readonly ownCategory = signal<FactorCategory>('psychosocial');
  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  private initial = JSON.stringify(EMPTY_WE_DRAFT);
  private saved = false;
  private proposalApplied = false;

  protected readonly positions = computed(() => this.lookups.positions());
  protected readonly groups = computed(() =>
    groupByCategory([...(this.catalogue()?.factors ?? []), ...this.extra()]),
  );
  protected readonly industriesText = computed(() =>
    (this.catalogue()?.industries ?? []).join(', '),
  );
  protected readonly breadcrumbs = computed(() => {
    const id = this.id();
    return id
      ? [
          WE_PEOPLE_CRUMB,
          WE_ROOT_CRUMB,
          { label: this.code() || '…', link: [WE_ROOT, id] },
          { labelKey: 'hse.common.edit' },
        ]
      : [WE_PEOPLE_CRUMB, WE_ROOT_CRUMB, { labelKey: 'workEnvironment.form.newTitle' }];
  });
  protected readonly backLink = computed(() => {
    const id = this.id();
    return id ? [WE_ROOT, id] : [WE_ROOT];
  });

  constructor() {
    this.directory.ensureLoaded();
    this.lookups.ensureLoaded();
    providePageContext(() => ({
      module: WE_MODULE,
      entityType: WE_ENTITY,
      entityId: this.id() ?? null,
      view: this.id() ? 'edit' : 'new',
      title: this.draft().title || this.language.translate('workEnvironment.form.newTitle'),
    }));
    effect(() => {
      const orgId = this.selectedOrg.currentOrgId();
      const id = this.id();
      untracked(() => {
        if (!orgId) {
          return;
        }
        if (id) {
          this.load(orgId, id);
        } else {
          this.loadCatalogue(orgId);
        }
      });
    });
  }

  hasUnsavedChanges(): boolean {
    return !this.saved && this.state() === 'ready' && JSON.stringify(this.draft()) !== this.initial;
  }

  private loadCatalogue(orgId: string): void {
    this.api.catalogue(orgId).subscribe({
      next: (c) => {
        this.catalogue.set(c);
        if (!this.proposalApplied) {
          // The industry proposal is the starting selection; it is not an edit.
          this.proposalApplied = true;
          this.draft.update((d) => ({
            ...d,
            factors: c.proposed_keys.map((k) => `k:${k}`),
            interval_months: c.interval_months || d.interval_months,
          }));
          this.initial = JSON.stringify(this.draft());
        }
      },
      error: () => this.catalogue.set(null),
    });
  }

  private load(orgId: string, id: string): void {
    this.state.set('loading');
    this.api.get(orgId, id).subscribe({
      next: (s) => {
        const d = weDraftOf(s);
        this.code.set(s.code);
        this.draft.set(d);
        this.initial = JSON.stringify(d);
        this.state.set('ready');
      },
      error: () => this.state.set('error'),
    });
  }

  protected reload(): void {
    const orgId = this.selectedOrg.currentOrgId();
    const id = this.id();
    if (orgId && id) {
      this.load(orgId, id);
    }
  }

  protected set<K extends keyof WeDraft>(key: K, value: WeDraft[K]): void {
    this.draft.update((d) => ({ ...d, [key]: value }));
  }

  protected label(f: CatalogueFactor): string {
    return factorLabel(f, (k) => this.language.translate(k));
  }

  protected userName(id: string): string {
    return directoryOptions(this.directory, 'user').find((o) => o.value === id)?.label ?? id;
  }

  protected addParticipant(id: string): void {
    if (id && !this.draft().participant_user_ids.includes(id)) {
      this.set('participant_user_ids', [...this.draft().participant_user_ids, id]);
    }
  }

  protected removeParticipant(id: string): void {
    this.set(
      'participant_user_ids',
      this.draft().participant_user_ids.filter((u) => u !== id),
    );
  }

  protected toggleMethod(m: Method): void {
    const list = this.draft().methods;
    this.set('methods', list.includes(m) ? list.filter((x) => x !== m) : [...list, m]);
  }

  protected toggleFactor(key: string): void {
    const list = this.draft().factors;
    this.set('factors', list.includes(key) ? list.filter((x) => x !== key) : [...list, key]);
  }

  protected selectAll(): void {
    this.set(
      'factors',
      this.groups().flatMap((g) => g.items.map(pickKey)),
    );
  }

  protected selectProposed(): void {
    this.set(
      'factors',
      (this.catalogue()?.proposed_keys ?? []).map((k) => `k:${k}`),
    );
  }

  protected addOwn(): void {
    const name = this.ownName().trim();
    if (!name) {
      return;
    }
    const factor: CatalogueFactor = {
      key: null,
      name,
      category: this.ownCategory(),
      builtin: false,
      proposed: false,
    };
    const key = pickKey(factor);
    if (!this.groups().some((g) => g.items.some((f) => pickKey(f) === key))) {
      this.extra.update((list) => [...list, factor]);
    }
    if (!this.draft().factors.includes(key)) {
      this.set('factors', [...this.draft().factors, key]);
    }
    this.ownName.set('');
  }

  protected save(): void {
    this.submitted.set(true);
    const orgId = this.selectedOrg.currentOrgId();
    const d = this.draft();
    if (!orgId || !d.title.trim() || this.saving()) {
      return;
    }
    this.saving.set(true);
    const id = this.id();
    const body = weBody(d, !id);
    const request = id ? this.api.update(orgId, id, body) : this.api.create(orgId, body);
    request.subscribe({
      next: (s) => {
        this.saving.set(false);
        this.saved = true;
        if (!id && this.extra().length) {
          this.api.invalidateCatalogue(orgId);
        }
        this.notifications.success(id ? 'workEnvironment.saved' : 'workEnvironment.created', {
          code: s.code,
        });
        void this.router.navigate([WE_ROOT, s.id]);
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.notifications.error(workEnvErrorKey(error));
      },
    });
  }
}
