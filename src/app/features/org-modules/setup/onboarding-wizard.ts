import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { Observable, catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { LanguageService } from '../../../core/i18n/language.service';
import {
  OrgProfile,
  SetupState,
  emptyProfile,
  toProfileUpdate,
} from '../../../core/modules/module.models';
import { ModulesApi } from '../../../core/modules/modules-api';
import { NotificationService } from '../../../core/notifications/notification.service';
import { SelectedOrgService } from '../../../core/org/selected-org.service';
import { PackagesApi } from '../../../core/packages/packages-api';
import {
  PackageCatalogueEntry,
  PackagesChange,
  PackagesState,
  PriceBand,
  RecommendRequest,
  RecommendResponse,
  bandFor,
  priceFor,
} from '../../../core/packages/packages.models';
import { PackagesStore } from '../../../core/packages/packages.store';
import { TodoApi } from '../../../core/todo/todo-api';
import { TodoItem } from '../../../core/todo/todo.models';
import {
  TodoFormatContext,
  TodoRow,
  splitSuggestions,
  todoRow,
  todoScopes,
} from '../../todo/todo-format';
import { LocalDayPipe, LocalNumberPipe } from '../../../shared/locale/locale-pipes';
import { Alert } from '../../../shared/ui/alert/alert';
import { Badge } from '../../../shared/ui/badge/badge';
import { Button } from '../../../shared/ui/button/button';
import { Card } from '../../../shared/ui/card/card';
import { FormActions } from '../../../shared/ui/form-actions/form-actions';
import { FormField } from '../../../shared/ui/form-field/form-field';
import { FormSection } from '../../../shared/ui/form-section/form-section';
import { Icon } from '../../../shared/ui/icon/icon';
import {
  EMPTY_FACTS,
  ONBOARDING_STEPS,
  OnboardingStep,
  OrgFacts,
  ReadyLine,
  SetupOutcome,
  cleanOrgnr,
  factsFromRegistry,
  initialPick,
  isValidOrgnr,
  ownMenu,
  priceBandForSize,
  readyLines,
  recommendationMap,
  sharedStandardMenu,
  sizeBandFor,
  splitPick,
  standardGroups,
} from './onboarding';
import { NO_OUTCOME, OnboardingStarters } from './onboarding-starters';
import { PackageCard } from './package-card';

/** "3 ting å gjøre først" on Klar!. */
const FIRST_THINGS = 3;

/**
 * Onboarding ("CoreFlow enkel start", `/setup`, `org:manage`), three steps:
 *
 * 1. Kom i gang: org number -> Brønnøysund facts (`POST /packages/recommend` looks them up
 *    and recommends in one call) -> "Stemmer, gå videre" / "Noe er feil" (correct employees
 *    and industry). A failed lookup falls back to manual entry.
 * 2. Hva trenger dere?: the fixed Grunnpakke, the seven standards in three groups and the
 *    add-ons as toggle cards, with the example price from the API's price table.
 * 3. Klar!: `PUT /packages` (always, also with no standards: a new org gets its Grunnpakke
 *    modules then), the setup is stamped complete and, on a first setup, the starters run
 *    (`OnboardingStarters`: policies, risks, processing activities, the law list, the
 *    Årshjul duties, the whistleblowing channel). Lists only what really was set up, then
 *    "3 ting å gjøre først" from the Å gjøre feed when it has rows.
 *
 * A re-run opens with the org's current selection; nothing is saved before step 3.
 */
@Component({
  selector: 'app-onboarding-wizard',
  imports: [
    RouterLink,
    TranslocoPipe,
    LocalDayPipe,
    LocalNumberPipe,
    Alert,
    Badge,
    Button,
    Card,
    FormActions,
    FormField,
    FormSection,
    Icon,
    PackageCard,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let o = 'onboarding';
    <div class="mx-auto flex max-w-[960px] flex-col gap-5 px-4 pt-6 pb-12 sm:px-8 sm:pt-7">
      <div>
        <h1 class="font-display text-page font-bold text-fg">{{ o + '.title' | transloco }}</h1>
        <p class="mt-1.5 text-body text-fg-muted">{{ o + '.subtitle' | transloco }}</p>
      </div>

      @if (!orgId()) {
        <app-card>
          <p class="py-8 text-center text-body text-fg-muted">
            {{ 'modules.common.noOrg' | transloco }}
          </p>
        </app-card>
      } @else if (loading()) {
        <app-card>
          <p class="py-10 text-center text-body text-fg-muted">
            {{ 'common.loading' | transloco }}
          </p>
        </app-card>
      } @else {
        <ol class="flex flex-wrap gap-1.5" [attr.aria-label]="o + '.progressLabel' | transloco">
          @for (s of steps; track s; let i = $index) {
            <li
              class="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-meta font-semibold"
              [class]="
                s === step()
                  ? 'border-accent bg-accent text-white'
                  : i < stepIndex()
                    ? 'border-accent-border bg-accent-soft text-accent'
                    : 'border-border bg-surface text-fg-muted'
              "
              [attr.aria-current]="s === step() ? 'step' : null"
            >
              <span class="tabular-nums">{{ i + 1 }}</span>
              {{ o + '.steps.' + s | transloco }}
            </li>
          }
        </ol>

        <div>
          <h2 class="text-section font-bold text-fg" tabindex="-1" #stepHeading>
            {{ o + '.' + step() + '.title' | transloco }}
          </h2>
          <p class="mt-1 text-ui text-fg-muted">{{ o + '.' + step() + '.body' | transloco }}</p>
        </div>

        @switch (step()) {
          @case ('start') {
            <form
              class="flex flex-col gap-5"
              (submit)="$event.preventDefault(); lookup()"
              novalidate
              data-testid="onb-start"
            >
              <app-form-section
                [title]="o + '.start.lookupTitle' | transloco"
                [description]="o + '.start.lookupHint' | transloco"
              >
                <app-form-field
                  inputId="onb-orgnr"
                  [label]="o + '.start.orgnr' | transloco"
                  [error]="orgnrError() ? (orgnrError() ?? '' | transloco) : ''"
                >
                  <input
                    id="onb-orgnr"
                    type="text"
                    inputmode="numeric"
                    maxlength="11"
                    autocomplete="off"
                    [placeholder]="o + '.start.orgnrPlaceholder' | transloco"
                    [value]="orgnr()"
                    (input)="orgnr.set($any($event.target).value)"
                  />
                </app-form-field>
                <div class="flex flex-wrap items-center gap-2 sm:pt-6">
                  <app-button
                    type="submit"
                    variant="secondary"
                    [loading]="lookupBusy()"
                    [disabled]="!orgnr().trim()"
                    data-testid="onb-lookup"
                  >
                    {{ o + '.start.lookup' | transloco }}
                  </app-button>
                  @if (!manual()) {
                    <app-button variant="ghost" (click)="enterManually()" data-testid="onb-manual">
                      {{ o + '.start.manual' | transloco }}
                    </app-button>
                  }
                </div>
              </app-form-section>
            </form>

            @if (lookupError(); as key) {
              <app-alert tone="info" data-testid="onb-lookup-error">{{
                key | transloco
              }}</app-alert>
            }

            @if (facts(); as f) {
              <section
                class="rounded-card border border-accent-border bg-surface p-4 shadow-card sm:p-5"
                data-testid="onb-facts"
                [attr.aria-label]="o + '.start.factsSource' | transloco"
              >
                <p class="flex items-center gap-1.5 text-meta font-semibold text-accent">
                  <app-icon name="building" [size]="14" />
                  {{ o + '.start.factsSource' | transloco }}
                </p>
                <p class="mt-1 text-card font-bold text-fg">{{ f.name }}</p>
                <dl class="mt-3 grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
                  @for (row of factRows(); track row.key) {
                    <div class="min-w-0">
                      <dt class="text-meta text-fg-subtle">
                        {{ o + '.start.facts.' + row.key | transloco }}
                      </dt>
                      <dd class="text-ui break-words text-fg">
                        @if (row.key === 'founded' && f.founded) {
                          {{ f.orgForm || ('common.empty.notSet' | transloco) }} ·
                          {{ o + '.start.foundedOn' | transloco }} {{ f.founded | localDay }}
                        } @else if (row.key === 'employees' && f.employees !== null) {
                          {{ f.employees | localNumber }}
                        } @else {
                          {{ row.value || ('common.empty.notSet' | transloco) }}
                        }
                      </dd>
                    </div>
                  }
                </dl>
              </section>
            }

            @if (editing()) {
              <form
                class="flex flex-col gap-5"
                (submit)="$event.preventDefault(); confirmFacts()"
                novalidate
                data-testid="onb-correct"
              >
                <app-form-section
                  [title]="
                    o + (manual() ? '.start.manualTitle' : '.start.correctTitle') | transloco
                  "
                  [description]="o + '.start.correctHint' | transloco"
                >
                  <app-form-field
                    inputId="onb-employees"
                    [label]="o + '.start.employees' | transloco"
                  >
                    <input
                      id="onb-employees"
                      type="number"
                      min="0"
                      inputmode="numeric"
                      [value]="employeesInput()"
                      (input)="employeesInput.set($any($event.target).value)"
                    />
                  </app-form-field>
                  <app-form-field
                    inputId="onb-industry"
                    [label]="o + '.start.industry' | transloco"
                  >
                    <input
                      id="onb-industry"
                      type="text"
                      maxlength="64"
                      autocomplete="off"
                      [placeholder]="o + '.start.industryPlaceholder' | transloco"
                      [value]="industryInput()"
                      (input)="industryInput.set($any($event.target).value)"
                    />
                  </app-form-field>
                  <label
                    class="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-tile border border-border px-3 text-ui text-fg sm:col-span-2"
                  >
                    <input
                      type="checkbox"
                      class="accent-[var(--accent)]"
                      [checked]="usesAi()"
                      (change)="usesAi.set($any($event.target).checked)"
                    />
                    {{ o + '.start.usesAi' | transloco }}
                  </label>
                </app-form-section>
              </form>
            }

            @if (error(); as key) {
              <app-alert>{{ key | transloco }}</app-alert>
            }

            @if (facts() || editing()) {
              <app-form-actions>
                @if (facts() && !editing()) {
                  <app-button
                    variant="secondary"
                    (click)="startCorrecting()"
                    data-testid="onb-wrong"
                  >
                    {{ o + '.start.wrong' | transloco }}
                  </app-button>
                }
                <app-button [loading]="busy()" (click)="confirmFacts()" data-testid="onb-confirm">
                  {{ o + (editing() ? '.start.continue' : '.start.confirm') | transloco }}
                </app-button>
              </app-form-actions>
            }
          }

          @case ('needs') {
            @if (recommendationNote(); as note) {
              <div
                class="flex gap-3 rounded-card border border-accent-border bg-accent-soft p-4"
                data-testid="onb-recommendation"
              >
                <app-icon name="spark" [size]="18" class="mt-0.5 shrink-0 text-accent" />
                <div class="min-w-0">
                  <p class="text-ui font-semibold text-fg">
                    {{ note.title | transloco: note.params }}
                  </p>
                  @for (reason of note.reasons; track reason) {
                    <p class="mt-0.5 text-ui text-fg">{{ reason }}</p>
                  }
                </div>
              </div>
            }

            @if (base(); as b) {
              <section
                class="rounded-card border border-border bg-surface-2 p-4 sm:p-5"
                data-testid="onb-base"
                aria-labelledby="onb-base-title"
              >
                <div class="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 id="onb-base-title" class="text-card font-bold text-fg">
                      {{ o + '.packages.base.name' | transloco }}
                    </h3>
                    <p class="mt-0.5 text-meta text-fg-muted">
                      {{ o + '.packages.base.lead' | transloco }}
                    </p>
                  </div>
                  <app-badge tone="pass">{{ o + '.packages.alwaysOn' | transloco }}</app-badge>
                </div>
                <ul class="mt-3 grid gap-1 sm:grid-cols-2">
                  @for (item of b.includes; track item) {
                    <li class="flex gap-1.5 text-ui text-fg">
                      <app-icon name="check" [size]="14" class="mt-0.5 shrink-0 text-pass" />{{
                        item
                      }}
                    </li>
                  }
                </ul>
                <p class="mt-3 text-meta text-fg-muted">
                  <span class="font-semibold">{{ o + '.packages.inMenu' | transloco }}</span>
                  {{ o + '.packages.base.menu' | transloco }}
                </p>
                <p class="mt-1 text-meta font-semibold text-fg">
                  {{
                    o + '.packages.base.price' | transloco: { price: (basePrice() | localNumber) }
                  }}
                </p>
              </section>
            }

            @for (g of groups(); track g.group) {
              <section [attr.aria-labelledby]="'onb-group-' + g.group">
                <h3 [id]="'onb-group-' + g.group" class="mb-2 text-ui font-bold text-fg">
                  {{ o + '.groups.' + g.group | transloco }}
                </h3>
                <div class="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                  @for (entry of g.items; track entry.key) {
                    <app-package-card
                      [entry]="entry"
                      [selected]="pick().has(entry.key)"
                      [recommendation]="recommendations().get(entry.key) ?? null"
                      [menu]="menuFor(entry)"
                      [disabled]="busy()"
                      (toggled)="toggle($event)"
                    />
                  }
                </div>
              </section>
            }
            @if (sharedMenu().length) {
              <p class="text-meta text-fg-muted" data-testid="onb-shared-menu">
                {{ o + '.packages.sharedMenu' | transloco: { items: sharedMenu().join(', ') } }}
              </p>
            }

            @if (addons().length) {
              <section aria-labelledby="onb-addons">
                <h3 id="onb-addons" class="mb-2 text-ui font-bold text-fg">
                  {{ o + '.groups.addons' | transloco }}
                </h3>
                <div class="grid gap-3 md:grid-cols-2">
                  @for (entry of addons(); track entry.key) {
                    <app-package-card
                      [entry]="entry"
                      [selected]="pick().has(entry.key)"
                      [disabled]="busy()"
                      (toggled)="toggle($event)"
                    />
                  }
                </div>
              </section>
            }

            @if (priceTable(); as table) {
              <details
                class="rounded-card border border-border bg-surface p-4"
                data-testid="onb-price-explainer"
              >
                <summary class="cursor-pointer text-ui font-semibold text-fg">
                  {{ o + '.price.howTitle' | transloco }}
                </summary>
                <p class="mt-2 text-ui text-fg-muted">{{ o + '.price.howBody' | transloco }}</p>
                <div class="mt-3 overflow-x-auto">
                  <table class="w-full min-w-[320px] text-left text-ui">
                    <caption class="sr-only">
                      {{
                        o + '.price.howTitle' | transloco
                      }}
                    </caption>
                    <thead>
                      <tr class="border-b border-border text-meta text-fg-muted">
                        <th scope="col" class="py-1.5 pr-3 font-semibold">
                          {{ o + '.price.choice' | transloco }}
                        </th>
                        @for (b of table.bands; track b) {
                          <th
                            scope="col"
                            class="px-2 py-1.5 text-right font-semibold"
                            [class.text-accent]="b === band()"
                          >
                            {{ o + '.price.band' | transloco: { band: b } }}
                          </th>
                        }
                      </tr>
                    </thead>
                    <tbody>
                      @for (tier of table.tiers; track tier.standards) {
                        <tr
                          class="border-b border-border last:border-0"
                          [class.bg-accent-soft]="tier.standards === tierIndex()"
                        >
                          <th scope="row" class="py-1.5 pr-3 font-medium text-fg">
                            {{ o + '.price.tiers.t' + tier.standards | transloco }}
                          </th>
                          @for (price of tier.prices; track $index) {
                            <td class="px-2 py-1.5 text-right tabular-nums text-fg">
                              {{ price | localNumber }}
                            </td>
                          }
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
                <p class="mt-2 text-meta text-fg-muted">
                  {{
                    o + '.price.addons' | transloco: { price: (table.addon_price | localNumber) }
                  }}
                  {{ o + '.price.noMore' | transloco }}
                </p>
              </details>
            }

            @if (error(); as key) {
              <app-alert>{{ key | transloco }}</app-alert>
            }

            <app-form-actions>
              <div
                start
                class="flex min-w-0 flex-col"
                data-testid="onb-summary"
                [attr.data-total]="total()"
                [attr.data-band]="band()"
                aria-live="polite"
              >
                <span class="text-meta text-fg-muted">{{ o + '.price.example' | transloco }}</span>
                <span class="text-ui font-bold whitespace-nowrap text-fg tabular-nums sm:text-body">
                  {{ o + '.price.perMonth' | transloco: { price: (total() | localNumber) } }}
                </span>
                <span class="hidden text-meta text-fg-muted sm:block">
                  {{
                    o + '.price.summary'
                      | transloco
                        : {
                            standards: picked().standards.length,
                            addons: picked().addons.length,
                            band: band(),
                          }
                  }}
                </span>
              </div>
              <app-button variant="ghost" [disabled]="busy()" (click)="goTo('start')">
                <app-icon name="back" [size]="15" />
                <span class="sr-only sm:not-sr-only">{{ o + '.back' | transloco }}</span>
              </app-button>
              <app-button [loading]="busy()" (click)="setUp()" data-testid="onb-setup">
                {{ o + '.needs.submit' | transloco }}
              </app-button>
            </app-form-actions>
          }

          @case ('ready') {
            <app-card>
              <ul class="flex flex-col divide-y divide-border" data-testid="onb-ready-lines">
                @for (line of lines(); track line.key) {
                  <li
                    class="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 first:pt-0 last:pb-0"
                  >
                    <app-icon name="checkcircle" [size]="18" class="shrink-0 text-pass" />
                    <span class="min-w-0 flex-1 text-ui text-fg">
                      @if (line.link) {
                        <a
                          [routerLink]="line.link"
                          class="hover:underline focus-visible:outline-2 focus-visible:outline-accent"
                          >{{ line.key | transloco: line.params }}</a
                        >
                      } @else {
                        {{ line.key | transloco: line.params }}
                      }
                    </span>
                    <app-badge size="sm" [tone]="line.tag === 'base' ? 'neutral' : 'accent'">{{
                      o + '.packages.' + line.tag + '.short' | transloco
                    }}</app-badge>
                  </li>
                }
              </ul>
              @if (starterFailed()) {
                <app-alert tone="info" class="mt-4 block">{{
                  o + '.ready.starterFailed' | transloco
                }}</app-alert>
              }
            </app-card>
            @if (firstThings().length) {
              <app-card data-testid="onb-first-things">
                <h2 class="mb-2 font-display text-card font-bold text-fg">
                  {{ o + '.ready.firstThings' | transloco }}
                </h2>
                <ol class="flex flex-col divide-y divide-border">
                  @for (row of firstThings(); track row.id; let i = $index) {
                    <li class="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
                      <span
                        class="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-accent-soft text-meta font-bold text-accent"
                        aria-hidden="true"
                        >{{ i + 1 }}</span
                      >
                      <span class="min-w-0 flex-1">
                        @if (row.link; as l) {
                          <a
                            [routerLink]="l.path"
                            [queryParams]="l.query"
                            class="text-ui font-medium text-fg hover:underline focus-visible:outline-2 focus-visible:outline-accent"
                            >{{ row.title }}</a
                          >
                        } @else {
                          <span class="text-ui font-medium text-fg">{{ row.title }}</span>
                        }
                        @if (row.why) {
                          <span class="block text-meta text-fg-muted">{{ row.why }}</span>
                        }
                      </span>
                    </li>
                  }
                </ol>
              </app-card>
            }
            <div class="flex flex-wrap gap-2">
              <a
                routerLink="/home"
                class="inline-flex h-10 items-center rounded-tile bg-accent px-4 text-ui font-semibold text-white hover:bg-accent-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                data-testid="onb-to-home"
                >{{ o + '.ready.toHome' | transloco }}</a
              >
              <a
                routerLink="/settings/members"
                class="inline-flex h-10 items-center rounded-tile border border-border bg-surface px-4 text-ui font-semibold text-fg hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent"
                >{{ o + '.ready.invite' | transloco }}</a
              >
              <a
                routerLink="/settings/standards"
                class="inline-flex h-10 items-center rounded-tile border border-border bg-surface px-4 text-ui font-semibold text-fg hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent"
                >{{ o + '.ready.change' | transloco }}</a
              >
            </div>
          }
        }
      }
    </div>
  `,
})
export class OnboardingWizard {
  private readonly packagesApi = inject(PackagesApi);
  private readonly store = inject(PackagesStore);
  private readonly modulesApi = inject(ModulesApi);
  private readonly selectedOrg = inject(SelectedOrgService);
  private readonly notifications = inject(NotificationService);
  private readonly language = inject(LanguageService);
  private readonly injector = inject(Injector);
  private readonly starters = inject(OnboardingStarters);
  private readonly todoApi = inject(TodoApi);
  private readonly transloco = inject(TranslocoService);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('stepHeading');

  protected readonly steps = ONBOARDING_STEPS;
  protected readonly orgId = this.selectedOrg.currentOrgId;
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly step = signal<OnboardingStep>('start');
  protected readonly stepIndex = computed(() => ONBOARDING_STEPS.indexOf(this.step()));

  private readonly profile = signal<OrgProfile | null>(null);
  private readonly setupState = signal<SetupState | null>(null);
  protected readonly packages = signal<PackagesState | null>(null);

  // Step 1.
  protected readonly orgnr = signal('');
  protected readonly orgnrError = signal<string | null>(null);
  protected readonly lookupBusy = signal(false);
  protected readonly lookupError = signal<string | null>(null);
  protected readonly facts = signal<OrgFacts | null>(null);
  protected readonly manual = signal(false);
  protected readonly editing = signal(false);
  protected readonly employeesInput = signal('');
  protected readonly industryInput = signal('');
  protected readonly usesAi = signal(false);
  private readonly recommendation = signal<RecommendResponse | null>(null);

  protected readonly factRows = computed(() => {
    const f = this.facts() ?? EMPTY_FACTS;
    const industry = f.naceCode ? `${f.industry ?? ''} (${f.naceCode})`.trim() : f.industry;
    return [
      { key: 'orgnr', value: f.orgnr },
      { key: 'industry', value: industry },
      { key: 'employees', value: f.employees === null ? null : String(f.employees) },
      { key: 'address', value: f.address },
      { key: 'dagligLeder', value: f.dagligLeder },
      { key: 'founded', value: f.orgForm },
    ];
  });

  // Step 2.
  protected readonly pick = signal<ReadonlySet<string>>(new Set());
  protected readonly picked = computed(() => splitPick(this.pick()));
  protected readonly recommendations = computed(() => recommendationMap(this.recommendation()));
  private readonly catalogue = computed(() => this.packages()?.catalogue ?? []);
  protected readonly base = computed(() => this.catalogue().find((c) => c.kind === 'base') ?? null);
  protected readonly groups = computed(() => standardGroups(this.catalogue()));
  protected readonly addons = computed(() => this.catalogue().filter((c) => c.kind === 'addon'));
  protected readonly sharedMenu = computed(() => sharedStandardMenu(this.catalogue()));
  protected readonly priceTable = computed(
    () => this.packages()?.price.table ?? this.recommendation()?.price.table ?? null,
  );
  /** Price band: the confirmed employees, else the profile's size, else the API's band. */
  protected readonly band = computed<PriceBand>(() => {
    const employees = this.facts()?.employees ?? null;
    if (employees !== null) {
      return bandFor(employees);
    }
    return priceBandForSize(this.profile()?.size_band) ?? this.packages()?.price.band ?? '1-10';
  });
  protected readonly tierIndex = computed(() => Math.min(this.picked().standards.length, 2));
  protected readonly total = computed(() => {
    const table = this.priceTable();
    const p = this.picked();
    return table ? priceFor(table, this.band(), p.standards.length, p.addons.length) : 0;
  });
  protected readonly basePrice = computed(() => {
    const table = this.priceTable();
    return table ? priceFor(table, this.band(), 0, 0) : 0;
  });
  protected readonly recommendationNote = computed(() => {
    const rec = this.recommendation();
    if (!rec) {
      return null;
    }
    const recommended = rec.recommended.map((r) => r.name);
    const sector = rec.basis.sector_label;
    return {
      title: recommended.length
        ? 'onboarding.needs.noteRecommended'
        : 'onboarding.needs.noteBaseOnly',
      params: { sector: sector ?? '', standards: recommended.join(', ') },
      reasons: rec.recommended.map((r) => `${r.name}: ${r.reason}`),
    };
  });

  // Step 3.
  protected readonly lines = signal<readonly ReadyLine[]>([]);
  protected readonly starterFailed = signal(false);
  /** The Å gjøre feed after setup (work first, then suggestions), for "3 ting å gjøre først". */
  private readonly firstItems = signal<readonly TodoItem[]>([]);
  protected readonly firstThings = computed<TodoRow[]>(() => {
    const items = this.firstItems();
    if (!items.length) return [];
    const t = (key: string, params?: Record<string, unknown>) =>
      this.language.translate(key, params);
    const ctx: TodoFormatContext = {
      t,
      has: (key) => t(key) !== key,
      lang: this.language.active(),
      orgId: this.orgId() ?? '',
    };
    const { main, suggestions } = splitSuggestions(items);
    return [...main, ...suggestions].slice(0, FIRST_THINGS).map((i) => todoRow(i, ctx));
  });
  private readonly requestedScopes = new Set<string>();

  constructor() {
    effect(() => {
      const orgId = this.orgId();
      untracked(() => {
        if (orgId) {
          this.load(orgId);
        }
      });
    });
  }

  protected menuFor(entry: PackageCatalogueEntry): string[] {
    return ownMenu(entry, this.sharedMenu());
  }

  protected toggle(key: string): void {
    this.pick.update((set) => {
      const next = new Set(set);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }

  protected enterManually(): void {
    this.manual.set(true);
    this.editing.set(true);
    this.lookupError.set(null);
    if (!this.facts()) {
      this.prefillInputs(null);
    }
  }

  protected startCorrecting(): void {
    this.prefillInputs(this.facts());
    this.editing.set(true);
  }

  /** Step 1: look the org number up; facts and a recommendation come back together. */
  protected lookup(): void {
    const orgId = this.orgId();
    const number = cleanOrgnr(this.orgnr());
    if (!orgId || this.lookupBusy()) {
      return;
    }
    if (!isValidOrgnr(number)) {
      this.orgnrError.set('onboarding.start.errors.invalid');
      return;
    }
    this.orgnrError.set(null);
    this.lookupError.set(null);
    this.lookupBusy.set(true);
    this.packagesApi.recommend(orgId, { orgnr: number }).subscribe({
      next: (res) => {
        this.lookupBusy.set(false);
        this.recommendation.set(res);
        if (res.registry) {
          this.facts.set(factsFromRegistry(res.registry));
          this.manual.set(false);
          this.editing.set(false);
        } else {
          this.failLookup(res.registry_error, number);
        }
      },
      error: () => {
        this.lookupBusy.set(false);
        this.failLookup('registry_unavailable', number);
      },
    });
  }

  private failLookup(code: string | null, number: string): void {
    this.lookupError.set(
      code === 'invalid_orgnr'
        ? 'onboarding.start.errors.invalid'
        : code === 'orgnr_not_found'
          ? 'onboarding.start.errors.notFound'
          : 'onboarding.start.errors.unavailable',
    );
    this.facts.set(null);
    this.manual.set(true);
    this.editing.set(true);
    this.prefillInputs({ ...EMPTY_FACTS, orgnr: number });
  }

  /** Step 1 -> 2: apply corrections, recommend, save changed profile facts. */
  protected confirmFacts(): void {
    const orgId = this.orgId();
    if (!orgId || this.busy()) {
      return;
    }
    const facts = this.editing() ? this.correctedFacts() : this.facts();
    if (!facts) {
      return;
    }
    this.facts.set(facts.name || facts.orgnr ? facts : null);
    this.error.set(null);
    this.busy.set(true);
    const needsRecommend = this.editing() || !this.recommendation();
    const body: RecommendRequest = {
      ...(facts.orgnr ? { orgnr: facts.orgnr } : {}),
      ...(facts.naceCode ? { nace: facts.naceCode } : {}),
      ...(facts.employees !== null ? { employees: facts.employees } : {}),
      ...(facts.industry ? { industry: facts.industry } : {}),
      ...(this.usesAi() ? { uses_ai: true } : {}),
    };
    const recommend$: Observable<RecommendResponse | null> = needsRecommend
      ? this.packagesApi.recommend(orgId, body).pipe(catchError(() => of(this.recommendation())))
      : of(this.recommendation());
    forkJoin([recommend$, this.saveProfile(orgId, facts)]).subscribe(([rec]) => {
      this.busy.set(false);
      this.recommendation.set(rec);
      this.editing.set(false);
      this.pick.set(
        initialPick(this.packages()?.selected ?? [], !!this.setupState()?.completed_at, rec),
      );
      this.goTo('needs');
    });
  }

  /** Step 2 -> 3: PUT the selection (always), stamp the setup, create starters (first run). */
  protected setUp(): void {
    const orgId = this.orgId();
    if (!orgId || this.busy()) {
      return;
    }
    const firstRun = !this.setupState()?.completed_at;
    const { standards, addons } = this.picked();
    this.error.set(null);
    this.busy.set(true);
    this.store
      .replace(orgId, { standards, addons, source: 'onboarding' })
      .pipe(
        switchMap((change) =>
          this.modulesApi.completeSetup(orgId, { modules: [], step: 'done' }).pipe(
            catchError(() => of(null)),
            map((done) => ({ change, done })),
          ),
        ),
        switchMap(({ change, done }) =>
          (firstRun
            ? this.starters.run(
                orgId,
                new Set(change.enabled_modules),
                this.selectedOrg.currentOrg()?.permissions ?? [],
              )
            : of(NO_OUTCOME)
          ).pipe(map((starters) => ({ change, done, starters }))),
        ),
      )
      .subscribe({
        next: ({ change, done, starters }) => this.finished(change, done, starters),
        error: () => {
          this.busy.set(false);
          this.error.set('onboarding.needs.errors.save');
        },
      });
  }

  private finished(
    change: PackagesChange,
    done: { completed_at: string } | null,
    starters: SetupOutcome,
  ): void {
    this.busy.set(false);
    this.packages.set(change);
    if (done) {
      this.setupState.set({ completed_at: done.completed_at, step: 'done' });
    }
    this.starterFailed.set(starters.failed);
    this.lines.set(
      readyLines(change.standards, change.addons, starters, new Set(change.enabled_modules)),
    );
    this.loadFirstThings(this.orgId());
    this.notifications.success('onboarding.ready.toast');
    this.goTo('ready');
  }

  /** "3 ting å gjøre først": the feed right after setup; nothing shows when it is empty. */
  private loadFirstThings(orgId: string | null): void {
    this.firstItems.set([]);
    if (!orgId) return;
    this.todoApi
      .list(orgId, 'all', this.language.active(), { limit: 20 })
      .pipe(catchError(() => of(null)))
      .subscribe((list) => {
        if (!list || this.orgId() !== orgId) return;
        const items = list.items;
        // Their keys live in the home / tasks / todo files and in module scopes.
        const lang = this.language.active();
        for (const scope of ['home', 'tasks', 'todo', ...todoScopes(items)]) {
          const path = `${scope}/${lang}`;
          if (this.requestedScopes.has(path)) continue;
          this.requestedScopes.add(path);
          this.transloco.load(path).subscribe({ error: () => undefined });
        }
        this.firstItems.set(items);
      });
  }

  protected goTo(step: OnboardingStep): void {
    const changed = this.step() !== step;
    this.step.set(step);
    this.error.set(null);
    if (changed) {
      afterNextRender(() => this.heading()?.nativeElement.focus(), { injector: this.injector });
    }
  }

  private correctedFacts(): OrgFacts {
    const base = this.facts() ?? { ...EMPTY_FACTS, orgnr: cleanOrgnr(this.orgnr()) || null };
    const raw = this.employeesInput().trim();
    const employees = raw === '' ? null : Math.max(0, Math.round(Number(raw)));
    const industry = this.industryInput().trim() || null;
    const industryChanged = industry !== base.industry;
    return {
      ...base,
      employees: Number.isFinite(employees as number) ? employees : null,
      industry,
      // A corrected industry text replaces the register's NACE code in the recommendation.
      naceCode: industryChanged ? null : base.naceCode,
    };
  }

  private prefillInputs(facts: OrgFacts | null): void {
    const profile = this.profile();
    this.employeesInput.set(facts?.employees != null ? String(facts.employees) : '');
    this.industryInput.set(facts?.industry ?? profile?.industry ?? '');
    this.usesAi.set(this.packages()?.selected.includes('ai') ?? false);
  }

  /** Saves org number, industry, size and address to the profile when they changed. */
  private saveProfile(orgId: string, facts: OrgFacts): Observable<unknown> {
    const profile = this.profile();
    if (!profile) {
      return of(null);
    }
    const next = {
      ...profile,
      org_number: facts.orgnr ?? profile.org_number ?? null,
      industry: facts.industry ?? profile.industry,
      size_band: sizeBandFor(facts.employees) ?? profile.size_band,
      address: facts.address ?? profile.address ?? null,
    };
    const changed =
      next.org_number !== (profile.org_number ?? null) ||
      next.industry !== profile.industry ||
      next.size_band !== profile.size_band ||
      next.address !== (profile.address ?? null);
    if (!changed) {
      return of(null);
    }
    return this.modulesApi.updateProfile(orgId, toProfileUpdate(next)).pipe(
      map((saved) => {
        this.profile.set(saved);
        return saved;
      }),
      // The profile facts are a convenience; never block onboarding on them.
      catchError(() => of(null)),
    );
  }

  private load(orgId: string): void {
    this.loading.set(true);
    this.step.set('start');
    forkJoin([
      this.modulesApi.getProfile(orgId).pipe(catchError(() => of(emptyProfile(orgId)))),
      this.modulesApi.setup(orgId).pipe(catchError(() => of(null))),
      // The shared store (also behind the menu) holds the selection; no second GET.
      this.store.ensureLoaded(),
    ]).subscribe(([profile, state]) => {
      if (this.orgId() !== orgId) {
        return;
      }
      const packages = this.store.state();
      this.profile.set(profile);
      this.setupState.set(state);
      this.packages.set(packages);
      this.pick.set(new Set(packages?.selected ?? []));
      this.orgnr.set(profile.org_number ?? '');
      this.loading.set(false);
      if (profile.org_number && isValidOrgnr(profile.org_number)) {
        this.lookup();
      }
    });
  }
}
