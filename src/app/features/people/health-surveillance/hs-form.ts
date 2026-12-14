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
import { Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { HasUnsavedChanges } from '../../../core/forms/unsaved-changes.guard';
import { NotificationService } from '../../../core/notifications/notification.service';
import { SelectedOrgService } from '../../../core/org/selected-org.service';
import { LocalDayPipe } from '../../../shared/locale/locale-pipes';
import { Button } from '../../../shared/ui/button/button';
import { DateInput } from '../../../shared/ui/date-input/date-input';
import { ErrorState } from '../../../shared/ui/error-state/error-state';
import { FormActions } from '../../../shared/ui/form-actions/form-actions';
import { FormField } from '../../../shared/ui/form-field/form-field';
import { FormSection } from '../../../shared/ui/form-section/form-section';
import { LoadingState } from '../../../shared/ui/loading-state/loading-state';
import { PageHeader } from '../../../shared/ui/page-header/page-header';
import { LinkedRef } from '../../hse/data/hse.models';
import { HseDirectorySelect } from '../../hse/shared/hse-shared';
import { HseRecordPicker } from '../../hse/shared/record-picker';
import { HsEmployeePicker, PickedEmployee } from './employee-picker';
import { HsExposureStore } from './data/exposure-store';
import { HealthSurveillanceApi } from './data/health-surveillance-api';
import { existingRecordId, hsErrorKey } from './data/health-surveillance-errors';
import { addMonths, textOrNull } from './data/health-surveillance-format';
import { HealthRecord, RecordCreate, RecordUpdate } from './data/health-surveillance.models';
import { HS_PEOPLE_CRUMB, HS_ROOT, HS_ROOT_CRUMB, HsPrivacyNote } from './hs-shared';

interface FormModel {
  readonly employee: PickedEmployee | null;
  readonly exposureId: string;
  readonly interval: string;
  readonly last: string;
  readonly next: string;
  readonly planned: string;
  readonly provider: LinkedRef | null;
  readonly responsible: string;
  readonly note: string;
}

const EMPTY: FormModel = {
  employee: null,
  exposureId: '',
  interval: '',
  last: '',
  next: '',
  planned: '',
  provider: null,
  responsible: '',
  note: '',
};

/**
 * `/people/health-surveillance/new` and `/:id/edit` ("Registrer ansatt" / "Rediger"):
 * the employee and the exposure (fixed once registered), the interval (prefilled from
 * the exposure type), the dates, the occupational health service and the person
 * responsible, and the restricted note. Never asks for medical results.
 */
@Component({
  selector: 'app-hs-form',
  imports: [
    TranslocoPipe,
    LocalDayPipe,
    Button,
    DateInput,
    ErrorState,
    FormActions,
    FormField,
    FormSection,
    HsEmployeePicker,
    HseDirectorySelect,
    HseRecordPicker,
    HsPrivacyNote,
    LoadingState,
    PageHeader,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto flex max-w-[808px] flex-col gap-5 px-4 pt-6 pb-12 sm:px-8 sm:pt-7">
      <app-page-header
        [titleKey]="titleKey()"
        [breadcrumbs]="crumbs()"
        [backLink]="backLink()"
        backLabelKey="healthSurveillance.common.backToList"
      />
      <app-hs-privacy-note />

      @if (state() === 'loading') {
        <app-loading-state [rows]="6" />
      } @else if (state() === 'error') {
        <app-error-state
          titleKey="healthSurveillance.common.notFoundTitle"
          bodyKey="healthSurveillance.common.notFound"
          (retry)="reload()"
        />
      } @else {
        <form class="flex flex-col gap-5" (submit)="$event.preventDefault(); submit()" novalidate>
          <app-form-section
            [title]="'healthSurveillance.form.sections.who' | transloco"
            [description]="'healthSurveillance.form.sections.whoHint' | transloco"
          >
            <app-form-field
              span="full"
              [label]="'healthSurveillance.fields.employee' | transloco"
              inputId="hs-employee"
              [required]="true"
              [error]="errorKey('employee') | transloco"
            >
              <app-hs-employee-picker
                inputId="hs-employee"
                [value]="form().employee"
                [locked]="editing()"
                [invalid]="!!errorKey('employee')"
                (valueChange)="set('employee', $event)"
              />
            </app-form-field>
            <app-form-field
              [label]="'healthSurveillance.fields.exposure' | transloco"
              inputId="hs-exposure"
              [required]="true"
              [error]="errorKey('exposure') | transloco"
            >
              <select
                id="hs-exposure"
                required
                [disabled]="editing()"
                (change)="pickExposure($any($event.target).value)"
                data-testid="hs-exposure"
              >
                <option value="" [selected]="!form().exposureId">
                  {{ 'healthSurveillance.form.pickExposure' | transloco }}
                </option>
                @for (e of exposureOptions(); track e.id) {
                  <option [value]="e.id" [selected]="e.id === form().exposureId">
                    {{
                      e.builtin || !e.name
                        ? ('healthSurveillance.exposures.' + e.key | transloco)
                        : e.name
                    }}
                    ·
                    {{
                      'healthSurveillance.detail.interval' | transloco: { count: e.interval_months }
                    }}
                  </option>
                }
              </select>
            </app-form-field>
            <app-form-field
              [label]="'healthSurveillance.fields.interval_months' | transloco"
              inputId="hs-interval"
              [hint]="
                defaultInterval()
                  ? ('healthSurveillance.form.intervalHint'
                    | transloco: { count: defaultInterval() })
                  : ''
              "
              [error]="errorKey('interval') | transloco"
            >
              <input
                id="hs-interval"
                type="number"
                min="1"
                max="120"
                [value]="form().interval"
                (input)="set('interval', $any($event.target).value)"
                data-testid="hs-interval"
              />
            </app-form-field>
          </app-form-section>

          <app-form-section
            [title]="'healthSurveillance.form.sections.plan' | transloco"
            [description]="'healthSurveillance.form.sections.planHint' | transloco"
          >
            <app-form-field
              [label]="'healthSurveillance.fields.last_examined_on' | transloco"
              inputId="hs-last"
            >
              <app-date-input
                inputId="hs-last"
                [value]="form().last"
                (valueChange)="set('last', $event ?? '')"
              />
            </app-form-field>
            <app-form-field
              [label]="'healthSurveillance.fields.next_due_on' | transloco"
              inputId="hs-next"
              [hint]="
                suggestedNext()
                  ? ('healthSurveillance.form.nextHint'
                    | transloco: { date: (suggestedNext() | localDay) })
                  : ''
              "
            >
              <app-date-input
                inputId="hs-next"
                [value]="form().next"
                (valueChange)="set('next', $event ?? '')"
              />
            </app-form-field>
            <app-form-field
              [label]="'healthSurveillance.fields.planned_on' | transloco"
              inputId="hs-planned"
              [hint]="'healthSurveillance.form.plannedHint' | transloco"
            >
              <app-date-input
                inputId="hs-planned"
                [value]="form().planned"
                (valueChange)="set('planned', $event ?? '')"
              />
            </app-form-field>
            <app-form-field
              [label]="'healthSurveillance.fields.responsible' | transloco"
              inputId="hs-responsible"
            >
              <app-hse-directory-select
                inputId="hs-responsible"
                kind="user"
                noneKey="healthSurveillance.form.none"
                [value]="form().responsible"
                [currentName]="currentResponsible()"
                (valueChange)="set('responsible', $event)"
              />
            </app-form-field>
            <app-form-field
              span="full"
              [label]="'healthSurveillance.fields.provider' | transloco"
              inputId="hs-provider"
              [hint]="'healthSurveillance.form.providerHint' | transloco"
            >
              <app-hse-record-picker
                entityType="supplier"
                inputId="hs-provider"
                placeholderKey="healthSurveillance.picker.supplierPlaceholder"
                [value]="form().provider"
                (valueChange)="set('provider', $event)"
                testId="hs-provider"
              />
            </app-form-field>
          </app-form-section>

          <app-form-section
            [title]="'healthSurveillance.note.title' | transloco"
            [description]="'healthSurveillance.note.formHint' | transloco"
            [columns]="1"
          >
            <app-form-field
              span="full"
              [label]="'healthSurveillance.fields.note' | transloco"
              inputId="hs-note"
              [hint]="'healthSurveillance.note.inputHint' | transloco"
            >
              <textarea
                id="hs-note"
                rows="3"
                maxlength="2000"
                [value]="form().note"
                (input)="set('note', $any($event.target).value)"
              ></textarea>
            </app-form-field>
          </app-form-section>

          <app-form-actions
            [message]="tried() && hasErrors() ? ('healthSurveillance.form.fix' | transloco) : ''"
          >
            <app-button variant="secondary" (click)="cancel()">{{
              'healthSurveillance.common.cancel' | transloco
            }}</app-button>
            <app-button type="submit" [loading]="busy()" [disabled]="busy()" data-testid="hs-save">
              {{ 'healthSurveillance.common.save' | transloco }}
            </app-button>
          </app-form-actions>
        </form>
      }
    </div>
  `,
})
export class HsForm implements HasUnsavedChanges {
  private readonly api = inject(HealthSurveillanceApi);
  private readonly selectedOrg = inject(SelectedOrgService);
  private readonly toasts = inject(NotificationService);
  private readonly router = inject(Router);
  protected readonly exposures = inject(HsExposureStore);

  /** Route param on `/:id/edit`; absent on `/new`. */
  readonly id = input<string | undefined>(undefined);

  protected readonly editing = computed(() => !!this.id());
  protected readonly titleKey = computed(() =>
    this.editing() ? 'healthSurveillance.form.editTitle' : 'healthSurveillance.form.newTitle',
  );
  protected readonly crumbs = computed(() => [
    HS_PEOPLE_CRUMB,
    HS_ROOT_CRUMB,
    { labelKey: this.titleKey() },
  ]);
  protected readonly backLink = computed(() => (this.id() ? [HS_ROOT, this.id()] : HS_ROOT));

  protected readonly form = signal<FormModel>(EMPTY);
  private initial: FormModel = EMPTY;
  private saved = false;
  protected readonly record = signal<HealthRecord | null>(null);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('ready');
  protected readonly tried = signal(false);
  protected readonly busy = signal(false);

  /** Active types, plus the record's own type when it has since been switched off. */
  protected readonly exposureOptions = computed(() => {
    const id = this.form().exposureId;
    return this.exposures.all().filter((e) => e.active || e.id === id);
  });
  protected readonly currentResponsible = computed(() => this.record()?.responsible?.name ?? null);

  private readonly errors = computed<Record<string, string>>(() => {
    const f = this.form();
    const e: Record<string, string> = {};
    if (!f.employee) {
      e['employee'] = 'healthSurveillance.form.required';
    }
    if (!f.exposureId) {
      e['exposure'] = 'healthSurveillance.form.required';
    }
    const n = Number(f.interval);
    if (f.interval !== '' && (!Number.isInteger(n) || n < 1 || n > 120)) {
      e['interval'] = 'healthSurveillance.errors.invalid_interval';
    }
    return e;
  });
  protected readonly hasErrors = computed(() => Object.keys(this.errors()).length > 0);

  constructor() {
    this.exposures.ensureLoaded();
    effect(() => {
      const orgId = this.selectedOrg.currentOrgId();
      const id = this.id();
      untracked(() => {
        if (id && orgId) {
          this.load(orgId, id);
        }
      });
    });
  }

  private load(orgId: string, id: string): void {
    this.state.set('loading');
    this.api.get(orgId, id).subscribe({
      next: (r) => {
        this.record.set(r);
        const model: FormModel = {
          employee: {
            id: r.employee.id,
            full_name: r.employee.full_name,
            code: r.employee.code,
            position_id: r.employee.position_id,
            subtitle:
              [r.employee.position_title, r.employee.department_name].filter(Boolean).join(' · ') ||
              null,
          },
          exposureId: r.exposure_type.id,
          interval: String(r.interval_months),
          last: r.last_examined_on ?? '',
          next: r.next_due_on ?? '',
          planned: r.planned_on ?? '',
          provider: r.provider,
          responsible: r.responsible?.id ?? '',
          note: r.note ?? '',
        };
        this.initial = model;
        this.form.set(model);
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

  /** The i18n key of a field's error once the user tried to save ('' = none). */
  protected errorKey(field: string): string {
    return (this.tried() && this.errors()[field]) || '';
  }

  /** The picked exposure type's default interval in months (null when none picked). */
  protected readonly defaultInterval = computed(
    () => this.exposures.byId(this.form().exposureId)?.interval_months ?? null,
  );

  protected set<K extends keyof FormModel>(key: K, value: FormModel[K]): void {
    this.form.update((f) => ({ ...f, [key]: value }));
  }

  protected pickExposure(id: string): void {
    const type = this.exposures.byId(id);
    this.form.update((f) => ({
      ...f,
      exposureId: id,
      interval: type ? String(type.interval_months) : f.interval,
    }));
  }

  /** The next due date the server will use when none is typed (last + interval). */
  protected readonly suggestedNext = computed(() => {
    const f = this.form();
    const months = Number(f.interval || this.exposures.byId(f.exposureId)?.interval_months || 0);
    return f.last && months > 0 ? addMonths(f.last, months) : null;
  });

  hasUnsavedChanges(): boolean {
    return !this.saved && JSON.stringify(this.form()) !== JSON.stringify(this.initial);
  }

  protected cancel(): void {
    void this.router.navigate(this.id() ? [HS_ROOT, this.id()] : [HS_ROOT]);
  }

  protected submit(): void {
    this.tried.set(true);
    const orgId = this.selectedOrg.currentOrgId();
    const f = this.form();
    if (!orgId || this.hasErrors()) {
      return;
    }
    const common = {
      interval_months: f.interval ? Number(f.interval) : null,
      last_examined_on: f.last || null,
      next_due_on: f.next || null,
      planned_on: f.planned || null,
      provider_supplier_id: f.provider?.id ?? null,
      responsible_user_id: f.responsible || null,
      note: textOrNull(f.note),
    };
    const id = this.id();
    this.busy.set(true);
    const request = id
      ? this.api.update(orgId, id, common satisfies RecordUpdate)
      : this.api.create(orgId, {
          ...common,
          employee_id: f.employee!.id,
          exposure_type_id: f.exposureId,
        } satisfies RecordCreate);
    request.subscribe({
      next: (r) => {
        this.busy.set(false);
        this.saved = true;
        this.toasts.success(
          id ? 'healthSurveillance.toast.saved' : 'healthSurveillance.toast.created',
          { code: r.code },
        );
        void this.router.navigate([HS_ROOT, r.id]);
      },
      error: (err) => {
        this.busy.set(false);
        const existing = existingRecordId(err);
        if (existing) {
          this.toasts.error('healthSurveillance.errors.already_registered', undefined, {
            label: 'healthSurveillance.form.openExisting',
            link: `${HS_ROOT}/${existing}`,
          });
          return;
        }
        this.toasts.error(hsErrorKey(err));
      },
    });
  }
}
