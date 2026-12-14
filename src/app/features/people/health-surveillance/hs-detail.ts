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
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { Subscription, catchError, of } from 'rxjs';
import { HasPermissionDirective } from '../../../core/auth/has-permission.directive';
import { NotificationService } from '../../../core/notifications/notification.service';
import { SelectedOrgService } from '../../../core/org/selected-org.service';
import { StandardsApi } from '../../../core/standards/standards-api';
import { RequirementLink } from '../../../core/standards/standards.models';
import { RequirementsVisibilityService } from '../../../core/shell/requirements-visibility.service';
import { RecordDetails, RecordLead, RecordStatusLine } from '../../../shared/kit/record-sections';
import { LocalDayPipe } from '../../../shared/locale/locale-pipes';
import { RequirementChips } from '../../../shared/requirement-links/requirement-chips';
import { Button } from '../../../shared/ui/button/button';
import { Card } from '../../../shared/ui/card/card';
import { ConfirmDialog } from '../../../shared/ui/confirm-dialog/confirm-dialog';
import { DateInput } from '../../../shared/ui/date-input/date-input';
import { ErrorState } from '../../../shared/ui/error-state/error-state';
import { FieldItem } from '../../../shared/ui/field-list/field-list';
import { FormField } from '../../../shared/ui/form-field/form-field';
import { Icon } from '../../../shared/ui/icon/icon';
import { LoadingState } from '../../../shared/ui/loading-state/loading-state';
import { ModuleNav } from '../../../shared/ui/module-nav/module-nav';
import { MenuItem } from '../../../shared/ui/overflow-menu/overflow-menu';
import { Breadcrumb, PageHeader } from '../../../shared/ui/page-header/page-header';
import { SlideOver } from '../../../shared/ui/slide-over/slide-over';
import { StatusBadge } from '../../../shared/ui/status-badge/status-badge';
import { LinkedRef } from '../../hse/data/hse.models';
import { HseRecordPicker } from '../../hse/shared/record-picker';
import { HealthSurveillanceApi } from './data/health-surveillance-api';
import { hsErrorKey } from './data/health-surveillance-errors';
import { dueBadge, outcomeBadge, textOrNull, todayIso } from './data/health-surveillance-format';
import { Examination, HealthRecord, OUTCOMES, Outcome } from './data/health-surveillance.models';
import {
  HS_ENTITY_TYPE,
  HS_NAV,
  HS_PEOPLE_CRUMB,
  HS_ROOT,
  HS_ROOT_CRUMB,
  HsExposureName,
  HsPrivacyNote,
  HsRestrictedNote,
  injectHsPermissions,
} from './hs-shared';

/** The status sentence of a record (tone + key + params). */
export function hsStatusLine(r: HealthRecord): {
  tone: 'pass' | 'warn' | 'info' | 'neutral';
  key: string;
  params: Record<string, unknown>;
} {
  const params = { days: Math.abs(r.days_until_due ?? 0) };
  switch (r.due_state) {
    case 'ended':
      return { tone: 'neutral', key: 'healthSurveillance.statusLine.ended', params };
    case 'overdue':
      return { tone: 'warn', key: 'healthSurveillance.statusLine.overdue', params };
    case 'no_date':
      return { tone: 'warn', key: 'healthSurveillance.statusLine.noDate', params };
    default:
      break;
  }
  if (r.last_outcome === 'follow_up') {
    return { tone: 'warn', key: 'healthSurveillance.statusLine.followUp', params };
  }
  if (r.planned_on) {
    return { tone: 'info', key: 'healthSurveillance.statusLine.planned', params };
  }
  if (r.due_state === 'due_soon') {
    return { tone: 'warn', key: 'healthSurveillance.statusLine.dueSoon', params };
  }
  return { tone: 'pass', key: 'healthSurveillance.statusLine.ok', params };
}

/**
 * `/people/health-surveillance/:id`: one employee's surveillance for one exposure.
 * Header (employee + exposure, code, due chip) → Hovedinformasjon (next and last
 * examination, interval, provider) → examination history → the restricted note →
 * links to the employee and the provider. Deliberately without discussion,
 * comments, attachments or assistant actions (health data, GDPR art. 9).
 */
@Component({
  selector: 'app-hs-detail',
  imports: [
    RouterLink,
    TranslocoPipe,
    LocalDayPipe,
    Button,
    Card,
    ConfirmDialog,
    DateInput,
    ErrorState,
    FieldItem,
    FormField,
    HasPermissionDirective,
    HseRecordPicker,
    HsExposureName,
    HsPrivacyNote,
    HsRestrictedNote,
    Icon,
    LoadingState,
    MenuItem,
    ModuleNav,
    PageHeader,
    RecordDetails,
    RecordLead,
    RecordStatusLine,
    RequirementChips,
    SlideOver,
    StatusBadge,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-[1180px] px-4 pt-6 pb-12 sm:px-8 sm:pt-7">
      @switch (state()) {
        @case ('loading') {
          <app-loading-state [rows]="6" />
        }
        @case ('error') {
          <app-error-state
            titleKey="healthSurveillance.common.notFoundTitle"
            bodyKey="healthSurveillance.common.notFound"
            (retry)="reload()"
          />
          <p class="mt-3 text-center">
            <a [routerLink]="root" class="text-ui font-semibold text-accent hover:underline">{{
              'healthSurveillance.common.backToList' | transloco
            }}</a>
          </p>
        }
        @case ('ready') {
          @if (record(); as r) {
            @let due = dueOf(r);
            <app-page-header
              [title]="r.employee.full_name"
              [breadcrumbs]="crumbs()"
              [settingsLink]="settingsLink"
            >
              <ng-container ngProjectAs="[meta]">
                <span class="font-mono">{{ r.code }}</span>
                <span aria-hidden="true">·</span>
                <app-hs-exposure-name [exposure]="r.exposure_type" />
                <span aria-hidden="true">·</span>
                <app-status-badge
                  meaning="lifecycle"
                  [value]="due.value"
                  [labelKey]="due.labelKey"
                  [labelParams]="due.params"
                  data-testid="hs-due-chip"
                />
              </ng-container>

              @if (r.can_edit && perms.write() && r.status === 'active') {
                <app-button primary (click)="openExam()" data-testid="hs-record-exam">
                  <app-icon name="checkcircle" [size]="15" />
                  {{ 'healthSurveillance.actions.recordExam' | transloco }}
                </app-button>
              }
              @if (r.can_edit && perms.write()) {
                <a secondary [routerLink]="[root, r.id, 'edit']" tabindex="-1">
                  <app-button variant="secondary" data-testid="hs-edit">
                    <app-icon name="pencil" [size]="15" />
                    {{ 'healthSurveillance.actions.edit' | transloco }}
                  </app-button>
                </a>
              }
              @if (r.can_edit && perms.write()) {
                <button
                  appMenuItem
                  overflow
                  type="button"
                  [disabled]="busy()"
                  (click)="toggleEnded(r)"
                  data-testid="hs-toggle-ended"
                >
                  {{
                    (r.status === 'active'
                      ? 'healthSurveillance.actions.end'
                      : 'healthSurveillance.actions.reopen'
                    ) | transloco
                  }}
                </button>
              }
              <button
                appMenuItem
                overflow
                type="button"
                [danger]="true"
                *appHasPermission="'hse:health_write'"
                (click)="deleteOpen.set(true)"
                data-testid="hs-delete"
              >
                {{ 'healthSurveillance.actions.delete' | transloco }}
              </button>
            </app-page-header>

            <app-module-nav class="mb-4 block" [items]="nav" labelKey="healthSurveillance.title" />
            <app-hs-privacy-note class="mb-5" />

            <div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
              <div class="flex min-w-0 flex-col gap-6">
                <app-record-lead [fillLink]="r.can_edit && perms.write() ? editLink() : null">
                  @let line = statusLine();
                  <app-record-status-line status [tone]="line.tone" data-testid="hs-status-line">
                    {{ line.key | transloco: line.params }}
                  </app-record-status-line>
                  <app-field-item size="lead" labelKey="healthSurveillance.fields.due">
                    @if (r.due_on) {
                      <span [class.text-warn-ink]="r.due_state === 'overdue'">{{
                        r.due_on | localDay
                      }}</span>
                      @if (r.planned_on) {
                        <span class="block text-ui font-normal text-fg-muted">{{
                          'healthSurveillance.detail.plannedHint' | transloco
                        }}</span>
                      }
                    }
                  </app-field-item>
                  <app-field-item size="lead" labelKey="healthSurveillance.fields.last_examined_on">
                    @if (r.last_examined_on) {
                      <span class="flex flex-wrap items-center gap-2">
                        {{ r.last_examined_on | localDay }}
                        @if (outcomeOf(r.last_outcome); as o) {
                          <app-status-badge
                            meaning="lifecycle"
                            [value]="o.value"
                            [labelKey]="o.labelKey"
                            data-testid="hs-last-outcome"
                          />
                        }
                      </span>
                    }
                  </app-field-item>
                  <app-field-item size="lead" labelKey="healthSurveillance.fields.interval_months">
                    {{
                      'healthSurveillance.detail.interval' | transloco: { count: r.interval_months }
                    }}
                  </app-field-item>
                  <app-field-item size="lead" labelKey="healthSurveillance.fields.provider">
                    @if (r.provider; as p) {
                      <a
                        [routerLink]="providerLink(p)"
                        class="text-accent hover:underline"
                        data-testid="hs-provider-link"
                        >{{ p.title || p.code }}</a
                      >
                    }
                  </app-field-item>
                </app-record-lead>

                <app-card data-testid="hs-examinations">
                  <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h2 class="font-display text-card font-bold text-fg">
                      {{ 'healthSurveillance.detail.examinations' | transloco }}
                    </h2>
                  </div>
                  @if (examinations().length) {
                    <div class="overflow-x-auto">
                      <table class="w-full text-left text-ui">
                        <thead class="border-b border-border text-meta text-fg-muted">
                          <tr>
                            <th class="py-2 pr-3 font-semibold">
                              {{ 'healthSurveillance.fields.examined_on' | transloco }}
                            </th>
                            <th class="py-2 pr-3 font-semibold">
                              {{ 'healthSurveillance.fields.outcome' | transloco }}
                            </th>
                            <th class="py-2 pr-3 font-semibold">
                              {{ 'healthSurveillance.fields.provider' | transloco }}
                            </th>
                            <th class="py-2 font-semibold">
                              {{ 'healthSurveillance.detail.recordedBy' | transloco }}
                            </th>
                          </tr>
                        </thead>
                        <tbody class="divide-y divide-border">
                          @for (x of examinations(); track x.id) {
                            @let o = outcomeOf(x.outcome);
                            <tr class="align-top">
                              <td class="py-2.5 pr-3">{{ x.examined_on | localDay }}</td>
                              <td class="py-2.5 pr-3">
                                @if (o) {
                                  <app-status-badge
                                    meaning="lifecycle"
                                    [value]="o.value"
                                    [labelKey]="o.labelKey"
                                  />
                                }
                              </td>
                              <td class="py-2.5 pr-3 text-fg-muted">{{ x.provider?.title }}</td>
                              <td class="py-2.5 text-fg-muted">{{ x.recorded_by?.name }}</td>
                            </tr>
                            @if (x.note) {
                              <tr>
                                <td colspan="4" class="pb-3">
                                  <app-hs-restricted-note [note]="x.note" />
                                </td>
                              </tr>
                            }
                          }
                        </tbody>
                      </table>
                    </div>
                  } @else {
                    <p class="text-ui text-fg-muted">
                      {{ 'healthSurveillance.detail.noExaminations' | transloco }}
                    </p>
                  }
                </app-card>

                <app-record-details
                  [columns]="2"
                  [fillLink]="r.can_edit && perms.write() ? editLink() : null"
                >
                  <app-field-item
                    labelKey="healthSurveillance.fields.planned_on"
                    [value]="r.planned_on | localDay"
                  />
                  <app-field-item
                    labelKey="healthSurveillance.fields.next_due_on"
                    [value]="r.next_due_on | localDay"
                  />
                  <app-field-item
                    labelKey="healthSurveillance.fields.responsible"
                    [value]="r.responsible?.name"
                  />
                  <app-field-item
                    labelKey="healthSurveillance.fields.started_on"
                    [value]="r.started_on | localDay"
                  />
                  <app-field-item
                    labelKey="healthSurveillance.fields.ended_on"
                    [value]="r.ended_on | localDay"
                  />
                </app-record-details>

                <app-hs-restricted-note [note]="r.note" [restricted]="r.note_restricted" />
              </div>

              <aside class="flex flex-col gap-4">
                <app-card>
                  <h2 class="mb-3 font-display text-card font-bold text-fg">
                    {{ 'healthSurveillance.detail.employee' | transloco }}
                  </h2>
                  <a
                    [routerLink]="['/people/employees', r.employee.id]"
                    class="block text-ui font-semibold text-accent hover:underline"
                    data-testid="hs-employee-link"
                    >{{ r.employee.full_name }}</a
                  >
                  @if (r.employee.position_title || r.employee.department_name) {
                    <p class="mt-1 text-ui text-fg-muted">
                      {{ r.employee.position_title }}
                      @if (r.employee.position_title && r.employee.department_name) {
                        ·
                      }
                      {{ r.employee.department_name }}
                    </p>
                  }
                  <a
                    [routerLink]="root"
                    [queryParams]="{ employee: r.employee.id, status: 'all' }"
                    class="mt-3 inline-block text-ui text-accent hover:underline"
                    >{{ 'healthSurveillance.detail.otherExposures' | transloco }}</a
                  >
                </app-card>
                @if (requirements().length && reqVis.show()) {
                  <app-card data-testid="hs-requirements">
                    <h2 class="mb-3 font-display text-card font-bold text-fg">
                      {{ 'healthSurveillance.detail.requirements' | transloco }}
                    </h2>
                    <app-requirement-chips [links]="requirements()" />
                  </app-card>
                }
              </aside>
            </div>

            <app-slide-over
              [open]="examOpen()"
              [title]="'healthSurveillance.exam.title' | transloco"
              [subtitle]="r.code + ' · ' + r.employee.full_name"
              [closeLabel]="'healthSurveillance.common.close' | transloco"
              (closed)="examOpen.set(false)"
            >
              <form
                class="flex flex-col gap-4"
                (submit)="$event.preventDefault(); saveExam(r)"
                novalidate
              >
                <app-form-field
                  [label]="'healthSurveillance.fields.examined_on' | transloco"
                  inputId="hs-exam-date"
                  [required]="true"
                  [error]="
                    examTried() && !examDate()
                      ? ('healthSurveillance.form.required' | transloco)
                      : ''
                  "
                >
                  <app-date-input
                    inputId="hs-exam-date"
                    [required]="true"
                    [max]="today"
                    [value]="examDate()"
                    (valueChange)="examDate.set($event ?? '')"
                  />
                </app-form-field>
                <fieldset>
                  <legend
                    class="mb-1.5 flex min-h-6 items-center text-ui font-semibold text-fg-muted"
                  >
                    {{ 'healthSurveillance.fields.outcome' | transloco }}
                  </legend>
                  <div class="flex flex-col gap-2">
                    @for (o of outcomes; track o) {
                      <label
                        class="inline-flex min-h-8 cursor-pointer items-center gap-2 text-ui text-fg"
                      >
                        <input
                          type="radio"
                          name="hs-exam-outcome"
                          class="h-4 w-4 accent-[var(--accent)]"
                          [checked]="examOutcome() === o"
                          (change)="examOutcome.set(o)"
                          [attr.data-testid]="'hs-exam-outcome-' + o"
                        />
                        {{ 'healthSurveillance.outcome.' + o | transloco }}
                      </label>
                    }
                  </div>
                  <p class="mt-2 text-meta text-fg-muted">
                    {{ 'healthSurveillance.exam.outcomeHint' | transloco }}
                  </p>
                </fieldset>
                <app-form-field
                  [label]="'healthSurveillance.fields.provider' | transloco"
                  inputId="hs-exam-provider"
                >
                  <app-hse-record-picker
                    entityType="supplier"
                    inputId="hs-exam-provider"
                    placeholderKey="healthSurveillance.picker.supplierPlaceholder"
                    [value]="examProvider()"
                    (valueChange)="examProvider.set($event)"
                    testId="hs-exam-provider"
                  />
                </app-form-field>
                <app-form-field
                  [label]="'healthSurveillance.note.title' | transloco"
                  inputId="hs-exam-note"
                  [hint]="'healthSurveillance.note.inputHint' | transloco"
                >
                  <textarea
                    id="hs-exam-note"
                    rows="3"
                    maxlength="2000"
                    [value]="examNote()"
                    (input)="examNote.set($any($event.target).value)"
                  ></textarea>
                </app-form-field>
                <p class="text-meta text-fg-muted">
                  {{ 'healthSurveillance.exam.nextHint' | transloco: { count: r.interval_months } }}
                </p>
                <div class="flex justify-end gap-2">
                  <app-button variant="secondary" (click)="examOpen.set(false)">{{
                    'healthSurveillance.common.cancel' | transloco
                  }}</app-button>
                  <app-button
                    type="submit"
                    [loading]="busy()"
                    [disabled]="busy()"
                    data-testid="hs-exam-save"
                    >{{ 'healthSurveillance.exam.save' | transloco }}</app-button
                  >
                </div>
              </form>
            </app-slide-over>

            <app-confirm-dialog
              [open]="deleteOpen()"
              [title]="'healthSurveillance.delete.title' | transloco"
              [message]="'healthSurveillance.delete.message' | transloco: { code: r.code }"
              [confirmLabel]="'healthSurveillance.actions.delete' | transloco"
              [cancelLabel]="'healthSurveillance.common.cancel' | transloco"
              [busy]="busy()"
              (confirmed)="remove(r)"
              (cancelled)="deleteOpen.set(false)"
            />
          }
        }
      }
    </div>
  `,
})
export class HsDetail {
  private readonly api = inject(HealthSurveillanceApi);
  private readonly standards = inject(StandardsApi);
  private readonly selectedOrg = inject(SelectedOrgService);
  private readonly toasts = inject(NotificationService);
  private readonly router = inject(Router);

  /** Route param. */
  readonly id = input.required<string>();

  protected readonly perms = injectHsPermissions();
  protected readonly nav = HS_NAV;
  protected readonly root = HS_ROOT;
  protected readonly settingsLink = `${HS_ROOT}/exposures`;
  /** Folk › Helseovervåking › {record}. */
  protected readonly crumbs = computed<Breadcrumb[]>(() => {
    const r = this.record();
    return [
      HS_PEOPLE_CRUMB,
      HS_ROOT_CRUMB,
      r ? { label: r.code } : { labelKey: 'healthSurveillance.detail.crumb' },
    ];
  });
  /** "Vis krav": the requirements card follows the switch, like every record's chips. */
  protected readonly reqVis = inject(RequirementsVisibilityService);
  protected readonly outcomes = OUTCOMES;
  protected readonly today = todayIso();
  protected readonly dueOf = dueBadge;
  protected readonly outcomeOf = outcomeBadge;

  protected readonly record = signal<HealthRecord | null>(null);
  protected readonly examinations = signal<readonly Examination[]>([]);
  protected readonly requirements = signal<readonly RequirementLink[]>([]);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly busy = signal(false);
  protected readonly deleteOpen = signal(false);

  protected readonly examOpen = signal(false);
  protected readonly examTried = signal(false);
  protected readonly examDate = signal('');
  protected readonly examOutcome = signal<Outcome>('completed');
  protected readonly examProvider = signal<LinkedRef | null>(null);
  protected readonly examNote = signal('');

  protected readonly statusLine = computed(() => {
    const r = this.record();
    return r ? hsStatusLine(r) : { tone: 'neutral' as const, key: '', params: {} };
  });
  protected readonly editLink = computed(() => [HS_ROOT, this.id(), 'edit']);

  private request = new Subscription();

  constructor() {
    effect(() => {
      const orgId = this.selectedOrg.currentOrgId();
      const id = this.id();
      untracked(() => this.load(orgId, id));
    });
  }

  private load(orgId: string | null, id: string): void {
    this.request.unsubscribe();
    if (!orgId) {
      return;
    }
    this.state.set('loading');
    this.request = this.api.get(orgId, id).subscribe({
      next: (r) => {
        this.record.set(r);
        this.state.set('ready');
        this.loadExaminations(orgId, id);
        this.loadRequirements(orgId, id);
      },
      error: () => this.state.set('error'),
    });
  }

  private loadExaminations(orgId: string, id: string): void {
    this.api
      .examinations(orgId, id)
      .pipe(catchError(() => of({ items: [] as Examination[] })))
      .subscribe((res) => this.examinations.set(res.items));
  }

  private loadRequirements(orgId: string, id: string): void {
    // Confirmed and suggested links (suggestions show dashed with "Forslag"); never rejected.
    this.standards
      .listLinks(orgId, { entity_type: HS_ENTITY_TYPE, entity_id: id })
      .pipe(catchError(() => of([] as RequirementLink[])))
      .subscribe((links) => this.requirements.set(links.filter((l) => l.status !== 'rejected')));
  }

  protected reload(): void {
    this.load(this.selectedOrg.currentOrgId(), this.id());
  }

  protected providerLink(p: { id: string; url: string | null }): string {
    return p.url || `/suppliers/${p.id}`;
  }

  protected openExam(): void {
    const r = this.record();
    this.examTried.set(false);
    this.examDate.set(this.today);
    this.examOutcome.set('completed');
    this.examProvider.set(r?.provider ?? null);
    this.examNote.set('');
    this.examOpen.set(true);
  }

  protected saveExam(r: HealthRecord): void {
    this.examTried.set(true);
    const orgId = this.selectedOrg.currentOrgId();
    if (!orgId || !this.examDate()) {
      return;
    }
    this.busy.set(true);
    this.api
      .recordExamination(orgId, r.id, {
        examined_on: this.examDate(),
        outcome: this.examOutcome(),
        provider_supplier_id: this.examProvider()?.id ?? null,
        note: textOrNull(this.examNote()),
      })
      .subscribe({
        next: (updated) => {
          this.busy.set(false);
          this.examOpen.set(false);
          this.record.set(updated);
          this.loadExaminations(orgId, r.id);
          this.toasts.success('healthSurveillance.exam.saved');
        },
        error: (err) => {
          this.busy.set(false);
          this.toasts.error(hsErrorKey(err));
        },
      });
  }

  protected toggleEnded(r: HealthRecord): void {
    const orgId = this.selectedOrg.currentOrgId();
    if (!orgId) {
      return;
    }
    const ending = r.status === 'active';
    this.busy.set(true);
    this.api
      .update(orgId, r.id, {
        status: ending ? 'ended' : 'active',
        ended_on: ending ? this.today : null,
      })
      .subscribe({
        next: (updated) => {
          this.busy.set(false);
          this.record.set(updated);
          this.toasts.success(
            ending ? 'healthSurveillance.toast.ended' : 'healthSurveillance.toast.reopened',
          );
        },
        error: (err) => {
          this.busy.set(false);
          this.toasts.error(hsErrorKey(err));
        },
      });
  }

  protected remove(r: HealthRecord): void {
    const orgId = this.selectedOrg.currentOrgId();
    if (!orgId) {
      return;
    }
    this.busy.set(true);
    this.api.remove(orgId, r.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.deleteOpen.set(false);
        this.toasts.success('healthSurveillance.toast.deleted', { code: r.code });
        void this.router.navigate([HS_ROOT]);
      },
      error: (err) => {
        this.busy.set(false);
        this.toasts.error(hsErrorKey(err));
      },
    });
  }
}
