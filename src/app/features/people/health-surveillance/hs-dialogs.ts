import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { NotificationService } from '../../../core/notifications/notification.service';
import { SelectedOrgService } from '../../../core/org/selected-org.service';
import { LocalDayPipe } from '../../../shared/locale/locale-pipes';
import { saveFile } from '../../../shared/outputs/output-display';
import { Button } from '../../../shared/ui/button/button';
import { DateInput } from '../../../shared/ui/date-input/date-input';
import { FormField } from '../../../shared/ui/form-field/form-field';
import { Icon } from '../../../shared/ui/icon/icon';
import { SlideOver } from '../../../shared/ui/slide-over/slide-over';
import { LinkedRef } from '../../hse/data/hse.models';
import { HseRecordPicker } from '../../hse/shared/record-picker';
import { PeopleLookups } from '../data/people-lookups';
import { HsEmployeePicker, PickedEmployee } from './employee-picker';
import { HsExposureStore } from './data/exposure-store';
import { HealthSurveillanceApi } from './data/health-surveillance-api';
import { hsErrorKey } from './data/health-surveillance-errors';
import { todayIso } from './data/health-surveillance-format';
import { ProviderList } from './data/health-surveillance.models';

/**
 * "Planlegg undersøkelser": set one planned date (and provider) on every active
 * record of an exposure, either those due within N days or all of them.
 */
@Component({
  selector: 'app-hs-plan-dialog',
  imports: [TranslocoPipe, Button, DateInput, FormField, HseRecordPicker, SlideOver],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-slide-over
      [open]="open()"
      [title]="'healthSurveillance.plan.title' | transloco"
      [subtitle]="'healthSurveillance.plan.subtitle' | transloco"
      [closeLabel]="'healthSurveillance.common.close' | transloco"
      (closed)="closed.emit()"
    >
      <form class="flex flex-col gap-4" (submit)="$event.preventDefault(); submit()" novalidate>
        <app-form-field
          [label]="'healthSurveillance.fields.exposure' | transloco"
          inputId="hs-plan-exposure"
          [required]="true"
          [error]="tried() && !exposureId() ? ('healthSurveillance.form.required' | transloco) : ''"
        >
          <select
            id="hs-plan-exposure"
            required
            (change)="exposureId.set($any($event.target).value)"
            data-testid="hs-plan-exposure"
          >
            <option value="" [selected]="!exposureId()">
              {{ 'healthSurveillance.form.pickExposure' | transloco }}
            </option>
            @for (e of exposures.active(); track e.id) {
              <option [value]="e.id" [selected]="e.id === exposureId()">
                {{
                  e.builtin || !e.name
                    ? ('healthSurveillance.exposures.' + e.key | transloco)
                    : e.name
                }}
              </option>
            }
          </select>
        </app-form-field>
        <app-form-field
          [label]="'healthSurveillance.fields.planned_on' | transloco"
          inputId="hs-plan-date"
          [required]="true"
          [error]="tried() && !date() ? ('healthSurveillance.form.required' | transloco) : ''"
        >
          <app-date-input
            inputId="hs-plan-date"
            [required]="true"
            [value]="date()"
            (valueChange)="date.set($event ?? '')"
          />
        </app-form-field>
        <app-form-field
          [label]="'healthSurveillance.fields.provider' | transloco"
          inputId="hs-plan-provider"
          [hint]="'healthSurveillance.form.providerHint' | transloco"
        >
          <app-hse-record-picker
            entityType="supplier"
            inputId="hs-plan-provider"
            placeholderKey="healthSurveillance.picker.supplierPlaceholder"
            [value]="provider()"
            (valueChange)="provider.set($event)"
            testId="hs-plan-provider"
          />
        </app-form-field>
        <fieldset>
          <legend class="mb-1.5 flex min-h-6 items-center text-ui font-semibold text-fg-muted">
            {{ 'healthSurveillance.plan.scope' | transloco }}
          </legend>
          <div class="flex flex-col gap-2">
            @for (s of scopes; track s) {
              <label class="inline-flex min-h-8 cursor-pointer items-center gap-2 text-ui text-fg">
                <input
                  type="radio"
                  name="hs-plan-scope"
                  class="h-4 w-4 accent-[var(--accent)]"
                  [checked]="scope() === s"
                  (change)="scope.set(s)"
                  [attr.data-testid]="'hs-plan-scope-' + s"
                />
                {{ 'healthSurveillance.plan.scopes.' + s | transloco }}
              </label>
            }
          </div>
        </fieldset>
        @if (scope() === 'due') {
          <app-form-field
            [label]="'healthSurveillance.plan.withinDays' | transloco"
            inputId="hs-plan-days"
          >
            <input
              id="hs-plan-days"
              type="number"
              min="0"
              max="730"
              [value]="days()"
              (input)="days.set(+$any($event.target).value || 0)"
            />
          </app-form-field>
        }
        @if (result() !== null) {
          <p
            class="rounded-tile border border-pass/30 bg-pass-soft px-3 py-2 text-ui text-pass-ink"
            role="status"
            data-testid="hs-plan-result"
          >
            {{ 'healthSurveillance.plan.result' | transloco: { count: result() } }}
          </p>
        }
        <div class="flex justify-end gap-2">
          <app-button variant="secondary" (click)="closed.emit()">{{
            'healthSurveillance.common.cancel' | transloco
          }}</app-button>
          <app-button type="submit" [loading]="busy()" [disabled]="busy()">{{
            'healthSurveillance.plan.submit' | transloco
          }}</app-button>
        </div>
      </form>
    </app-slide-over>
  `,
})
export class HsPlanDialog {
  private readonly api = inject(HealthSurveillanceApi);
  private readonly org = inject(SelectedOrgService);
  private readonly toasts = inject(NotificationService);
  protected readonly exposures = inject(HsExposureStore);

  readonly open = input(false);
  /** Preselected exposure (e.g. the list's exposure filter). */
  readonly exposure = input('');
  readonly closed = output<void>();
  readonly done = output<number>();

  protected readonly scopes = ['due', 'all'] as const;
  protected readonly exposureId = signal('');
  protected readonly date = signal('');
  protected readonly provider = signal<LinkedRef | null>(null);
  protected readonly scope = signal<'due' | 'all'>('due');
  protected readonly days = signal(90);
  protected readonly tried = signal(false);
  protected readonly busy = signal(false);
  protected readonly result = signal<number | null>(null);

  constructor() {
    this.exposures.ensureLoaded();
    effect(() => {
      if (this.open()) {
        const preset = this.exposure();
        untracked(() => {
          this.exposureId.set(preset);
          this.date.set('');
          this.provider.set(null);
          this.scope.set('due');
          this.days.set(90);
          this.tried.set(false);
          this.result.set(null);
        });
      }
    });
  }

  protected submit(): void {
    this.tried.set(true);
    const orgId = this.org.currentOrgId();
    if (!orgId || !this.exposureId() || !this.date()) {
      return;
    }
    this.busy.set(true);
    this.api
      .plan(orgId, {
        exposure_type_id: this.exposureId(),
        planned_on: this.date(),
        provider_supplier_id: this.provider()?.id ?? null,
        scope: this.scope(),
        due_within_days: this.scope() === 'due' ? this.days() : undefined,
      })
      .subscribe({
        next: (res) => {
          this.busy.set(false);
          this.result.set(res.updated);
          this.toasts.success('healthSurveillance.plan.result', { count: res.updated });
          this.done.emit(res.updated);
        },
        error: (err) => {
          this.busy.set(false);
          this.toasts.error(hsErrorKey(err));
        },
      });
  }
}

/**
 * "Legg til ansatte": register everyone in the chosen positions (defaults to the
 * exposure type's positions) and/or picked employees for one exposure. Employees
 * who already have an active record are skipped.
 */
@Component({
  selector: 'app-hs-enrol-dialog',
  imports: [TranslocoPipe, Button, DateInput, FormField, HsEmployeePicker, Icon, SlideOver],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-slide-over
      [open]="open()"
      [title]="'healthSurveillance.enrol.title' | transloco"
      [subtitle]="'healthSurveillance.enrol.subtitle' | transloco"
      [closeLabel]="'healthSurveillance.common.close' | transloco"
      (closed)="closed.emit()"
    >
      <form class="flex flex-col gap-4" (submit)="$event.preventDefault(); submit()" novalidate>
        <app-form-field
          [label]="'healthSurveillance.fields.exposure' | transloco"
          inputId="hs-enrol-exposure"
          [required]="true"
          [error]="tried() && !exposureId() ? ('healthSurveillance.form.required' | transloco) : ''"
        >
          <select
            id="hs-enrol-exposure"
            required
            (change)="pickExposure($any($event.target).value)"
            data-testid="hs-enrol-exposure"
          >
            <option value="" [selected]="!exposureId()">
              {{ 'healthSurveillance.form.pickExposure' | transloco }}
            </option>
            @for (e of exposures.active(); track e.id) {
              <option [value]="e.id" [selected]="e.id === exposureId()">
                {{
                  e.builtin || !e.name
                    ? ('healthSurveillance.exposures.' + e.key | transloco)
                    : e.name
                }}
              </option>
            }
          </select>
        </app-form-field>

        <fieldset>
          <legend class="mb-1.5 flex min-h-6 items-center text-ui font-semibold text-fg-muted">
            {{ 'healthSurveillance.fields.positions' | transloco }}
          </legend>
          @if (lookups.positions().length) {
            <div
              class="flex max-h-56 flex-col gap-1 overflow-y-auto rounded-tile border border-border p-2"
            >
              @for (p of lookups.positions(); track p.id) {
                <label
                  class="inline-flex min-h-8 cursor-pointer items-center gap-2 text-ui text-fg"
                >
                  <input
                    type="checkbox"
                    class="h-4 w-4 accent-[var(--accent)]"
                    [checked]="positionIds().includes(p.id)"
                    (change)="togglePosition(p.id, $any($event.target).checked)"
                  />
                  {{ p.title }}
                </label>
              }
            </div>
          } @else {
            <p class="text-ui text-fg-muted">
              {{ 'healthSurveillance.enrol.noPositions' | transloco }}
            </p>
          }
        </fieldset>

        <app-form-field
          [label]="'healthSurveillance.enrol.employees' | transloco"
          inputId="hs-enrol-employee"
        >
          <app-hs-employee-picker
            inputId="hs-enrol-employee"
            [value]="null"
            (valueChange)="addEmployee($event)"
          />
        </app-form-field>
        @if (employees().length) {
          <ul class="flex flex-wrap gap-1.5" data-testid="hs-enrol-employees">
            @for (e of employees(); track e.id) {
              <li
                class="inline-flex items-center gap-1 rounded-full border border-border bg-surface-2 py-0.5 pr-1 pl-2.5 text-ui"
              >
                {{ e.full_name }}
                <button
                  type="button"
                  class="inline-flex h-6 w-6 items-center justify-center rounded-full text-fg-muted hover:text-fail"
                  [attr.aria-label]="
                    'healthSurveillance.enrol.remove' | transloco: { name: e.full_name }
                  "
                  (click)="removeEmployee(e.id)"
                >
                  <app-icon name="x" [size]="12" />
                </button>
              </li>
            }
          </ul>
        }

        <app-form-field
          [label]="'healthSurveillance.fields.next_due_on' | transloco"
          inputId="hs-enrol-due"
          [hint]="'healthSurveillance.enrol.dueHint' | transloco"
        >
          <app-date-input
            inputId="hs-enrol-due"
            [value]="nextDue()"
            (valueChange)="nextDue.set($event ?? '')"
          />
        </app-form-field>

        @if (tried() && exposureId() && !positionIds().length && !employees().length) {
          <p class="text-meta text-fail" role="alert">
            {{ 'healthSurveillance.enrol.pickSomeone' | transloco }}
          </p>
        }
        @if (result(); as r) {
          <p
            class="rounded-tile border border-pass/30 bg-pass-soft px-3 py-2 text-ui text-pass-ink"
            role="status"
            data-testid="hs-enrol-result"
          >
            {{ 'healthSurveillance.enrol.result' | transloco: r }}
          </p>
        }
        <div class="flex justify-end gap-2">
          <app-button variant="secondary" (click)="closed.emit()">{{
            'healthSurveillance.common.cancel' | transloco
          }}</app-button>
          <app-button type="submit" [loading]="busy()" [disabled]="busy()">{{
            'healthSurveillance.enrol.submit' | transloco
          }}</app-button>
        </div>
      </form>
    </app-slide-over>
  `,
})
export class HsEnrolDialog {
  private readonly api = inject(HealthSurveillanceApi);
  private readonly org = inject(SelectedOrgService);
  private readonly toasts = inject(NotificationService);
  protected readonly exposures = inject(HsExposureStore);
  protected readonly lookups = inject(PeopleLookups);

  readonly open = input(false);
  readonly exposure = input('');
  readonly closed = output<void>();
  readonly done = output<number>();

  protected readonly exposureId = signal('');
  protected readonly positionIds = signal<readonly string[]>([]);
  protected readonly employees = signal<readonly PickedEmployee[]>([]);
  protected readonly nextDue = signal('');
  protected readonly tried = signal(false);
  protected readonly busy = signal(false);
  protected readonly result = signal<{ created: number; skipped: number } | null>(null);

  constructor() {
    this.exposures.ensureLoaded();
    this.lookups.ensureLoaded();
    effect(() => {
      if (this.open()) {
        const preset = this.exposure();
        untracked(() => {
          this.employees.set([]);
          this.nextDue.set('');
          this.tried.set(false);
          this.result.set(null);
          this.pickExposure(preset);
        });
      }
    });
  }

  protected pickExposure(id: string): void {
    this.exposureId.set(id);
    this.positionIds.set(this.exposures.byId(id)?.position_ids ?? []);
  }

  protected togglePosition(id: string, on: boolean): void {
    const rest = this.positionIds().filter((p) => p !== id);
    this.positionIds.set(on ? [...rest, id] : rest);
  }

  protected addEmployee(e: PickedEmployee | null): void {
    if (e && !this.employees().some((x) => x.id === e.id)) {
      this.employees.set([...this.employees(), e]);
    }
  }

  protected removeEmployee(id: string): void {
    this.employees.set(this.employees().filter((e) => e.id !== id));
  }

  protected submit(): void {
    this.tried.set(true);
    const orgId = this.org.currentOrgId();
    if (!orgId || !this.exposureId() || (!this.positionIds().length && !this.employees().length)) {
      return;
    }
    this.busy.set(true);
    this.api
      .enrol(orgId, {
        exposure_type_id: this.exposureId(),
        position_ids: this.positionIds().length ? this.positionIds() : undefined,
        employee_ids: this.employees().length ? this.employees().map((e) => e.id) : undefined,
        next_due_on: this.nextDue() || null,
      })
      .subscribe({
        next: (res) => {
          this.busy.set(false);
          const r = { created: res.created, skipped: res.skipped };
          this.result.set(r);
          this.toasts.success('healthSurveillance.enrol.result', r);
          this.done.emit(res.created);
        },
        error: (err) => {
          this.busy.set(false);
          this.toasts.error(hsErrorKey(err));
        },
      });
  }
}

/**
 * "Liste til bedriftshelsetjenesten": who is due for which examination, for the
 * occupational health service. Holds the schedule only (no notes, no outcomes).
 * Preview as a table, download as CSV.
 */
@Component({
  selector: 'app-hs-provider-list-dialog',
  imports: [
    TranslocoPipe,
    LocalDayPipe,
    Button,
    DateInput,
    FormField,
    HseRecordPicker,
    Icon,
    SlideOver,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-slide-over
      [open]="open()"
      [width]="640"
      [title]="'healthSurveillance.providerList.title' | transloco"
      [subtitle]="'healthSurveillance.providerList.subtitle' | transloco"
      [closeLabel]="'healthSurveillance.common.close' | transloco"
      (closed)="closed.emit()"
    >
      <div class="flex flex-col gap-4">
        <p
          class="rounded-tile border border-border bg-surface-2 px-3 py-2 text-ui text-fg-muted"
          data-testid="hs-provider-explain"
        >
          {{ 'healthSurveillance.providerList.explain' | transloco }}
        </p>
        <app-form-field
          [label]="'healthSurveillance.fields.exposure' | transloco"
          inputId="hs-pl-exposure"
        >
          <select id="hs-pl-exposure" (change)="exposureId.set($any($event.target).value)">
            <option value="" [selected]="!exposureId()">
              {{ 'healthSurveillance.list.allExposures' | transloco }}
            </option>
            @for (e of exposures.active(); track e.id) {
              <option [value]="e.id" [selected]="e.id === exposureId()">
                {{
                  e.builtin || !e.name
                    ? ('healthSurveillance.exposures.' + e.key | transloco)
                    : e.name
                }}
              </option>
            }
          </select>
        </app-form-field>
        <app-form-field
          [label]="'healthSurveillance.fields.provider' | transloco"
          inputId="hs-pl-provider"
        >
          <app-hse-record-picker
            entityType="supplier"
            inputId="hs-pl-provider"
            placeholderKey="healthSurveillance.picker.supplierPlaceholder"
            [value]="provider()"
            (valueChange)="provider.set($event)"
            testId="hs-pl-provider"
          />
        </app-form-field>
        <app-form-field
          [label]="'healthSurveillance.providerList.dueBefore' | transloco"
          inputId="hs-pl-due"
        >
          <app-date-input
            inputId="hs-pl-due"
            [value]="dueBefore()"
            (valueChange)="dueBefore.set($event ?? '')"
          />
        </app-form-field>
        <div class="flex flex-wrap justify-end gap-2">
          <app-button variant="secondary" [loading]="previewing()" (click)="preview()">
            {{ 'healthSurveillance.providerList.preview' | transloco }}
          </app-button>
          <app-button [loading]="downloading()" (click)="download()" data-testid="hs-pl-download">
            <app-icon name="download" [size]="15" />
            {{ 'healthSurveillance.providerList.download' | transloco }}
          </app-button>
        </div>
        @if (rows(); as list) {
          @if (list.items.length) {
            <div class="overflow-x-auto rounded-tile border border-border">
              <table class="w-full text-left text-ui" data-testid="hs-pl-table">
                <thead class="bg-surface-2 text-meta text-fg-muted">
                  <tr>
                    <th class="px-3 py-2 font-semibold">
                      {{ 'healthSurveillance.fields.employee' | transloco }}
                    </th>
                    <th class="px-3 py-2 font-semibold">
                      {{ 'healthSurveillance.fields.exposure' | transloco }}
                    </th>
                    <th class="px-3 py-2 font-semibold">
                      {{ 'healthSurveillance.fields.last_examined_on' | transloco }}
                    </th>
                    <th class="px-3 py-2 font-semibold">
                      {{ 'healthSurveillance.fields.due' | transloco }}
                    </th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-border">
                  @for (r of list.items; track $index) {
                    <tr>
                      <td class="px-3 py-2">
                        <span class="block text-fg">{{ r.employee_name }}</span>
                        @if (r.position || r.department) {
                          <span class="block text-meta text-fg-muted"
                            >{{ r.position }}{{ r.position && r.department ? ' · ' : ''
                            }}{{ r.department }}</span
                          >
                        }
                      </td>
                      <td class="px-3 py-2">{{ r.exposure }}</td>
                      <td class="px-3 py-2">{{ r.last_examined_on | localDay }}</td>
                      <td class="px-3 py-2">{{ r.planned_on || r.next_due_on | localDay }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          } @else {
            <p class="text-ui text-fg-muted">
              {{ 'healthSurveillance.providerList.empty' | transloco }}
            </p>
          }
        }
      </div>
    </app-slide-over>
  `,
})
export class HsProviderListDialog {
  private readonly api = inject(HealthSurveillanceApi);
  private readonly org = inject(SelectedOrgService);
  private readonly toasts = inject(NotificationService);
  protected readonly exposures = inject(HsExposureStore);

  readonly open = input(false);
  readonly exposure = input('');
  readonly closed = output<void>();

  protected readonly exposureId = signal('');
  protected readonly provider = signal<LinkedRef | null>(null);
  protected readonly dueBefore = signal('');
  protected readonly rows = signal<ProviderList | null>(null);
  protected readonly previewing = signal(false);
  protected readonly downloading = signal(false);

  private readonly query = computed(() => ({
    exposure_type_id: this.exposureId() || undefined,
    provider_supplier_id: this.provider()?.id,
    due_before: this.dueBefore() || undefined,
  }));

  constructor() {
    this.exposures.ensureLoaded();
    effect(() => {
      if (this.open()) {
        const preset = this.exposure();
        untracked(() => {
          this.exposureId.set(preset);
          this.rows.set(null);
        });
      }
    });
  }

  protected preview(): void {
    const orgId = this.org.currentOrgId();
    if (!orgId) {
      return;
    }
    this.previewing.set(true);
    this.api.providerList(orgId, this.query()).subscribe({
      next: (res) => {
        this.previewing.set(false);
        this.rows.set(res);
      },
      error: (err) => {
        this.previewing.set(false);
        this.toasts.error(hsErrorKey(err));
      },
    });
  }

  protected download(): void {
    const orgId = this.org.currentOrgId();
    if (!orgId) {
      return;
    }
    this.downloading.set(true);
    this.api.providerListCsv(orgId, this.query()).subscribe({
      next: (blob) => {
        this.downloading.set(false);
        saveFile(blob, `helseovervaking-${todayIso()}.csv`);
      },
      error: (err) => {
        this.downloading.set(false);
        this.toasts.error(hsErrorKey(err));
      },
    });
  }
}
