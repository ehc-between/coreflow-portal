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
import { OutputsPanel } from '../../../shared/outputs';
import { EntityTasks } from '../../../shared/tasks/entity-tasks';
import { Button } from '../../../shared/ui/button/button';
import { ConfirmDialog } from '../../../shared/ui/confirm-dialog/confirm-dialog';
import { ErrorState } from '../../../shared/ui/error-state/error-state';
import { FieldItem } from '../../../shared/ui/field-list/field-list';
import { Icon } from '../../../shared/ui/icon/icon';
import { LoadingState } from '../../../shared/ui/loading-state/loading-state';
import { MenuItem } from '../../../shared/ui/overflow-menu/overflow-menu';
import { StatusBadge } from '../../../shared/ui/status-badge/status-badge';
import { AskPanelService } from '../../ask/ask-panel.service';
import { LinkedRef } from '../../hse/data/hse.models';
import { injectHsePermissions } from '../../hse/shared/hse-shared';
import { WorkEnvironmentApi, workEnvErrorKey } from './data/work-environment-api';
import {
  WE_ENTITY,
  WE_MODULE,
  WE_PEOPLE_CRUMB,
  WE_ROOT,
  WE_ROOT_CRUMB,
  surveyStatusLine,
  surveyStatusValue,
  todayIso,
} from './data/work-environment-format';
import { CatalogueFactor, SurveyStatus, WorkEnvSurvey } from './data/work-environment.models';
import { WeFactorMatrix } from './we-factor-matrix';

const TABS: readonly RecordTab[] = [
  'details',
  'tasks',
  'related',
  'comments',
  'attachments',
  'history',
];

/** What the round needs now ("Oppfølging"). */
export function surveyMissing(
  s: WorkEnvSurvey,
  opts: { canWrite: boolean; editLink: readonly unknown[] },
): RecordMissingItem[] {
  const items: RecordMissingItem[] = [];
  if (!opts.canWrite) {
    return items;
  }
  if (s.safety_rep_involved !== true) {
    items.push({
      key: 'safety_rep',
      labelKey: 'workEnvironment.missing.safetyRep',
      link: opts.editLink,
    });
  }
  if (!s.responsible) {
    items.push({
      key: 'responsible',
      labelKey: 'workEnvironment.missing.responsible',
      link: opts.editLink,
    });
  }
  if (!s.period_start) {
    items.push({ key: 'period', labelKey: 'workEnvironment.missing.period', link: opts.editLink });
  }
  if (s.findings_without_action > 0) {
    items.push({
      key: 'without_action',
      labelKey: 'workEnvironment.missing.findingsWithoutAction',
      params: { count: s.findings_without_action },
    });
  }
  if (s.status !== 'planned' && s.counts.not_assessed > 0) {
    items.push({
      key: 'not_assessed',
      labelKey: 'workEnvironment.missing.notAssessed',
      params: { count: s.counts.not_assessed },
    });
  }
  if (s.status === 'completed' && !s.summary) {
    items.push({
      key: 'summary',
      labelKey: 'workEnvironment.missing.summary',
      link: opts.editLink,
    });
  }
  return items;
}

/**
 * `/people/work-environment/:id`: one mapping round on the detail-page anatomy
 * (docs/ux-guide.md §2.7). Header: code, type and status; Edit as primary, the next
 * lifecycle step (start / complete / reopen) and Delete (hse:manage) under "Mer".
 * Hovedinformasjon: the status sentence, what and when, the safety representative,
 * the findings and the summary. Below: the factor matrix by category (with "Bare
 * avvik" and inline assessment), the remaining details and the survey report
 * (outputs). Follow-up actions are tasks on the round (Oppgaver).
 */
@Component({
  selector: 'app-we-detail',
  imports: [
    RouterLink,
    TranslocoPipe,
    LocalDatePipe,
    LocalDayPipe,
    Button,
    ConfirmDialog,
    EntityChip,
    EntityTasks,
    ErrorState,
    FieldItem,
    Icon,
    LoadingState,
    MenuItem,
    OutputsPanel,
    RecordDetailLayout,
    RecordDetails,
    RecordLead,
    RecordMeta,
    RecordStatusLine,
    StatusBadge,
    WeFactorMatrix,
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
            <a [routerLink]="root" class="text-ui font-semibold text-accent hover:underline">{{
              'workEnvironment.list.back' | transloco
            }}</a>
          </p>
        </div>
      }
      @case ('ready') {
        @if (survey(); as s) {
          <app-record-detail-layout
            [anatomy]="true"
            entityType="work_environment_survey"
            [entityId]="s.id"
            [title]="s.title"
            [breadcrumbs]="breadcrumbs()"
            [tabs]="tabs"
            [canEdit]="perms.write()"
            [missing]="missing()"
          >
            <ng-container ngProjectAs="[meta]">
              <span class="font-mono">{{ s.code }}</span>
              <span aria-hidden="true">·</span>
              <span>{{ 'workEnvironment.entity' | transloco }}</span>
              <span aria-hidden="true">·</span>
              <app-status-badge
                meaning="lifecycle"
                [value]="statusValue(s.status)"
                [labelKey]="'workEnvironment.status.' + s.status"
              />
            </ng-container>

            @if (perms.write()) {
              <app-button primary (click)="edit()" data-testid="we-edit">
                {{ 'workEnvironment.actions.edit' | transloco }}
              </app-button>
            }
            @if (perms.write() && s.status === 'planned') {
              <button
                appMenuItem
                overflow
                type="button"
                [disabled]="busy()"
                (click)="setStatus('in_progress')"
                data-testid="we-start"
              >
                {{ 'workEnvironment.actions.start' | transloco }}
              </button>
            }
            @if (perms.write() && s.status !== 'completed') {
              <button
                appMenuItem
                overflow
                type="button"
                [disabled]="busy()"
                (click)="setStatus('completed')"
                data-testid="we-complete"
              >
                {{ 'workEnvironment.actions.complete' | transloco }}
              </button>
            } @else if (perms.write()) {
              <button
                appMenuItem
                overflow
                type="button"
                [disabled]="busy()"
                (click)="setStatus('in_progress')"
                data-testid="we-reopen"
              >
                {{ 'workEnvironment.actions.reopen' | transloco }}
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
                data-testid="we-delete"
              >
                {{ 'workEnvironment.actions.delete' | transloco }}
              </button>
            }

            <button appMenuItem ask type="button" (click)="askAi('summarise')">
              <app-icon name="spark" [size]="15" />
              {{ 'workEnvironment.ai.summarise' | transloco }}
            </button>
            <button appMenuItem ask type="button" (click)="askAi('measures')">
              <app-icon name="spark" [size]="15" />
              {{ 'workEnvironment.ai.measures' | transloco }}
            </button>

            <app-record-lead record-lead [fillLink]="perms.write() ? editLink() : null">
              @let line = statusLine();
              <app-record-status-line status [tone]="line.tone">
                {{ line.key | transloco }}
              </app-record-status-line>
              <app-field-item
                size="lead"
                labelKey="workEnvironment.lead.scope"
                [value]="scopeText()"
              />
              <app-field-item size="lead" labelKey="workEnvironment.lead.safetyRep">
                @if (s.safety_rep_involved === true) {
                  {{
                    s.safety_rep
                      ? ('workEnvironment.detail.safetyRepYesNamed'
                        | transloco: { name: s.safety_rep.name })
                      : ('workEnvironment.detail.safetyRepYes' | transloco)
                  }}
                } @else if (s.safety_rep_involved === false) {
                  <span class="text-warn-ink">{{
                    'workEnvironment.detail.safetyRepNo' | transloco
                  }}</span>
                }
              </app-field-item>
              <app-field-item size="lead" labelKey="workEnvironment.lead.findings">
                @if (s.factor_count) {
                  {{
                    'workEnvironment.detail.findingsLine'
                      | transloco
                        : { mustFix: s.counts.must_fix, improve: s.counts.improve, ok: s.counts.ok }
                  }}
                }
              </app-field-item>
              <app-field-item
                size="lead"
                labelKey="workEnvironment.lead.summary"
                [value]="s.summary"
                [multiline]="true"
              />
            </app-record-lead>

            <div class="flex flex-col gap-6">
              <app-we-factor-matrix
                [survey]="s"
                [catalogue]="catalogue()"
                [canWrite]="perms.write()"
                (changed)="reload()"
              />

              <app-record-details [columns]="2" [fillLink]="perms.write() ? editLink() : null">
                <app-field-item labelKey="workEnvironment.fields.methods" [value]="methodsText()" />
                <app-field-item
                  labelKey="workEnvironment.fields.participants"
                  [value]="participantsText()"
                />
                <app-field-item labelKey="workEnvironment.fields.feedback_survey">
                  @if (s.feedback_survey; as fs) {
                    <app-entity-chip [ref]="chipOf('survey', fs)" />
                  }
                </app-field-item>
                <app-field-item
                  labelKey="workEnvironment.fields.interval_months"
                  [value]="s.interval_months ? '' + s.interval_months : null"
                />
              </app-record-details>

              <section data-testid="we-documents">
                <h2 class="font-display text-card font-bold text-fg">
                  {{ 'workEnvironment.detail.documentsTitle' | transloco }}
                </h2>
                <p class="mt-0.5 mb-3 text-ui text-fg-muted">
                  {{ 'workEnvironment.detail.documentsHint' | transloco }}
                </p>
                <app-outputs-panel entityType="work_environment_survey" [entityId]="s.id" />
              </section>
            </div>

            <div tasks>
              <app-entity-tasks
                entityType="work_environment_survey"
                [entityId]="s.id"
                [canCreate]="perms.write()"
                [entityLabel]="s.code + ' ' + s.title"
              />
            </div>

            <app-record-meta follow-up-meta>
              <app-field-item
                layout="inline"
                labelKey="workEnvironment.fields.responsible"
                [value]="s.responsible?.name"
              />
              @if (s.completed_on) {
                <app-field-item
                  layout="inline"
                  labelKey="workEnvironment.fields.completed_on"
                  [value]="s.completed_on | localDay"
                />
              }
              <app-field-item
                layout="inline"
                labelKey="workEnvironment.fields.next_due_on"
                [keepEmpty]="true"
                emptyKey="kit.detail.meta.notPlanned"
                [value]="s.next_due_on ? (s.next_due_on | localDay) : null"
              />
              <app-field-item
                layout="inline"
                labelKey="hse.common.updated"
                [value]="s.updated_at | localDate"
              />
            </app-record-meta>
          </app-record-detail-layout>

          <app-confirm-dialog
            [open]="deleteOpen()"
            [title]="'workEnvironment.deleteTitle' | transloco"
            [message]="
              'workEnvironment.deleteMessage' | transloco: { code: s.code, title: s.title }
            "
            [confirmLabel]="'workEnvironment.actions.delete' | transloco"
            [cancelLabel]="'workEnvironment.detail.cancel' | transloco"
            [busy]="busy()"
            (confirmed)="remove()"
            (cancelled)="deleteOpen.set(false)"
          />
        }
      }
    }
  `,
})
export class WeDetail {
  private readonly api = inject(WorkEnvironmentApi);
  private readonly selectedOrg = inject(SelectedOrgService);
  private readonly router = inject(Router);
  private readonly notifications = inject(NotificationService);
  private readonly language = inject(LanguageService);
  private readonly ask = inject(AskPanelService);
  private readonly day = new LocalDayPipe();

  /** Route param (component input binding). */
  readonly id = input.required<string>();

  protected readonly perms = injectHsePermissions();
  protected readonly tabs = TABS;
  protected readonly root = WE_ROOT;
  protected readonly statusValue = surveyStatusValue;

  protected readonly survey = signal<WorkEnvSurvey | null>(null);
  protected readonly catalogue = signal<readonly CatalogueFactor[]>([]);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly busy = signal(false);
  protected readonly deleteOpen = signal(false);

  protected readonly breadcrumbs = computed(() => [
    WE_PEOPLE_CRUMB,
    WE_ROOT_CRUMB,
    { label: this.survey()?.code ?? '' },
  ]);
  protected readonly editLink = computed<readonly unknown[]>(() => [WE_ROOT, this.id(), 'edit']);
  protected readonly statusLine = computed(() => {
    const s = this.survey();
    return s
      ? surveyStatusLine(s)
      : { key: 'workEnvironment.statusLine.planned', tone: 'neutral' as const };
  });
  protected readonly missing = computed<readonly RecordMissingItem[]>(() => {
    const s = this.survey();
    return s ? surveyMissing(s, { canWrite: this.perms.write(), editLink: this.editLink() }) : [];
  });
  /** "Verksted · 01.03.2026–31.03.2026". */
  protected readonly scopeText = computed(() => {
    const s = this.survey();
    if (!s) {
      return null;
    }
    const t = (k: string) => this.language.translate(k);
    const where =
      s.scope === 'department'
        ? `${t('workEnvironment.scope.department')}: ${s.department?.name ?? ''}`
        : s.scope === 'location'
          ? `${t('workEnvironment.scope.location')}: ${s.location ?? ''}`
          : s.scope === 'position'
            ? `${t('workEnvironment.scope.position')}: ${s.position?.title ?? ''}`
            : t('workEnvironment.scope.org');
    const period = [s.period_start, s.period_end]
      .filter((d): d is string => !!d)
      .map((d) => this.day.transform(d))
      .join('–');
    return [where, period].filter(Boolean).join(' · ');
  });
  protected readonly methodsText = computed(() => {
    const list = this.survey()?.methods ?? [];
    return (
      list.map((m) => this.language.translate(`workEnvironment.methods.${m}`)).join(', ') || null
    );
  });
  protected readonly participantsText = computed(() => {
    const s = this.survey();
    if (!s) {
      return null;
    }
    return [...s.participant_users.map((u) => u.name), ...s.participants].join(', ') || null;
  });

  private request = new Subscription();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.request.unsubscribe());
    providePageContext(() => ({
      module: WE_MODULE,
      entityType: WE_ENTITY,
      entityId: this.id(),
      view: 'detail',
      title: this.survey()?.title ?? null,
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
    if (this.survey()?.id !== id) {
      this.survey.set(null);
      this.state.set('loading');
    }
    this.request = this.api.get(orgId, id).subscribe({
      next: (s) => {
        this.survey.set(s);
        this.state.set('ready');
      },
      error: () => this.state.set('error'),
    });
    this.request.add(
      this.api.catalogue(orgId).subscribe({
        next: (c) => this.catalogue.set(c.factors),
        error: () => this.catalogue.set([]),
      }),
    );
  }

  protected reload(): void {
    this.load(this.selectedOrg.currentOrgId(), this.id());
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
    const s = this.survey();
    if (!s) {
      return;
    }
    const key =
      kind === 'measures'
        ? 'workEnvironment.ai.measuresPrompt'
        : 'workEnvironment.ai.summarisePrompt';
    this.ask.askAbout(this.language.translate(key, { code: s.code, title: s.title }));
  }

  protected setStatus(status: SurveyStatus): void {
    const orgId = this.selectedOrg.currentOrgId();
    const s = this.survey();
    if (!orgId || !s || this.busy()) {
      return;
    }
    this.busy.set(true);
    const body =
      status === 'completed' ? { status, completed_on: s.completed_on ?? todayIso() } : { status };
    this.api.update(orgId, s.id, body).subscribe({
      next: (updated) => {
        this.busy.set(false);
        this.survey.set(updated);
        const done =
          status === 'completed'
            ? 'workEnvironment.actions.completed'
            : s.status === 'completed'
              ? 'workEnvironment.actions.reopened'
              : 'workEnvironment.actions.started';
        this.notifications.success(done, { code: updated.code });
      },
      error: (error: unknown) => this.fail(error),
    });
  }

  protected remove(): void {
    const orgId = this.selectedOrg.currentOrgId();
    const s = this.survey();
    if (!orgId || !s || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.api.delete(orgId, s.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.deleteOpen.set(false);
        this.notifications.success('workEnvironment.actions.deleted', { code: s.code });
        void this.router.navigate([WE_ROOT]);
      },
      error: (error: unknown) => {
        this.deleteOpen.set(false);
        this.fail(error);
      },
    });
  }

  private fail(error: unknown): void {
    this.busy.set(false);
    this.notifications.error(workEnvErrorKey(error));
  }
}
