import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { Subscription } from 'rxjs';
import { providePageContext } from '../../../core/ai/page-context';
import { LanguageService } from '../../../core/i18n/language.service';
import { NotificationService } from '../../../core/notifications/notification.service';
import { SelectedOrgService } from '../../../core/org/selected-org.service';
import { EntityChip } from '../../../shared/kit/entity-chip';
import {
  RecordDetailLayout,
  RecordMissingItem,
  RecordTab,
} from '../../../shared/kit/record-detail-layout';
import {
  RecordDetails,
  RecordLead,
  RecordMeta,
  RecordStatusLine,
} from '../../../shared/kit/record-sections';
import { LocalDatePipe, LocalDayPipe } from '../../../shared/locale/locale-pipes';
import { EntityTasks } from '../../../shared/tasks/entity-tasks';
import { Badge } from '../../../shared/ui/badge/badge';
import { Button } from '../../../shared/ui/button/button';
import { Card } from '../../../shared/ui/card/card';
import { ConfirmDialog } from '../../../shared/ui/confirm-dialog/confirm-dialog';
import { ErrorState } from '../../../shared/ui/error-state/error-state';
import { FieldItem } from '../../../shared/ui/field-list/field-list';
import { Icon } from '../../../shared/ui/icon/icon';
import { LoadingState } from '../../../shared/ui/loading-state/loading-state';
import { MenuItem } from '../../../shared/ui/overflow-menu/overflow-menu';
import { StatusBadge } from '../../../shared/ui/status-badge/status-badge';
import { AskPanelService } from '../../ask/ask-panel.service';
import { LinkedRef } from '../data/hse.models';
import { HSE_MODULE, HSE_ROOT_CRUMB, injectHsePermissions } from '../shared/hse-shared';
import {
  CHEMICALS_CRUMB,
  CHEMICALS_ENTITY,
  CHEMICALS_LINK,
  chemicalStatusValue,
  localized,
  sdsTone,
} from './chemicals-format';
import { ChemicalsApi, chemicalErrorKey } from './data/chemicals-api';
import { Chemical, ChemicalCatalogue, ChemicalStatus } from './data/chemicals.models';
import { GhsBadge } from './ui/ghs-badge';

const TABS: readonly RecordTab[] = [
  'details',
  'attachments',
  'tasks',
  'related',
  'comments',
  'history',
];

/** The "how are we doing" sentence of a chemical (status line in Hovedinformasjon). */
export function chemicalStatusLine(c: Chemical): {
  key: string;
  tone: 'pass' | 'warn' | 'fail' | 'neutral';
} {
  if (c.status === 'phased_out') {
    return { key: 'chemicals.statusLine.phased_out', tone: 'neutral' };
  }
  if (c.sds_status === 'missing' || c.sds_status === 'outdated') {
    return { key: `chemicals.statusLine.sds_${c.sds_status}`, tone: 'warn' };
  }
  if (c.sds_status === 'due_soon') {
    return { key: 'chemicals.statusLine.sds_due_soon', tone: 'warn' };
  }
  return { key: 'chemicals.statusLine.ok', tone: 'pass' };
}

/** What the chemical needs now ("Oppfølging"). */
export function chemicalMissing(
  c: Chemical,
  opts: { canWrite: boolean; editLink: readonly unknown[]; attachLink: readonly unknown[] },
): RecordMissingItem[] {
  if (c.status === 'phased_out') {
    return [];
  }
  const items: RecordMissingItem[] = [];
  if (c.sds_file_count === 0) {
    items.push({
      key: 'sds_file',
      labelKey: 'chemicals.missing.sdsFile',
      link: opts.attachLink,
      queryParams: { tab: 'attachments' },
    });
  }
  if (!opts.canWrite) {
    return items;
  }
  if (!c.sds_date || c.sds_status === 'outdated') {
    items.push({ key: 'sds_date', labelKey: 'chemicals.missing.sdsDate', link: opts.editLink });
  }
  if (c.hazardous && !c.exposure_score) {
    items.push({ key: 'exposure', labelKey: 'chemicals.missing.exposure', link: opts.editLink });
  }
  if (c.hazardous && !c.substitution_assessed) {
    items.push({
      key: 'substitution',
      labelKey: 'chemicals.missing.substitution',
      link: opts.editLink,
    });
  }
  if (!c.responsible) {
    items.push({
      key: 'responsible',
      labelKey: 'chemicals.missing.responsible',
      link: opts.editLink,
    });
  }
  return items;
}

/**
 * `/hse/chemicals/:id`: one chemical on the detail-page anatomy (docs/ux-guide.md
 * §2.7). Header: code, the SDS chip and status; Edit as primary, phase out / back
 * in use and Delete (hse:manage) under "Mer". Hovedinformasjon: the SDS state, the
 * pictograms and signal word, where it is used and the exposure level. Details:
 * product, hazard labelling (H / P statements with their texts), safety data sheet
 * (with a call to upload it as an attachment), exposure and measures,
 * substitution. The SDS file is a normal attachment (Vedlegg tab).
 */
@Component({
  selector: 'app-chemical-detail',
  imports: [
    RouterLink,
    TranslocoPipe,
    LocalDatePipe,
    LocalDayPipe,
    Badge,
    Button,
    Card,
    ConfirmDialog,
    EntityChip,
    EntityTasks,
    ErrorState,
    FieldItem,
    GhsBadge,
    Icon,
    LoadingState,
    MenuItem,
    RecordDetailLayout,
    RecordDetails,
    RecordLead,
    RecordMeta,
    RecordStatusLine,
    StatusBadge,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (state()) {
      @case ('loading') {
        <div class="mx-auto max-w-[1180px] px-4 pt-7 sm:px-8">
          <app-loading-state [rows]="6" />
        </div>
      }
      @case ('error') {
        <div class="mx-auto max-w-[1180px] px-4 pt-7 sm:px-8">
          <app-error-state
            titleKey="hse.common.notFoundTitle"
            bodyKey="hse.common.notFound"
            (retry)="reload()"
          />
          <p class="mt-3 text-center">
            <a [routerLink]="link" class="text-ui font-semibold text-accent hover:underline">{{
              'chemicals.list.back' | transloco
            }}</a>
          </p>
        </div>
      }
      @case ('ready') {
        @if (chemical(); as c) {
          <app-record-detail-layout
            [anatomy]="true"
            entityType="chemical"
            [entityId]="c.id"
            [title]="c.name"
            [breadcrumbs]="breadcrumbs()"
            [tabs]="tabs"
            [counts]="{ attachments: c.sds_file_count }"
            [canEdit]="perms.write()"
            [missing]="missing()"
          >
            <ng-container ngProjectAs="[meta]">
              <span class="font-mono">{{ c.code }}</span>
              <span aria-hidden="true">·</span>
              <span>{{ 'modules.entities.chemical' | transloco }}</span>
              <span aria-hidden="true">·</span>
              <app-status-badge
                meaning="lifecycle"
                [value]="statusValue(c.status)"
                [labelKey]="'chemicals.status.' + c.status"
              />
              <app-badge [tone]="sdsTone(c.sds_status)" data-testid="chemical-sds-chip">{{
                'chemicals.sdsChip.' + c.sds_status | transloco
              }}</app-badge>
            </ng-container>

            @if (perms.write()) {
              <app-button primary (click)="edit()" data-testid="chemical-edit">
                {{ 'chemicals.actions.edit' | transloco }}
              </app-button>
            }
            @if (perms.write()) {
              <button
                appMenuItem
                overflow
                type="button"
                [disabled]="busy()"
                (click)="setStatus(c.status === 'in_use' ? 'phased_out' : 'in_use')"
                data-testid="chemical-toggle-status"
              >
                {{
                  (c.status === 'in_use'
                    ? 'chemicals.actions.phaseOut'
                    : 'chemicals.actions.reinstate'
                  ) | transloco
                }}
              </button>
            }
            @if (perms.manage()) {
              <button
                appMenuItem
                overflow
                type="button"
                [danger]="true"
                [disabled]="busy()"
                (click)="deleteOpen.set(true)"
                data-testid="chemical-delete"
              >
                {{ 'hse.common.delete' | transloco }}
              </button>
            }

            <button appMenuItem ask type="button" (click)="askAi('summarise')">
              <app-icon name="spark" [size]="15" />
              {{ 'hse.common.summarise' | transloco }}
            </button>
            <button appMenuItem ask type="button" (click)="askAi('measures')">
              <app-icon name="spark" [size]="15" />
              {{ 'chemicals.ai.askMeasures' | transloco }}
            </button>

            <app-record-lead record-lead [fillLink]="perms.write() ? editLink() : null">
              @let line = statusLine();
              <app-record-status-line status [tone]="line.tone">
                {{ line.key | transloco }}
              </app-record-status-line>
              <app-field-item size="lead" labelKey="chemicals.lead.hazard">
                @if (c.pictograms.length || c.signal_word) {
                  <span class="flex flex-wrap items-center gap-1.5">
                    @for (p of c.pictograms; track p) {
                      <app-ghs-badge [code]="p" size="lg" [label]="pictogramName(p)" />
                    }
                    @if (c.signal_word) {
                      <span class="ml-1 font-bold uppercase">{{
                        'chemicals.signalWord.' + c.signal_word | transloco
                      }}</span>
                    }
                  </span>
                } @else if (!c.hazardous) {
                  {{ 'chemicals.detail.notHazardous' | transloco }}
                }
              </app-field-item>
              <app-field-item size="lead" labelKey="chemicals.lead.where" [value]="where()" />
              <app-field-item size="lead" labelKey="chemicals.lead.exposure">
                @if (c.exposure_level; as level) {
                  <span class="flex flex-wrap items-center gap-2">
                    <app-status-badge
                      meaning="severity"
                      [value]="level"
                      [labelKey]="'chemicals.exposureLevel.' + level"
                    />
                    <span class="text-ui font-normal text-fg-muted">{{
                      'chemicals.detail.scoreOf'
                        | transloco
                          : {
                              score: c.exposure_score,
                              l: c.exposure_likelihood,
                              c: c.exposure_consequence,
                            }
                    }}</span>
                  </span>
                }
              </app-field-item>
            </app-record-lead>

            <div class="flex flex-col gap-6">
              <app-card data-testid="chemical-sds-card">
                <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 class="font-display text-card font-bold text-fg">
                    {{ 'chemicals.detail.sdsTitle' | transloco }}
                  </h2>
                  <app-badge [tone]="sdsTone(c.sds_status)">{{
                    'chemicals.sdsStatus.' + c.sds_status | transloco
                  }}</app-badge>
                </div>
                <dl class="grid grid-cols-1 gap-x-4 gap-y-3 text-ui sm:grid-cols-3">
                  <div>
                    <dt class="text-meta font-semibold text-fg-muted">
                      {{ 'chemicals.fields.sds_date' | transloco }}
                    </dt>
                    <dd class="text-fg">
                      {{
                        c.sds_date
                          ? (c.sds_date | localDay)
                          : ('chemicals.detail.notSet' | transloco)
                      }}
                    </dd>
                  </div>
                  <div>
                    <dt class="text-meta font-semibold text-fg-muted">
                      {{ 'chemicals.fields.sds_revision_due' | transloco }}
                    </dt>
                    <dd [class]="c.sds_status === 'outdated' ? 'text-fail' : 'text-fg'">
                      {{
                        c.sds_revision_due
                          ? (c.sds_revision_due | localDay)
                          : ('chemicals.detail.notSet' | transloco)
                      }}
                    </dd>
                  </div>
                  <div>
                    <dt class="text-meta font-semibold text-fg-muted">
                      {{ 'chemicals.detail.sdsFiles' | transloco }}
                    </dt>
                    <dd class="text-fg">
                      {{ 'chemicals.detail.fileCount' | transloco: { count: c.sds_file_count } }}
                    </dd>
                  </div>
                </dl>
                @if (c.sds_file_count === 0) {
                  <div
                    class="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-tile border border-fail/30 bg-fail-soft px-3 py-2.5"
                    role="status"
                    data-testid="chemical-sds-upload"
                  >
                    <span class="flex items-start gap-2 text-ui text-fg">
                      <app-icon name="alert" [size]="15" class="mt-0.5 flex-none text-fail" />
                      {{ 'chemicals.detail.uploadSds' | transloco }}
                    </span>
                    <a
                      [routerLink]="[link, c.id]"
                      [queryParams]="{ tab: 'attachments' }"
                      class="inline-flex h-9 items-center gap-1.5 rounded-tile bg-accent px-3 text-ui font-semibold text-white hover:bg-accent-2"
                    >
                      <app-icon name="upload" [size]="14" />
                      {{ 'chemicals.detail.uploadSdsAction' | transloco }}
                    </a>
                  </div>
                }
              </app-card>

              <app-record-details
                [columns]="2"
                titleKey="chemicals.detail.productTitle"
                [fillLink]="perms.write() ? editLink() : null"
              >
                <app-field-item labelKey="chemicals.fields.producer" [value]="c.producer" />
                <app-field-item labelKey="chemicals.fields.supplier">
                  @if (c.supplier; as s) {
                    <app-entity-chip [ref]="chipOf('supplier', s)" />
                  }
                </app-field-item>
                <app-field-item labelKey="chemicals.fields.cas_number" [value]="c.cas_number" />
                <app-field-item labelKey="chemicals.fields.location" [value]="c.location" />
                <app-field-item labelKey="hse.common.department" [value]="c.department?.name" />
                <app-field-item labelKey="chemicals.fields.quantity" [value]="quantity()" />
                <app-field-item
                  labelKey="chemicals.fields.use_description"
                  [value]="c.use_description"
                  [wide]="true"
                  [multiline]="true"
                />
              </app-record-details>

              <app-record-details
                [columns]="1"
                titleKey="chemicals.detail.hazardTitle"
                [fillLink]="perms.write() ? editLink() : null"
              >
                <app-field-item labelKey="chemicals.fields.signal_word">
                  @if (c.signal_word) {
                    {{ 'chemicals.signalWord.' + c.signal_word | transloco }}
                  }
                </app-field-item>
                <app-field-item labelKey="chemicals.fields.pictograms">
                  @if (c.pictograms.length) {
                    <ul class="flex flex-col gap-1.5">
                      @for (p of c.pictograms; track p) {
                        <li class="flex items-center gap-2">
                          <app-ghs-badge [code]="p" [label]="pictogramName(p)" />
                          <span>{{ pictogramName(p) || p }}</span>
                        </li>
                      }
                    </ul>
                  }
                </app-field-item>
                <app-field-item labelKey="chemicals.fields.hazard_statements">
                  @if (c.hazard_statements.length) {
                    <ul class="flex flex-col gap-1" data-testid="chemical-h">
                      @for (code of c.hazard_statements; track code) {
                        <li>
                          <span class="font-mono font-bold">{{ code }}</span>
                          {{ statementText('h', code) }}
                        </li>
                      }
                    </ul>
                  }
                </app-field-item>
                <app-field-item labelKey="chemicals.fields.precautionary_statements">
                  @if (c.precautionary_statements.length) {
                    <ul class="flex flex-col gap-1" data-testid="chemical-p">
                      @for (code of c.precautionary_statements; track code) {
                        <li>
                          <span class="font-mono font-bold">{{ code }}</span>
                          {{ statementText('p', code) }}
                        </li>
                      }
                    </ul>
                  }
                </app-field-item>
              </app-record-details>

              <app-record-details
                [columns]="2"
                titleKey="chemicals.detail.exposureTitle"
                [fillLink]="perms.write() ? editLink() : null"
              >
                <app-field-item labelKey="chemicals.fields.exposure_likelihood">
                  @if (c.exposure_likelihood) {
                    {{
                      'chemicals.likelihood.' + c.exposure_likelihood
                        | transloco: { n: c.exposure_likelihood }
                    }}
                  }
                </app-field-item>
                <app-field-item labelKey="chemicals.fields.exposure_consequence">
                  @if (c.exposure_consequence) {
                    {{
                      'chemicals.consequence.' + c.exposure_consequence
                        | transloco: { n: c.exposure_consequence }
                    }}
                  }
                </app-field-item>
                <app-field-item
                  labelKey="chemicals.fields.exposure_measures"
                  [value]="c.exposure_measures"
                  [wide]="true"
                  [multiline]="true"
                />
                <app-field-item labelKey="chemicals.fields.risk">
                  @if (c.risk; as r) {
                    <app-entity-chip [ref]="chipOf('risk', r)" />
                  }
                </app-field-item>
                <app-field-item labelKey="chemicals.fields.required_ppe" [value]="requiredPpe()" />
                <app-field-item labelKey="chemicals.fields.ppe_items" [wide]="true">
                  @if (c.ppe_items.length) {
                    <span class="flex flex-wrap gap-1.5">
                      @for (p of c.ppe_items; track p.id) {
                        <app-entity-chip [ref]="chipOf('ppe_item', p)" />
                      }
                    </span>
                  }
                </app-field-item>
              </app-record-details>

              <app-record-details
                [columns]="1"
                titleKey="chemicals.detail.substitutionTitle"
                [fillLink]="perms.write() ? editLink() : null"
              >
                <app-field-item labelKey="chemicals.detail.substitutionAssessed" [keepEmpty]="true">
                  {{
                    (c.substitution_assessed ? 'chemicals.detail.yes' : 'chemicals.detail.no')
                      | transloco
                  }}
                </app-field-item>
                <app-field-item
                  labelKey="chemicals.fields.substitution_note"
                  [value]="c.substitution_note"
                  [multiline]="true"
                />
                <app-field-item
                  labelKey="chemicals.fields.notes"
                  [value]="c.notes"
                  [multiline]="true"
                />
              </app-record-details>
            </div>

            <div tasks>
              <app-entity-tasks
                entityType="chemical"
                [entityId]="c.id"
                [canCreate]="perms.write()"
                [entityLabel]="c.code + ' ' + c.name"
              />
            </div>

            <app-record-meta follow-up-meta>
              <app-field-item
                layout="inline"
                labelKey="chemicals.fields.responsible"
                [value]="c.responsible?.name"
              />
              @if (c.phased_out_at) {
                <app-field-item
                  layout="inline"
                  labelKey="chemicals.fields.phased_out_at"
                  [value]="c.phased_out_at | localDay"
                />
              }
              <app-field-item layout="inline" labelKey="hse.common.createdBy">
                {{
                  'hse.common.byOn'
                    | transloco
                      : {
                          name: c.created_by?.name || ('hse.common.unknown' | transloco),
                          date: (c.created_at | localDay),
                        }
                }}
              </app-field-item>
              <app-field-item
                layout="inline"
                labelKey="hse.common.updated"
                [value]="c.updated_at | localDate"
              />
            </app-record-meta>
          </app-record-detail-layout>

          <app-confirm-dialog
            [open]="deleteOpen()"
            [title]="'chemicals.deleteTitle' | transloco"
            [message]="'chemicals.deleteMessage' | transloco: { code: c.code, name: c.name }"
            [confirmLabel]="'hse.common.delete' | transloco"
            [cancelLabel]="'hse.common.cancel' | transloco"
            [busy]="busy()"
            (confirmed)="remove()"
            (cancelled)="deleteOpen.set(false)"
          />
        }
      }
    }
  `,
})
export class ChemicalDetail {
  private readonly api = inject(ChemicalsApi);
  private readonly selectedOrg = inject(SelectedOrgService);
  private readonly router = inject(Router);
  private readonly notifications = inject(NotificationService);
  private readonly language = inject(LanguageService);
  private readonly ask = inject(AskPanelService);

  /** Route param (component input binding). */
  readonly id = input.required<string>();

  protected readonly perms = injectHsePermissions();
  protected readonly tabs = TABS;
  protected readonly link = CHEMICALS_LINK;
  protected readonly statusValue = chemicalStatusValue;
  protected readonly sdsTone = sdsTone;

  protected readonly chemical = signal<Chemical | null>(null);
  protected readonly catalogue = signal<ChemicalCatalogue | null>(null);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly busy = signal(false);
  protected readonly deleteOpen = signal(false);

  protected readonly breadcrumbs = computed(() => [
    HSE_ROOT_CRUMB,
    CHEMICALS_CRUMB,
    { label: this.chemical()?.code ?? '' },
  ]);
  protected readonly editLink = computed<readonly unknown[]>(() => [
    CHEMICALS_LINK,
    this.id(),
    'edit',
  ]);
  protected readonly statusLine = computed(() => {
    const c = this.chemical();
    return c ? chemicalStatusLine(c) : { key: 'chemicals.statusLine.ok', tone: 'neutral' as const };
  });
  protected readonly missing = computed<readonly RecordMissingItem[]>(() => {
    const c = this.chemical();
    return c
      ? chemicalMissing(c, {
          canWrite: this.perms.write(),
          editLink: this.editLink(),
          attachLink: [CHEMICALS_LINK, c.id],
        })
      : [];
  });
  /** "Lager B · Produksjon". */
  protected readonly where = computed(() => {
    const c = this.chemical();
    return c ? [c.location, c.department?.name].filter(Boolean).join(' · ') || null : null;
  });
  protected readonly quantity = computed(() => {
    const c = this.chemical();
    if (!c) {
      return null;
    }
    const parts = [
      c.quantity_class
        ? this.language.translate(`chemicals.quantityClass.${c.quantity_class}`)
        : '',
      c.quantity_note ?? '',
    ].filter(Boolean);
    return parts.join(' · ') || null;
  });
  protected readonly requiredPpe = computed(() => {
    const list = this.chemical()?.required_ppe ?? [];
    return list.map((k) => this.language.translate(`hse.ppeCategory.${k}`)).join(', ') || null;
  });

  private request = new Subscription();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.request.unsubscribe());
    providePageContext(() => ({
      module: HSE_MODULE,
      entityType: CHEMICALS_ENTITY,
      entityId: this.id(),
      view: 'detail',
      title: this.chemical()?.name ?? null,
    }));
    effect(() => {
      const orgId = this.selectedOrg.currentOrgId();
      const id = this.id();
      untracked(() => this.load(orgId, id));
    });
  }

  private load(orgId: string | null, id: string): void {
    this.request.unsubscribe();
    if (!orgId || !id) {
      return;
    }
    if (this.chemical()?.id !== id) {
      this.chemical.set(null);
      this.state.set('loading');
    }
    this.request = this.api.get(orgId, id).subscribe({
      next: (c) => {
        this.chemical.set(c);
        this.state.set('ready');
      },
      error: () => this.state.set('error'),
    });
    this.request.add(
      this.api.catalogue(orgId).subscribe({
        next: (c) => this.catalogue.set(c),
        error: () => this.catalogue.set(null),
      }),
    );
  }

  protected reload(): void {
    this.load(this.selectedOrg.currentOrgId(), this.id());
  }

  protected pictogramName(code: string): string {
    const p = this.catalogue()?.pictograms.find((x) => x.code === code);
    return p ? localized(p.label, this.language.active()) : '';
  }

  protected statementText(kind: 'h' | 'p', code: string): string {
    const cat = this.catalogue();
    const list = kind === 'h' ? cat?.hazard_statements : cat?.precautionary_statements;
    return localized(list?.find((s) => s.code === code)?.text, this.language.active());
  }

  protected chipOf(type: string, ref: LinkedRef) {
    return {
      entity_type: type,
      entity_id: ref.id,
      title: ref.title ?? ref.code ?? '',
      code: ref.code,
      url: ref.url,
    };
  }

  protected edit(): void {
    void this.router.navigate(this.editLink());
  }

  protected askAi(kind: 'summarise' | 'measures'): void {
    const c = this.chemical();
    if (!c) {
      return;
    }
    const key =
      kind === 'measures' ? 'chemicals.ai.measuresPrompt' : 'chemicals.ai.summarisePrompt';
    this.ask.askAbout(this.language.translate(key, { code: c.code, name: c.name }));
  }

  protected setStatus(status: ChemicalStatus): void {
    const orgId = this.selectedOrg.currentOrgId();
    const c = this.chemical();
    if (!orgId || !c || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.api.update(orgId, c.id, { status }).subscribe({
      next: (updated) => {
        this.busy.set(false);
        this.chemical.set(updated);
        this.notifications.success(
          status === 'phased_out' ? 'chemicals.done.phasedOut' : 'chemicals.done.reinstated',
          { code: updated.code },
        );
      },
      error: (error: unknown) => this.fail(error),
    });
  }

  protected remove(): void {
    const orgId = this.selectedOrg.currentOrgId();
    const c = this.chemical();
    if (!orgId || !c || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.api.delete(orgId, c.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.deleteOpen.set(false);
        this.notifications.success('hse.common.deleted', { code: c.code });
        void this.router.navigate([CHEMICALS_LINK]);
      },
      error: (error: unknown) => {
        this.deleteOpen.set(false);
        this.fail(error);
      },
    });
  }

  private fail(error: unknown): void {
    this.busy.set(false);
    this.notifications.error(chemicalErrorKey(error));
  }
}
