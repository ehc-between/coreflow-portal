import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { NotificationService } from '../../../core/notifications/notification.service';
import { Button } from '../../../shared/ui/button/button';
import { Card } from '../../../shared/ui/card/card';
import { ErrorState } from '../../../shared/ui/error-state/error-state';
import { FormField } from '../../../shared/ui/form-field/form-field';
import { Icon } from '../../../shared/ui/icon/icon';
import { LoadingState } from '../../../shared/ui/loading-state/loading-state';
import { ModuleNav } from '../../../shared/ui/module-nav/module-nav';
import { PageHeader } from '../../../shared/ui/page-header/page-header';
import { SlideOver } from '../../../shared/ui/slide-over/slide-over';
import { StatusBadge } from '../../../shared/ui/status-badge/status-badge';
import { PeopleLookups } from '../data/people-lookups';
import { HsExposureStore } from './data/exposure-store';
import { hsErrorKey } from './data/health-surveillance-errors';
import { textOrNull } from './data/health-surveillance-format';
import { ExposureType } from './data/health-surveillance.models';
import {
  HS_NAV,
  HS_PEOPLE_CRUMB,
  HS_ROOT_CRUMB,
  HsExposureName,
  injectHsPermissions,
} from './hs-shared';

interface Draft {
  readonly id: string | null;
  readonly builtin: boolean;
  readonly key: string;
  readonly name: string;
  readonly interval: string;
  readonly legalRef: string;
  readonly active: boolean;
  readonly positionIds: readonly string[];
}

/** Validation of an exposure draft: i18n keys per field. */
export function exposureDraftErrors(d: Draft): Record<string, string> {
  const e: Record<string, string> = {};
  if (!d.builtin && !d.name.trim()) {
    e['name'] = 'healthSurveillance.form.required';
  }
  const n = Number(d.interval);
  if (!Number.isInteger(n) || n < 1 || n > 120) {
    e['interval'] = 'healthSurveillance.errors.invalid_interval';
  }
  return e;
}

/**
 * `/people/health-surveillance/exposures` ("Eksponeringer"): the organisation's
 * catalogue of exposures that require health surveillance, each with its default
 * interval, legal reference and the positions exposed to it (used when adding
 * employees). Built-in types keep their name; the organisation can add its own.
 */
@Component({
  selector: 'app-hs-exposures',
  imports: [
    TranslocoPipe,
    Button,
    Card,
    ErrorState,
    FormField,
    HsExposureName,
    Icon,
    LoadingState,
    ModuleNav,
    PageHeader,
    SlideOver,
    StatusBadge,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-[1180px] px-4 pt-6 pb-12 sm:px-8 sm:pt-7">
      <app-page-header
        titleKey="healthSurveillance.exposuresPage.title"
        descriptionKey="healthSurveillance.exposuresPage.description"
        [breadcrumbs]="crumbs"
      >
        @if (perms.write()) {
          <app-button primary (click)="openNew()" data-testid="hs-exposure-new">
            <app-icon name="plus" [size]="15" />
            {{ 'healthSurveillance.exposuresPage.new' | transloco }}
          </app-button>
        }
      </app-page-header>
      <app-module-nav class="mb-4 block" [items]="nav" labelKey="healthSurveillance.title" />

      @if (store.state() === 'error') {
        <app-error-state (retry)="store.ensureLoaded(true)" />
      } @else if (store.state() !== 'ready' && !store.all().length) {
        <app-loading-state [rows]="5" />
      } @else {
        <app-card [padded]="false">
          <div class="overflow-x-auto">
            <table class="w-full text-left text-ui" data-testid="hs-exposure-rows">
              <thead class="border-b border-border text-meta text-fg-muted">
                <tr>
                  <th class="px-4 py-2.5 font-semibold">
                    {{ 'healthSurveillance.fields.exposure' | transloco }}
                  </th>
                  <th class="px-4 py-2.5 font-semibold">
                    {{ 'healthSurveillance.fields.interval_months' | transloco }}
                  </th>
                  <th class="hidden px-4 py-2.5 font-semibold md:table-cell">
                    {{ 'healthSurveillance.fields.positions' | transloco }}
                  </th>
                  <th class="hidden px-4 py-2.5 font-semibold sm:table-cell">
                    {{ 'healthSurveillance.exposuresPage.activeCount' | transloco }}
                  </th>
                  <th class="px-4 py-2.5 font-semibold">
                    {{ 'healthSurveillance.fields.status' | transloco }}
                  </th>
                  <th class="px-4 py-2.5">
                    <span class="sr-only">{{ 'healthSurveillance.actions.edit' | transloco }}</span>
                  </th>
                </tr>
              </thead>
              <tbody class="divide-y divide-border">
                @for (e of store.all(); track e.id) {
                  <tr class="align-top" [attr.data-testid]="'hs-exposure-' + e.key">
                    <td class="px-4 py-3">
                      <span class="block font-semibold text-fg"
                        ><app-hs-exposure-name [exposure]="e"
                      /></span>
                      @if (e.legal_ref) {
                        <span class="block text-meta text-fg-muted">{{ e.legal_ref }}</span>
                      }
                    </td>
                    <td class="px-4 py-3">
                      {{
                        'healthSurveillance.detail.interval'
                          | transloco: { count: e.interval_months }
                      }}
                    </td>
                    <td class="hidden px-4 py-3 text-fg-muted md:table-cell">
                      @for (p of e.positions; track p.id; let last = $last) {
                        {{ p.title }}{{ last ? '' : ', ' }}
                      } @empty {
                        <span class="text-fg-subtle">{{
                          'healthSurveillance.exposuresPage.noPositions' | transloco
                        }}</span>
                      }
                    </td>
                    <td class="hidden px-4 py-3 sm:table-cell">{{ e.active_count }}</td>
                    <td class="px-4 py-3">
                      <app-status-badge
                        meaning="lifecycle"
                        [value]="e.active ? 'active' : 'archived'"
                        [labelKey]="
                          e.active
                            ? 'healthSurveillance.exposuresPage.active'
                            : 'healthSurveillance.exposuresPage.inactive'
                        "
                      />
                    </td>
                    <td class="px-4 py-3 text-right">
                      @if (perms.write()) {
                        <app-button variant="ghost" size="sm" (click)="openEdit(e)">
                          <app-icon name="pencil" [size]="14" />
                          {{ 'healthSurveillance.actions.edit' | transloco }}
                        </app-button>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </app-card>
      }
    </div>

    <app-slide-over
      [open]="!!draft()"
      [title]="
        (draft()?.id
          ? 'healthSurveillance.exposuresPage.editTitle'
          : 'healthSurveillance.exposuresPage.new'
        ) | transloco
      "
      [closeLabel]="'healthSurveillance.common.close' | transloco"
      (closed)="draft.set(null)"
    >
      @if (draft(); as d) {
        <form class="flex flex-col gap-4" (submit)="$event.preventDefault(); save()" novalidate>
          @if (d.builtin) {
            <p class="text-ui text-fg">
              <span class="font-semibold">{{
                'healthSurveillance.exposures.' + d.key | transloco
              }}</span>
              <span class="block text-meta text-fg-muted">{{
                'healthSurveillance.exposuresPage.builtinHint' | transloco
              }}</span>
            </p>
          } @else {
            <app-form-field
              [label]="'healthSurveillance.exposuresPage.name' | transloco"
              inputId="hs-exp-name"
              [required]="true"
              [error]="errorKey('name') | transloco"
            >
              <input
                id="hs-exp-name"
                type="text"
                maxlength="200"
                required
                [value]="d.name"
                (input)="patch({ name: $any($event.target).value })"
                data-testid="hs-exp-name"
              />
            </app-form-field>
          }
          <app-form-field
            [label]="'healthSurveillance.fields.interval_months' | transloco"
            inputId="hs-exp-interval"
            [required]="true"
            [error]="errorKey('interval') | transloco"
          >
            <input
              id="hs-exp-interval"
              type="number"
              min="1"
              max="120"
              required
              [value]="d.interval"
              (input)="patch({ interval: $any($event.target).value })"
              data-testid="hs-exp-interval"
            />
          </app-form-field>
          <app-form-field
            [label]="'healthSurveillance.exposuresPage.legalRef' | transloco"
            inputId="hs-exp-legal"
            [hint]="'healthSurveillance.exposuresPage.legalRefHint' | transloco"
          >
            <input
              id="hs-exp-legal"
              type="text"
              maxlength="200"
              [value]="d.legalRef"
              (input)="patch({ legalRef: $any($event.target).value })"
            />
          </app-form-field>
          <fieldset>
            <legend class="mb-1.5 flex min-h-6 items-center text-ui font-semibold text-fg-muted">
              {{ 'healthSurveillance.fields.positions' | transloco }}
            </legend>
            @if (lookups.positions().length) {
              <div
                class="flex max-h-64 flex-col gap-1 overflow-y-auto rounded-tile border border-border p-2"
                data-testid="hs-exp-positions"
              >
                @for (p of lookups.positions(); track p.id) {
                  <label
                    class="inline-flex min-h-8 cursor-pointer items-center gap-2 text-ui text-fg"
                  >
                    <input
                      type="checkbox"
                      class="h-4 w-4 accent-[var(--accent)]"
                      [checked]="d.positionIds.includes(p.id)"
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
            <p class="mt-1.5 text-meta text-fg-muted">
              {{ 'healthSurveillance.exposuresPage.positionsHint' | transloco }}
            </p>
          </fieldset>
          @if (d.id) {
            <label
              class="flex min-h-10 cursor-pointer items-center gap-2 rounded-tile border border-border px-3 text-ui text-fg"
            >
              <input
                type="checkbox"
                class="h-4 w-4 accent-[var(--accent)]"
                [checked]="d.active"
                (change)="patch({ active: $any($event.target).checked })"
              />
              {{ 'healthSurveillance.exposuresPage.activeToggle' | transloco }}
            </label>
          }
          <div class="flex justify-end gap-2">
            <app-button variant="secondary" (click)="draft.set(null)">{{
              'healthSurveillance.common.cancel' | transloco
            }}</app-button>
            <app-button
              type="submit"
              [loading]="busy()"
              [disabled]="busy()"
              data-testid="hs-exp-save"
            >
              {{ 'healthSurveillance.common.save' | transloco }}
            </app-button>
          </div>
        </form>
      }
    </app-slide-over>
  `,
})
export class HsExposures {
  protected readonly store = inject(HsExposureStore);
  protected readonly lookups = inject(PeopleLookups);
  private readonly toasts = inject(NotificationService);

  protected readonly perms = injectHsPermissions();
  protected readonly nav = HS_NAV;
  protected readonly crumbs = [
    HS_PEOPLE_CRUMB,
    HS_ROOT_CRUMB,
    { labelKey: 'healthSurveillance.exposuresPage.title' },
  ];

  protected readonly draft = signal<Draft | null>(null);
  protected readonly tried = signal(false);
  protected readonly busy = signal(false);
  private readonly errors = computed(() => {
    const d = this.draft();
    return d ? exposureDraftErrors(d) : {};
  });

  constructor() {
    this.store.ensureLoaded(true);
    this.lookups.ensureLoaded();
  }

  protected errorKey(field: string): string {
    return (this.tried() && this.errors()[field]) || '';
  }

  protected openNew(): void {
    this.tried.set(false);
    this.draft.set({
      id: null,
      builtin: false,
      key: '',
      name: '',
      interval: '12',
      legalRef: '',
      active: true,
      positionIds: [],
    });
  }

  protected openEdit(e: ExposureType): void {
    this.tried.set(false);
    this.draft.set({
      id: e.id,
      builtin: e.builtin,
      key: e.key,
      name: e.name ?? '',
      interval: String(e.interval_months),
      legalRef: e.legal_ref ?? '',
      active: e.active,
      positionIds: e.position_ids,
    });
  }

  protected patch(change: Partial<Draft>): void {
    const d = this.draft();
    if (d) {
      this.draft.set({ ...d, ...change });
    }
  }

  protected togglePosition(id: string, on: boolean): void {
    const d = this.draft();
    if (!d) {
      return;
    }
    const rest = d.positionIds.filter((p) => p !== id);
    this.patch({ positionIds: on ? [...rest, id] : rest });
  }

  protected save(): void {
    this.tried.set(true);
    const d = this.draft();
    if (!d || Object.keys(this.errors()).length) {
      return;
    }
    const common = {
      interval_months: Number(d.interval),
      legal_ref: textOrNull(d.legalRef),
      position_ids: d.positionIds,
    };
    this.busy.set(true);
    const request = d.id
      ? this.store.update(d.id, {
          ...common,
          ...(d.builtin ? {} : { name: d.name.trim() }),
          active: d.active,
        })
      : this.store.create({ ...common, name: d.name.trim() });
    request.subscribe({
      next: () => {
        this.busy.set(false);
        this.draft.set(null);
        this.toasts.success('healthSurveillance.exposuresPage.saved');
      },
      error: (err) => {
        this.busy.set(false);
        this.toasts.error(hsErrorKey(err));
      },
    });
  }
}
