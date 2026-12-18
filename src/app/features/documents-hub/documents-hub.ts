import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  Observable,
  Subject,
  Subscription,
  catchError,
  debounceTime,
  map,
  of,
  switchMap,
} from 'rxjs';
import { DocumentSearchResult, DocumentSummary } from '../../core/documents/document.models';
import { DocumentsApi } from '../../core/documents/documents-api';
import { ApiService } from '../../core/http/api.service';
import { LanguageService } from '../../core/i18n/language.service';
import { bcp47ForLang } from '../../core/i18n/locale';
import { OutputsApi } from '../../core/outputs/outputs-api';
import { TasksApi } from '../../core/tasks/tasks-api';
import { LocalDayPipe } from '../../shared/locale/locale-pipes';
import { ReqPills } from '../../shared/requirement-links/req-pills';
import { Badge, BadgeTone } from '../../shared/ui/badge/badge';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { ErrorState } from '../../shared/ui/error-state/error-state';
import { Icon } from '../../shared/ui/icon/icon';
import { LoadingState } from '../../shared/ui/loading-state/loading-state';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { HubTile, countFor, monthYear } from '../company/hub-kit/hub-data';
import { HubLoader } from '../company/hub-kit/hub-loader';
import { provideHubsScope } from '../company/hub-kit/hub-scope';
import { BTN_PRIMARY, BTN_SMALL, LINK, PAGE } from '../company/hub-kit/hub-styles';
import { HubTiles } from '../company/hub-kit/hub-tiles';
import { ContextApi } from '../context/data/context-api';
import { clauseLabel } from '../dashboard/data/home-format';
import { DocumentControlApi } from '../documents/data/document-control-api';
import { DocumentType } from '../documents/data/document-control.models';
import { DocumentsPageGuide } from '../documents/shared/documents-page-guide';
import { documentTypeName } from '../documents/document-status';
import { DocumentsAddChooser } from './add-chooser';
import {
  NeedItem,
  STATUS_TONE,
  SYSTEM_TYPES,
  TypeFlag,
  handbookCount,
  isWaitingDocument,
  isHandbookType,
  kindMatches,
  matchesQuery,
  needsAction,
  nonHandbookDocuments,
  requirementLabels,
  reviewCell,
  rowAction,
  sortDocuments,
} from './documents-hub-data';

/** Rows in the hub's table; the rest is one click away in "Alle dokumenter". */
const TABLE_ROWS = 20;
/** Items of "Trenger handling" before "Vis alle (N)". */
const NEEDS_SHOWN = 5;
/** Characters before the content search runs (titles match from the first). */
const SEARCH_MIN = 2;

type State = 'loading' | 'error' | 'ready';

/** A search hit, from the loaded list (instant) or the content search (all documents). */
interface SearchRow {
  readonly id: string;
  readonly title: string;
  readonly code: string;
  readonly typeName: string;
  readonly statusKey: string;
  readonly tone: BadgeTone;
  readonly snippet: string | null;
}

/**
 * Dokumenter (`/documents`, docs/ia-v2.md §5.6, simplification S4 #149). Built so a user
 * can find, add, review and retrieve controlled documents without knowing the storage
 * structure first:
 *
 * 1. a prominent search (titles at once, then the content search over all documents,
 *    procedures included);
 * 2. "Trenger handling": reviews overdue or due within 30 days, documents waiting for
 *    approval and policies the standards expect but the organisation lacks, each with
 *    why, owner, due date and one action;
 * 3. "Legg til dokument" (primary) asks what the user wants to add in plain words;
 * 4. browse by purpose (Policyer, Rutiner og prosedyrer, Planer, Rapporter og referater,
 *    Eksterne dokumenter, Maler), then the documents table (title, type, status, owner,
 *    next review, one action);
 * 5. the technical structure (register, types, retention, campaigns) as a secondary view.
 *
 * Policies live here (controlled documents with versions and approval); Bedriften's
 * Policyer card opens this list (`/context/policies` redirects) and this page links back.
 * Procedures are in Håndbok (decision D9): the list asks for `handbook=false`.
 */
@Component({
  selector: 'app-documents-hub',
  imports: [
    RouterLink,
    TranslocoPipe,
    Badge,
    DocumentsAddChooser,
    DocumentsPageGuide,
    EmptyState,
    ErrorState,
    HubTiles,
    Icon,
    LoadingState,
    LocalDayPipe,
    PageHeader,
    ReqPills,
  ],
  viewProviders: [provideHubsScope('context')],
  providers: [HubLoader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div [class]="page">
      <app-page-header titleKey="hubs.documents.title">
        <p intro class="mt-1.5 max-w-[62ch] text-body text-fg-muted">
          {{ 'hubs.documents.introBefore' | transloco
          }}<a routerLink="/handbook" [class]="link">{{ 'hubs.documents.introLink' | transloco }}</a
          >{{ 'hubs.documents.introAfter' | transloco }}
        </p>
        @if (canDraft()) {
          <button
            #addButton
            primary
            type="button"
            [class]="btnPrimary"
            [attr.aria-expanded]="addOpen()"
            [attr.aria-controls]="addOpen() ? 'documents-add-panel' : null"
            (click)="toggleAdd()"
            data-testid="documents-new"
          >
            <app-icon name="plus" [size]="16" />
            {{ 'hubs.documents.newDocument' | transloco }}
          </button>
        }
      </app-page-header>
      <app-documents-page-guide page="list" lesson="first-document" />

      @if (addOpen()) {
        <app-documents-add-chooser [types]="types()" (closed)="closeAdd()" />
      }

      @if (readable()) {
        <div role="search" class="mb-6">
          <label for="documents-search" class="mb-1.5 block text-ui font-semibold text-fg">
            {{ 'hubs.documents.search.label' | transloco }}
          </label>
          <div class="relative">
            <span
              class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-fg-subtle"
            >
              <app-icon name="search" [size]="18" />
            </span>
            <input
              id="documents-search"
              type="search"
              autocomplete="off"
              class="h-12 w-full rounded-card border border-border-strong bg-surface pr-4 pl-11 text-body text-fg placeholder:text-fg-placeholder focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
              [placeholder]="'hubs.documents.search.placeholder' | transloco"
              [value]="query()"
              (input)="onSearch($any($event.target).value)"
              (keydown.escape)="clearSearch()"
              data-testid="documents-search"
            />
          </div>
          <!-- Always in the DOM so screen readers hear the count change. -->
          <p class="sr-only" aria-live="polite" data-testid="documents-search-count">
            @if (searchActive() && !searchBusy()) {
              {{ 'hubs.documents.search.count' | transloco: { count: searchRows().length } }}
            }
          </p>
        </div>
      }

      @switch (state()) {
        @case ('loading') {
          <app-loading-state [rows]="5" />
        }
        @case ('error') {
          <app-error-state (retry)="reload()" />
        }
        @default {
          @if (searchActive()) {
            <section
              class="mb-8"
              aria-labelledby="documents-results-title"
              data-testid="documents-search-results"
            >
              <div class="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="documents-results-title" class="text-section font-semibold text-fg">
                  {{ 'hubs.documents.search.results' | transloco: { query: query().trim() } }}
                </h2>
                <button type="button" [class]="link" (click)="clearSearch()">
                  {{ 'hubs.documents.search.clear' | transloco }}
                </button>
              </div>
              @if (searchRows().length) {
                <ul
                  class="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface"
                >
                  @for (hit of searchRows(); track hit.id) {
                    <li data-testid="documents-search-hit">
                      <a
                        [routerLink]="['/documents', hit.id]"
                        class="flex flex-col gap-1 px-4 py-3 text-fg no-underline hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none focus-visible:ring-inset sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                      >
                        <span class="min-w-0">
                          <b class="block font-semibold [overflow-wrap:anywhere]">{{
                            hit.title
                          }}</b>
                          <span class="block text-ui text-fg-muted">
                            {{ hit.typeName }}
                            @if (hit.code) {
                              · {{ hit.code }}
                            }
                          </span>
                          @if (hit.snippet) {
                            <span class="mt-0.5 block text-ui text-fg-subtle">{{
                              hit.snippet
                            }}</span>
                          }
                        </span>
                        <app-badge [tone]="hit.tone">{{ hit.statusKey | transloco }}</app-badge>
                      </a>
                    </li>
                  }
                </ul>
              } @else if (searchBusy()) {
                <app-loading-state [rows]="3" />
              } @else {
                <app-empty-state
                  icon="search"
                  titleKey="hubs.documents.search.noneTitle"
                  bodyKey="hubs.documents.search.noneBody"
                  ctaKey="hubs.documents.search.all"
                  ctaLink="/documents/all"
                  ctaVariant="secondary"
                  [compact]="true"
                />
              }
              @if (searchFailed()) {
                <p class="mt-2 text-ui text-fg-muted" data-testid="documents-search-partial">
                  {{ 'hubs.documents.search.partial' | transloco }}
                </p>
              }
            </section>
          } @else {
            @if (readable() || needs().length) {
              <section
                class="mb-8"
                aria-labelledby="documents-needs-title"
                data-testid="documents-needs"
              >
                <div class="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                  <h2 id="documents-needs-title" class="text-section font-semibold text-fg">
                    {{ 'hubs.documents.needs.title' | transloco }}
                    @if (needs().length) {
                      <span class="font-normal text-fg-muted">({{ needs().length }})</span>
                    }
                  </h2>
                  @if (waiting(); as count) {
                    <a
                      routerLink="/documents/waiting"
                      [class]="link"
                      data-testid="documents-waiting-link"
                      >{{ 'hubs.documents.needs.waiting' | transloco: { count } }}</a
                    >
                  }
                </div>
                @if (needs().length) {
                  <ul
                    class="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface"
                  >
                    @for (item of shownNeeds(); track item.id) {
                      <li
                        class="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                        data-testid="documents-need"
                        [attr.data-kind]="item.kind"
                      >
                        <div class="min-w-0">
                          <p class="font-semibold text-fg [overflow-wrap:anywhere]">
                            {{ item.title ?? (item.titleKey! | transloco) }}
                          </p>
                          <p class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-ui">
                            <app-badge [tone]="item.tone">{{
                              'hubs.documents.needs.kind.' + item.kind | transloco
                            }}</app-badge>
                            @if (item.handbook) {
                              <app-badge tone="neutral" data-testid="documents-need-handbook">{{
                                'hubs.documents.needs.inHandbook' | transloco
                              }}</app-badge>
                            }
                            <span class="text-fg-muted">{{
                              'hubs.documents.needs.why.' + item.kind | transloco
                            }}</span>
                          </p>
                          @if (item.kind !== 'missingPolicy') {
                            <p class="mt-1 text-ui text-fg-muted" data-testid="documents-need-meta">
                              {{
                                'hubs.documents.needs.owner'
                                  | transloco
                                    : {
                                        name:
                                          item.owner ??
                                          ('hubs.documents.needs.noOwner' | transloco),
                                      }
                              }}
                              @if (item.due) {
                                ·
                                <span
                                  [class.font-semibold]="item.overdue"
                                  [class.text-fail-ink]="item.overdue"
                                  >{{
                                    'hubs.documents.needs.due'
                                      | transloco: { date: (item.due | localDay) }
                                  }}</span
                                >
                              }
                            </p>
                          }
                        </div>
                        <a
                          [routerLink]="item.link"
                          [queryParams]="item.query ?? null"
                          [class]="btnSmall"
                          class="self-start sm:self-center"
                          [attr.aria-label]="
                            'hubs.documents.needs.actionAria'
                              | transloco
                                : {
                                    action:
                                      ('hubs.documents.needs.action.' + item.action | transloco),
                                    title: item.title ?? (item.titleKey! | transloco),
                                  }
                          "
                          data-testid="documents-need-action"
                          >{{ 'hubs.documents.needs.action.' + item.action | transloco }}</a
                        >
                      </li>
                    }
                  </ul>
                  @if (needs().length > needsShown && !showAllNeeds()) {
                    <button
                      type="button"
                      class="mt-2"
                      [class]="link"
                      (click)="showAllNeeds.set(true)"
                      data-testid="documents-needs-more"
                    >
                      {{ 'hubs.documents.needs.showAll' | transloco: { count: needs().length } }}
                    </button>
                  }
                } @else if (rows().length && proceduresKnown()) {
                  <p
                    class="flex items-start gap-2.5 rounded-card border border-pass/40 bg-pass-soft p-4 text-ui text-pass-ink"
                    data-testid="documents-all-current"
                  >
                    <app-icon name="check" [size]="18" />
                    <span>
                      <b class="block font-semibold">{{
                        'hubs.documents.needs.allCurrentTitle' | transloco
                      }}</b>
                      {{ 'hubs.documents.needs.allCurrentBody' | transloco }}
                    </span>
                  </p>
                }
                @if (proceduresFailed()) {
                  <p
                    class="mt-2 rounded-tile border border-warn/40 bg-warn-soft px-3 py-2 text-ui text-warn-ink"
                    role="status"
                    data-testid="documents-needs-procedures-failed"
                  >
                    {{ 'hubs.documents.needs.proceduresFailed' | transloco }}
                  </p>
                }
                <p class="mt-2 text-ui text-fg-muted" data-testid="documents-needs-handbook">
                  {{ 'hubs.documents.needs.handbookNote' | transloco }}
                  <a routerLink="/handbook" [class]="link">{{
                    'hubs.documents.needs.handbookLink' | transloco
                  }}</a>
                </p>
              </section>
            }

            @if (readable()) {
              <section class="mb-8" aria-labelledby="documents-browse-title">
                <h2 id="documents-browse-title" class="mb-1 text-section font-semibold text-fg">
                  {{ 'hubs.documents.browse.title' | transloco }}
                </h2>
                <p class="mb-3 text-ui text-fg-muted">
                  {{ 'hubs.documents.browse.intro' | transloco }}
                </p>
                <app-hub-tiles [tiles]="tiles()" />
                @if (otherPlans().continuity !== null || otherPlans().emergency !== null) {
                  <p
                    class="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-ui text-fg-muted"
                    data-testid="documents-other-plans"
                  >
                    <span>{{ 'hubs.documents.otherPlans' | transloco }}</span>
                    @if (otherPlans().continuity; as count) {
                      <a routerLink="/continuity/plans" [class]="link">{{
                        'hubs.documents.continuityPlans' | transloco: { count }
                      }}</a>
                    }
                    @if (otherPlans().emergency; as count) {
                      <a routerLink="/environment/emergency-plans" [class]="link">{{
                        'hubs.documents.emergencyPlans' | transloco: { count }
                      }}</a>
                    }
                  </p>
                }
                <p class="mt-3 text-ui text-fg-muted" data-testid="documents-policy-home">
                  {{ 'hubs.documents.policyHome.text' | transloco }}
                  <a routerLink="/company" [class]="link">{{
                    'hubs.documents.policyHome.link' | transloco
                  }}</a>
                </p>
              </section>
            }

            <section class="mb-8" aria-labelledby="documents-list-title">
              @if (rows().length) {
                <h2 id="documents-list-title" class="mb-3 text-section font-semibold text-fg">
                  {{ 'hubs.documents.table.label' | transloco }}
                </h2>
                <div class="overflow-x-auto rounded-card border border-border bg-surface">
                  <table class="w-full border-collapse text-body" data-testid="documents-table">
                    <caption class="sr-only">
                      {{
                        'hubs.documents.table.label' | transloco
                      }}
                    </caption>
                    <thead>
                      <tr
                        class="border-b border-border text-left text-meta font-semibold text-fg-muted"
                      >
                        <th scope="col" class="px-4 py-3">
                          {{ 'hubs.documents.table.document' | transloco }}
                        </th>
                        <th scope="col" class="hidden px-4 py-3 sm:table-cell">
                          {{ 'hubs.documents.table.type' | transloco }}
                        </th>
                        <th scope="col" class="px-4 py-3">
                          {{ 'hubs.documents.table.status' | transloco }}
                        </th>
                        <th scope="col" class="hidden px-4 py-3 lg:table-cell">
                          {{ 'hubs.documents.table.owner' | transloco }}
                        </th>
                        <th scope="col" class="hidden px-4 py-3 md:table-cell">
                          {{ 'hubs.documents.table.nextReview' | transloco }}
                        </th>
                        <th scope="col" class="px-4 py-3">
                          <span class="sr-only">{{
                            'hubs.documents.table.action' | transloco
                          }}</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (row of rows(); track row.id) {
                        <tr
                          class="cursor-pointer border-b border-border last:border-b-0 hover:bg-surface-2"
                          (click)="open(row.id)"
                          data-testid="documents-row"
                        >
                          <td class="px-4 py-3 align-top">
                            <a
                              [routerLink]="['/documents', row.id]"
                              class="font-semibold text-fg no-underline hover:underline [overflow-wrap:anywhere]"
                              (click)="$event.stopPropagation()"
                              >{{ row.title }}</a
                            >
                            <span class="block text-ui text-fg-muted">
                              {{ row.sub }}
                              <span class="sm:hidden"> · {{ row.typeName }}</span>
                              <span class="lg:hidden"> · {{ row.owner }}</span>
                            </span>
                            <app-req-pills [refs]="row.refs" />
                          </td>
                          <td class="hidden px-4 py-3 align-top text-fg sm:table-cell">
                            {{ row.typeName }}
                          </td>
                          <td class="px-4 py-3 align-top">
                            <app-badge [tone]="row.tone">{{ row.statusKey | transloco }}</app-badge>
                          </td>
                          <td class="hidden px-4 py-3 align-top text-fg lg:table-cell">
                            {{ row.owner }}
                          </td>
                          <td class="hidden px-4 py-3 align-top md:table-cell">
                            @switch (row.review.kind) {
                              @case ('pill') {
                                <app-badge [tone]="row.reviewTone">{{
                                  row.reviewKey | transloco: { count: row.reviewCount }
                                }}</app-badge>
                              }
                              @case ('month') {
                                <span class="text-fg-muted">{{ row.reviewMonth }}</span>
                              }
                              @default {
                                <span class="text-fg-subtle">–</span>
                              }
                            }
                          </td>
                          <td class="px-4 py-3 text-right align-top">
                            <a
                              [routerLink]="['/documents', row.id]"
                              [class]="btnSmall"
                              (click)="$event.stopPropagation()"
                              [attr.aria-label]="
                                'hubs.documents.needs.actionAria'
                                  | transloco
                                    : {
                                        action:
                                          ('hubs.documents.rowAction.' + row.action | transloco),
                                        title: row.title,
                                      }
                              "
                              data-testid="documents-row-action"
                              >{{ 'hubs.documents.rowAction.' + row.action | transloco }}</a
                            >
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
                <p class="mt-3 text-ui">
                  <a routerLink="/documents/all" [class]="link" data-testid="documents-all">{{
                    'hubs.documents.allDocuments' | transloco
                  }}</a>
                </p>
              } @else {
                <app-empty-state
                  icon="documents"
                  titleKey="hubs.documents.emptyTitle"
                  bodyKey="hubs.documents.emptyBody"
                  [ctaKey]="canDraft() ? 'hubs.documents.newDocument' : null"
                  (cta)="openAdd()"
                />
              }
            </section>

            @if (readable()) {
              <section aria-labelledby="documents-structure-title" data-testid="documents-links">
                <h2
                  id="documents-structure-title"
                  class="mb-1 text-card font-semibold text-fg-muted"
                >
                  {{ 'hubs.documents.structure.title' | transloco }}
                </h2>
                <p class="mb-2 text-ui text-fg-muted">
                  {{ 'hubs.documents.structure.intro' | transloco }}
                </p>
                <p class="flex flex-wrap gap-x-5 gap-y-2 text-ui">
                  <a routerLink="/documents/all" [class]="link">{{
                    'hubs.documents.links.all' | transloco
                  }}</a>
                  <a
                    routerLink="/documents/all"
                    [queryParams]="{ status: 'obsolete' }"
                    [class]="link"
                    data-testid="documents-retired"
                    >{{ 'hubs.documents.links.retired' | transloco }}</a
                  >
                  <a routerLink="/documents/register" [class]="link">{{
                    'hubs.documents.links.register' | transloco
                  }}</a>
                  <a routerLink="/settings/modules/documents/types" [class]="link">{{
                    'hubs.documents.links.types' | transloco
                  }}</a>
                  <a routerLink="/settings/modules/documents/retention" [class]="link">{{
                    'hubs.documents.links.retention' | transloco
                  }}</a>
                  <a routerLink="/documents/waiting" [class]="link">{{
                    'hubs.documents.links.waiting' | transloco
                  }}</a>
                  @if (hub.can('documents:distribute')) {
                    <a routerLink="/documents/campaigns" [class]="link">{{
                      'hubs.documents.links.campaigns' | transloco
                    }}</a>
                  }
                  @if (hub.can('documents:approve')) {
                    <a routerLink="/documents/read-confirm" [class]="link">{{
                      'hubs.documents.links.readConfirm' | transloco
                    }}</a>
                  }
                </p>
              </section>
            }
          }
        }
      }
    </div>
  `,
})
export class DocumentsHub {
  protected readonly hub = inject(HubLoader);
  private readonly api = inject(ApiService);
  private readonly documentsApi = inject(DocumentsApi);
  private readonly control = inject(DocumentControlApi);
  private readonly contextApi = inject(ContextApi);
  private readonly outputs = inject(OutputsApi);
  private readonly tasks = inject(TasksApi);
  private readonly language = inject(LanguageService);
  private readonly router = inject(Router);
  private readonly addButton = viewChild<ElementRef<HTMLElement>>('addButton');

  protected readonly page = PAGE;
  protected readonly btnPrimary = BTN_PRIMARY;
  protected readonly btnSmall = BTN_SMALL;
  protected readonly link = LINK;
  protected readonly needsShown = NEEDS_SHOWN;

  private readonly docState = signal<State>('loading');
  private readonly documents = signal<readonly DocumentSummary[]>([]);
  protected readonly types = signal<readonly (DocumentType & TypeFlag)[]>([]);
  private readonly archived = signal<number | null>(null);
  protected readonly waiting = signal<number | null>(null);
  private readonly missingPolicies = signal<readonly string[]>([]);
  /** Håndbok documents (null until loaded), for their reviews only. */
  private readonly procedures = signal<readonly DocumentSummary[] | null>(null);
  protected readonly proceduresFailed = signal(false);
  private subs: Subscription[] = [];

  protected readonly addOpen = signal(false);
  protected readonly showAllNeeds = signal(false);

  protected readonly query = signal('');
  private readonly serverHits = signal<readonly DocumentSearchResult[] | null>(null);
  protected readonly searchBusy = signal(false);
  protected readonly searchFailed = signal(false);
  private readonly search$ = new Subject<string>();
  private lastQuery = '';

  protected readonly canDraft = computed(
    () => this.hub.enabled('documents') && this.hub.can('documents:draft'),
  );
  private readonly canApprove = computed(() => this.hub.can('documents:approve'));
  private readonly canWritePolicies = computed(
    () => this.hub.enabled('context') && this.hub.can('context:write'),
  );

  /** Documents first; the counts of the other doors fill in when they arrive. */
  protected readonly state = this.docState.asReadonly();

  private readonly visible = computed(() =>
    sortDocuments(nonHandbookDocuments(this.documents(), this.types())),
  );

  protected readonly otherPlans = computed(() => ({
    continuity: countFor(this.hub.counts(), ['continuity.plans']),
    emergency: countFor(this.hub.counts(), ['environment.emergency_plans']),
  }));

  /**
   * Trenger handling (overdue, missing, waiting for approval, due soon), including the
   * reviews of Håndbok procedures. The procedures are filtered by the type flags too, so
   * a backend that ignores `handbook=true` cannot list a document twice.
   */
  protected readonly needs = computed<NeedItem[]>(() => {
    const types = this.types();
    const procedures = (this.procedures() ?? []).filter((d) => isHandbookType(d.type, types));
    return needsAction(
      this.visible(),
      this.missingPolicies(),
      {
        draft: this.canDraft(),
        approve: this.canApprove(),
        writePolicies: this.canWritePolicies(),
      },
      new Date(),
      procedures,
    );
  });

  /** "Alt er à jour" only once the procedures are in (and did not fail). */
  protected readonly proceduresKnown = computed(
    () => this.procedures() !== null && !this.proceduresFailed(),
  );

  protected readonly shownNeeds = computed(() =>
    this.showAllNeeds() ? this.needs() : this.needs().slice(0, NEEDS_SHOWN),
  );

  /** Browse by what the document is for; the storage structure is further down. */
  protected readonly tiles = computed<HubTile[]>(() => {
    const docs = this.visible();
    const counts = this.hub.counts();
    const of = (kind: string) => docs.filter((d) => kindMatches(d.type, kind)).length;
    const tile = (
      key: string,
      count: number | null,
      link: string,
      query?: Record<string, string>,
    ): HubTile => ({
      key,
      labelKey: `hubs.documents.tiles.${key}.label`,
      hintKey: `hubs.documents.tiles.${key}.hint`,
      count,
      link,
      query,
    });
    return [
      tile('policies', of('policy'), '/documents/all', { kind: 'policy' }),
      tile('procedures', handbookCount(this.types()), '/handbook'),
      tile('plans', of('plan'), '/documents/all', { kind: 'plan' }),
      tile('archive', this.archived(), '/documents/archive'),
      tile('external', countFor(counts, ['documents.external']), '/documents/external'),
      tile('templates', countFor(counts, ['documents.templates']), '/documents/templates'),
    ];
  });

  protected readonly rows = computed(() => {
    const t = (key: string, params?: Record<string, unknown>) =>
      this.language.translate(key, params);
    const locale = bcp47ForLang(this.language.active());
    const can = { draft: this.canDraft(), approve: this.canApprove() };
    return this.visible()
      .slice(0, TABLE_ROWS)
      .map((doc) => {
        const review = reviewCell(doc.next_review_at);
        const sub = [
          doc.doc_code,
          doc.current_rev != null ? t('hubs.documents.version', { rev: doc.current_rev }) : null,
        ]
          .filter(Boolean)
          .join(' · ');
        return {
          id: doc.id,
          title: doc.title,
          sub,
          typeName: this.typeName(doc, t),
          owner: doc.owner_name || t('hubs.documents.needs.noOwner'),
          statusKey: `hubs.documents.status.${doc.status}`,
          tone: STATUS_TONE[doc.status] ?? 'neutral',
          refs: requirementLabels(doc.requirement_links?.refs, (ref) => clauseLabel(ref, t)),
          review,
          reviewTone: review.kind === 'pill' ? review.tone : 'neutral',
          reviewKey: review.kind === 'pill' ? review.key : '',
          reviewCount: review.kind === 'pill' ? review.count : undefined,
          reviewMonth: review.kind === 'month' ? monthYear(review.iso, locale) : '',
          action: rowAction(doc, can),
        };
      });
  });

  /** The documents module is on and the user may read it (the hub itself is unguarded). */
  protected readonly readable = computed(
    () => this.hub.enabled('documents') && this.hub.can('documents:read'),
  );

  protected readonly searchActive = computed(() => this.query().trim().length > 0);

  /**
   * The loaded list matched by title, number, type or owner first (instant, and it matches
   * word parts), then the content-search hits not already shown (whole words, all
   * documents including procedures). The server never replaces the local matches.
   */
  protected readonly searchRows = computed<SearchRow[]>(() => {
    const t = (key: string) => this.language.translate(key);
    const q = this.query();
    const local: SearchRow[] = this.visible()
      .filter((doc) => matchesQuery(doc, q))
      .map((doc) => ({
        id: doc.id,
        title: doc.title,
        code: doc.doc_code,
        typeName: this.typeName(doc, t),
        statusKey: `hubs.documents.status.${doc.status}`,
        tone: STATUS_TONE[doc.status] ?? 'neutral',
        snippet: null,
      }));
    const shown = new Set(local.map((row) => row.id));
    const server: SearchRow[] = (this.serverHits() ?? [])
      .filter((hit) => !shown.has(hit.id) && !!shown.add(hit.id))
      .map((hit) => ({
        id: hit.id,
        title: hit.title,
        code: hit.doc_code,
        typeName: this.typeName(hit, t),
        statusKey: `hubs.documents.status.${hit.status}`,
        tone: STATUS_TONE[hit.status] ?? 'neutral',
        snippet: hit.snippet ? stripMarks(hit.snippet) : null,
      }));
    return [...local, ...server];
  });

  constructor() {
    effect(() => {
      const orgId = this.hub.orgId();
      // Re-evaluated when modules load or permissions change.
      const readable = this.readable();
      const policies = this.hub.enabled('context') && this.hub.can('context:read');
      untracked(() => this.load(readable ? orgId : null, policies));
    });
    this.search$
      .pipe(
        // No distinctUntilChanged: "ab" → "abc" → "ab" within the debounce must still
        // answer (onSearch already skips unchanged queries), or the busy state would stick.
        debounceTime(250),
        switchMap((q) => {
          const orgId = this.hub.orgId();
          if (!orgId || q.length < SEARCH_MIN) {
            return of({ hits: null, failed: false });
          }
          return this.documentsApi.search(orgId, q).pipe(
            map((hits) => ({ hits, failed: false })),
            catchError(() => of({ hits: null, failed: true })),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe(({ hits, failed }) => {
        this.serverHits.set(hits);
        this.searchFailed.set(failed);
        this.searchBusy.set(false);
      });
    inject(DestroyRef).onDestroy(() => this.subs.forEach((s) => s.unsubscribe()));
  }

  /** The type's name; record-made documents (process, scope, context analysis) named here. */
  private typeName(
    doc: { readonly type: string; readonly type_name?: string | null },
    t: (key: string) => string,
  ): string {
    if (doc.type_name) {
      return doc.type_name;
    }
    if ((SYSTEM_TYPES as readonly string[]).includes(doc.type)) {
      return t(`hubs.documents.systemTypes.${doc.type}`);
    }
    return documentTypeName(doc, this.types());
  }

  protected onSearch(value: string): void {
    this.query.set(value);
    const q = value.trim();
    // Only a changed query resets the results (trailing spaces keep them).
    if (q === this.lastQuery) {
      return;
    }
    this.lastQuery = q;
    this.serverHits.set(null);
    this.searchFailed.set(false);
    this.searchBusy.set(q.length >= SEARCH_MIN);
    this.search$.next(q);
  }

  protected clearSearch(): void {
    this.onSearch('');
  }

  protected toggleAdd(): void {
    if (this.addOpen()) {
      this.closeAdd();
    } else {
      this.addOpen.set(true);
    }
  }

  protected openAdd(): void {
    this.addOpen.set(true);
  }

  protected closeAdd(): void {
    this.addOpen.set(false);
    this.addButton()?.nativeElement.focus();
  }

  protected open(id: string): void {
    void this.router.navigate(['/documents', id]);
  }

  protected reload(): void {
    this.load(
      this.readable() ? this.hub.orgId() : null,
      this.hub.enabled('context') && this.hub.can('context:read'),
    );
  }

  private load(orgId: string | null, policies: boolean): void {
    this.subs.forEach((s) => s.unsubscribe());
    if (!orgId) {
      this.documents.set([]);
      this.missingPolicies.set([]);
      this.procedures.set(null);
      this.proceduresFailed.set(false);
      this.docState.set('ready');
      return;
    }
    if (!this.documents().length) {
      this.docState.set('loading');
    }
    const quiet = <T>(source: Observable<T>, fallback: T) =>
      source.pipe(catchError(() => of(fallback)));
    this.subs = [
      // `handbook=false` (cf230): only documents that are not work procedures.
      this.api
        .get<DocumentSummary[]>(`v1/orgs/${orgId}/documents`, { params: { handbook: 'false' } })
        .subscribe({
          next: (docs) => {
            this.documents.set(docs);
            this.docState.set('ready');
          },
          error: () => this.docState.set('error'),
        }),
      quiet(this.control.listTypes(orgId), []).subscribe((types) => this.types.set(types)),
      quiet(
        this.outputs.generated(orgId, { limit: 1 }).pipe(map((list) => list.total)),
        null,
      ).subscribe((total) => this.archived.set(total)),
      quiet(
        this.tasks
          .myWork(orgId, { module: 'documents' })
          .pipe(map((res) => res.items.filter(isWaitingDocument).length)),
        null,
      ).subscribe((count) => this.waiting.set(count)),
      // Policies the enabled standards expect that have no approved policy yet (U16).
      quiet(
        policies
          ? this.contextApi.overview(orgId).pipe(map((o) => o.policy_kinds_missing ?? []))
          : of([] as readonly string[]),
        [] as readonly string[],
      ).subscribe((kinds) => this.missingPolicies.set(kinds)),
      // `handbook=true`: the work procedures, only for their reviews in Trenger handling.
      // A failure keeps the rest of the section and shows a note instead.
      this.api
        .get<DocumentSummary[]>(`v1/orgs/${orgId}/documents`, { params: { handbook: 'true' } })
        .subscribe({
          next: (docs) => {
            this.procedures.set(docs);
            this.proceduresFailed.set(false);
          },
          error: () => {
            this.procedures.set([]);
            this.proceduresFailed.set(true);
          },
        }),
    ];
  }
}

/** Search snippets may carry highlight marks; they are shown as plain text. */
function stripMarks(snippet: string): string {
  return snippet.replace(/<\/?(mark|b)>/g, '');
}
