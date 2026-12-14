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
import { AcceptedSuggestion, FormSuggest } from '../../../shared/ask/form-suggest';
import { SuggestFieldSpec, suggestDefs, suggestPatch } from '../../../shared/ask/form-suggest-map';
import { EntityChip } from '../../../shared/kit/entity-chip';
import { Button } from '../../../shared/ui/button/button';
import { DateInput } from '../../../shared/ui/date-input/date-input';
import { ErrorState } from '../../../shared/ui/error-state/error-state';
import { FormActions } from '../../../shared/ui/form-actions/form-actions';
import { FormSection } from '../../../shared/ui/form-section/form-section';
import { Icon } from '../../../shared/ui/icon/icon';
import { LoadingState } from '../../../shared/ui/loading-state/loading-state';
import { PageHeader } from '../../../shared/ui/page-header/page-header';
import { StatusBadge } from '../../../shared/ui/status-badge/status-badge';
import { LinkedRef, PPE_CATEGORIES } from '../data/hse.models';
import { textOrNull } from '../hse-format';
import { HseRecordPicker } from '../shared/record-picker';
import { HSE_MODULE, HSE_ROOT_CRUMB, HseDirectorySelect, HseField } from '../shared/hse-shared';
import {
  CHEMICALS_CRUMB,
  CHEMICALS_ENTITY,
  CHEMICALS_LINK,
  exposurePreview,
  localized,
} from './chemicals-format';
import { ChemicalsApi, chemicalErrorKey } from './data/chemicals-api';
import {
  CHEMICAL_STATUSES,
  Chemical,
  ChemicalCatalogue,
  ChemicalCreate,
  ChemicalStatus,
  GHS_PICTOGRAMS,
  QUANTITY_CLASSES,
  QuantityClass,
  SIGNAL_WORDS,
  SignalWord,
} from './data/chemicals.models';
import { GhsBadge } from './ui/ghs-badge';
import { StatementOption, StatementPicker } from './ui/statement-picker';

/** The fields the form suggestion (`hse.chemical`) may fill. */
export const CHEMICAL_SUGGEST_FIELDS: readonly SuggestFieldSpec[] = [
  { name: 'name', labelKey: 'chemicals.fields.name', type: 'text' },
  { name: 'producer', labelKey: 'chemicals.fields.producer', type: 'text' },
  {
    name: 'signal_word',
    labelKey: 'chemicals.fields.signal_word',
    type: 'enum',
    options: SIGNAL_WORDS,
    enumPrefix: 'chemicals.signalWord.',
  },
  {
    name: 'pictograms',
    labelKey: 'chemicals.fields.pictograms',
    type: 'multi',
    options: GHS_PICTOGRAMS,
  },
  { name: 'hazard_statements', labelKey: 'chemicals.fields.hazard_statements', type: 'multi' },
  {
    name: 'precautionary_statements',
    labelKey: 'chemicals.fields.precautionary_statements',
    type: 'multi',
  },
  {
    name: 'required_ppe',
    labelKey: 'chemicals.fields.required_ppe',
    type: 'multi',
    options: PPE_CATEGORIES,
    enumPrefix: 'hse.ppeCategory.',
  },
  { name: 'use_description', labelKey: 'chemicals.fields.use_description', type: 'long' },
  { name: 'exposure_measures', labelKey: 'chemicals.fields.exposure_measures', type: 'long' },
];

/** The form's values (what the inputs hold). */
export interface ChemicalDraft {
  name: string;
  producer: string;
  supplier: LinkedRef | null;
  cas_number: string;
  use_description: string;
  location: string;
  department_id: string;
  quantity_class: QuantityClass | '';
  quantity_note: string;
  signal_word: SignalWord | '';
  pictograms: readonly string[];
  hazard_statements: readonly string[];
  precautionary_statements: readonly string[];
  sds_date: string;
  sds_revision_due: string;
  exposure_likelihood: number | null;
  exposure_consequence: number | null;
  exposure_measures: string;
  risk: LinkedRef | null;
  required_ppe: readonly string[];
  ppe_items: readonly LinkedRef[];
  substitution_assessed: boolean;
  substitution_note: string;
  responsible_user_id: string;
  responsible_name: string | null;
  status: ChemicalStatus;
  notes: string;
}

export const EMPTY_CHEMICAL_DRAFT: ChemicalDraft = {
  name: '',
  producer: '',
  supplier: null,
  cas_number: '',
  use_description: '',
  location: '',
  department_id: '',
  quantity_class: '',
  quantity_note: '',
  signal_word: '',
  pictograms: [],
  hazard_statements: [],
  precautionary_statements: [],
  sds_date: '',
  sds_revision_due: '',
  exposure_likelihood: null,
  exposure_consequence: null,
  exposure_measures: '',
  risk: null,
  required_ppe: [],
  ppe_items: [],
  substitution_assessed: false,
  substitution_note: '',
  responsible_user_id: '',
  responsible_name: null,
  status: 'in_use',
  notes: '',
};

/** The form values of a saved chemical. */
export function draftOf(c: Chemical): ChemicalDraft {
  const ref = (id: string | null, r: LinkedRef | null): LinkedRef | null =>
    r ?? (id ? { id, code: null, title: null, url: null } : null);
  return {
    name: c.name,
    producer: c.producer ?? '',
    supplier: ref(c.supplier_id, c.supplier),
    cas_number: c.cas_number ?? '',
    use_description: c.use_description ?? '',
    location: c.location ?? '',
    department_id: c.department_id ?? '',
    quantity_class: c.quantity_class ?? '',
    quantity_note: c.quantity_note ?? '',
    signal_word: c.signal_word ?? '',
    pictograms: c.pictograms ?? [],
    hazard_statements: c.hazard_statements ?? [],
    precautionary_statements: c.precautionary_statements ?? [],
    sds_date: c.sds_date ?? '',
    sds_revision_due: c.sds_revision_due ?? '',
    exposure_likelihood: c.exposure_likelihood,
    exposure_consequence: c.exposure_consequence,
    exposure_measures: c.exposure_measures ?? '',
    risk: ref(c.risk_id, c.risk),
    required_ppe: c.required_ppe ?? [],
    ppe_items: c.ppe_items?.length
      ? c.ppe_items
      : (c.ppe_item_ids ?? []).map((id) => ({ id, code: null, title: null, url: null })),
    substitution_assessed: !!c.substitution_assessed,
    substitution_note: c.substitution_note ?? '',
    responsible_user_id: c.responsible?.id ?? c.responsible_user_id ?? '',
    responsible_name: c.responsible?.name ?? null,
    status: c.status,
    notes: c.notes ?? '',
  };
}

/**
 * The request body of a draft. `sds_revision_due` is only sent when the user set it
 * (or changed it): left out, the server sets it to the SDS date + 3 years.
 */
export function chemicalBody(d: ChemicalDraft, sendRevisionDue: boolean): ChemicalCreate {
  const body: ChemicalCreate = {
    name: d.name.trim(),
    producer: textOrNull(d.producer),
    supplier_id: d.supplier?.id ?? null,
    cas_number: textOrNull(d.cas_number),
    use_description: textOrNull(d.use_description),
    location: textOrNull(d.location),
    department_id: d.department_id || null,
    quantity_class: d.quantity_class || null,
    quantity_note: textOrNull(d.quantity_note),
    signal_word: d.signal_word || null,
    pictograms: [...d.pictograms],
    hazard_statements: [...d.hazard_statements],
    precautionary_statements: [...d.precautionary_statements],
    sds_date: d.sds_date || null,
    exposure_likelihood: d.exposure_likelihood,
    exposure_consequence: d.exposure_consequence,
    exposure_measures: textOrNull(d.exposure_measures),
    risk_id: d.risk?.id ?? null,
    required_ppe: [...d.required_ppe],
    ppe_item_ids: d.ppe_items.map((p) => p.id),
    substitution_assessed: d.substitution_assessed,
    substitution_note: textOrNull(d.substitution_note),
    responsible_user_id: d.responsible_user_id || null,
    status: d.status,
    notes: textOrNull(d.notes),
  };
  return sendRevisionDue ? { ...body, sds_revision_due: d.sds_revision_due || null } : body;
}

/** Statement options in the UI language. */
function options(
  list: ChemicalCatalogue['hazard_statements'] | undefined,
  lang: string,
): StatementOption[] {
  return (list ?? []).map((s) => ({ code: s.code, text: localized(s.text, lang) }));
}

const SCALE = [1, 2, 3, 4, 5] as const;

/**
 * `/hse/chemicals/new` and `/hse/chemicals/:id/edit`: a chemical in the register,
 * on the form anatomy (docs/ux-guide.md §2.4). Product (with the assistant's
 * proposal from the product name), hazard labelling (signal word, pictogram grid,
 * searchable H / P statements from the catalogue), the safety data sheet dates,
 * exposure and measures (L × C with a live level, risk, PPE), substitution and
 * responsibility. The SDS file itself is attached on the record page.
 */
@Component({
  selector: 'app-chemical-editor',
  imports: [
    RouterLink,
    TranslocoPipe,
    Button,
    DateInput,
    EntityChip,
    ErrorState,
    FormActions,
    FormSection,
    FormSuggest,
    GhsBadge,
    HseDirectorySelect,
    HseField,
    HseRecordPicker,
    Icon,
    LoadingState,
    PageHeader,
    StatementPicker,
    StatusBadge,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-[808px] px-4 pt-6 pb-12 sm:px-8 sm:pt-7">
      <app-page-header
        [titleKey]="id() ? 'chemicals.edit.title' : 'chemicals.edit.newTitle'"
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
            [title]="'chemicals.edit.productSection' | transloco"
            [description]="'chemicals.edit.productSectionHint' | transloco"
          >
            <app-form-suggest
              class="sm:col-span-2"
              suggestKey="hse.chemical"
              labelKey="chemicals.suggest.label"
              [fields]="suggestFields()"
              [values]="suggestValues()"
              [context]="{ from: 'hse.chemicals' }"
              [editing]="!!id()"
              [titleOnly]="!!d.name.trim() && !d.hazard_statements.length"
              (applied)="applySuggestion($event)"
            >
              <span suggest-actions class="text-meta text-warn-ink" data-testid="suggest-verify">
                {{ 'chemicals.suggest.verify' | transloco }}
              </span>
            </app-form-suggest>

            <app-hse-field
              span="full"
              labelKey="chemicals.fields.name"
              inputId="chem-name"
              [required]="true"
              hintKey="chemicals.edit.nameHint"
              [errorKey]="submitted() && !d.name.trim() ? 'chemicals.errors.name_required' : null"
            >
              <input
                id="chem-name"
                type="text"
                required
                maxlength="200"
                autocomplete="off"
                [value]="d.name"
                (input)="set('name', $any($event.target).value)"
                [attr.aria-invalid]="submitted() && !d.name.trim()"
                data-testid="chem-name"
              />
            </app-hse-field>
            <app-hse-field labelKey="chemicals.fields.producer" inputId="chem-producer">
              <input
                id="chem-producer"
                type="text"
                maxlength="200"
                [value]="d.producer"
                (input)="set('producer', $any($event.target).value)"
              />
            </app-hse-field>
            <app-hse-field
              labelKey="chemicals.fields.cas_number"
              inputId="chem-cas"
              hintKey="chemicals.edit.casHint"
            >
              <input
                id="chem-cas"
                type="text"
                maxlength="64"
                [value]="d.cas_number"
                (input)="set('cas_number', $any($event.target).value)"
              />
            </app-hse-field>
            <app-hse-field span="full" labelKey="chemicals.fields.supplier" inputId="chem-supplier">
              <app-hse-record-picker
                entityType="supplier"
                inputId="chem-supplier"
                placeholderKey="chemicals.edit.supplierPlaceholder"
                [value]="d.supplier"
                (valueChange)="set('supplier', $event)"
                testId="chem-supplier"
              />
            </app-hse-field>
            <app-hse-field
              span="full"
              labelKey="chemicals.fields.use_description"
              inputId="chem-use"
              hintKey="chemicals.edit.useHint"
            >
              <textarea
                id="chem-use"
                rows="3"
                [value]="d.use_description"
                (input)="set('use_description', $any($event.target).value)"
              ></textarea>
            </app-hse-field>
            <app-hse-field
              labelKey="chemicals.fields.location"
              inputId="chem-location"
              hintKey="chemicals.edit.locationHint"
            >
              <input
                id="chem-location"
                type="text"
                maxlength="200"
                [value]="d.location"
                (input)="set('location', $any($event.target).value)"
              />
            </app-hse-field>
            <app-hse-field labelKey="hse.common.department" inputId="chem-department">
              <app-hse-directory-select
                inputId="chem-department"
                kind="department"
                [value]="d.department_id"
                (valueChange)="set('department_id', $event)"
              />
            </app-hse-field>
            <app-hse-field labelKey="chemicals.fields.quantity_class" inputId="chem-qclass">
              <select
                id="chem-qclass"
                (change)="set('quantity_class', $any($event.target).value)"
                data-testid="chem-qclass"
              >
                <option value="" [selected]="!d.quantity_class">
                  {{ 'hse.common.none' | transloco }}
                </option>
                @for (q of quantityClasses; track q) {
                  <option [value]="q" [selected]="q === d.quantity_class">
                    {{ 'chemicals.quantityClass.' + q | transloco }}
                  </option>
                }
              </select>
            </app-hse-field>
            <app-hse-field
              labelKey="chemicals.fields.quantity_note"
              inputId="chem-qnote"
              hintKey="chemicals.edit.quantityNoteHint"
            >
              <input
                id="chem-qnote"
                type="text"
                maxlength="200"
                [value]="d.quantity_note"
                (input)="set('quantity_note', $any($event.target).value)"
              />
            </app-hse-field>
          </app-form-section>

          <app-form-section
            [title]="'chemicals.edit.hazardSection' | transloco"
            [description]="'chemicals.edit.hazardSectionHint' | transloco"
          >
            @if (suggested()) {
              <p
                class="rounded-tile border border-warn/40 bg-warn-soft px-3 py-2 text-meta text-warn-ink sm:col-span-2"
                role="status"
                data-testid="suggest-applied-note"
              >
                {{ 'chemicals.suggest.appliedNote' | transloco }}
              </p>
            }
            <app-hse-field labelKey="chemicals.fields.signal_word" inputId="chem-signal">
              <select
                id="chem-signal"
                (change)="set('signal_word', $any($event.target).value)"
                data-testid="chem-signal"
              >
                <option value="" [selected]="!d.signal_word">
                  {{ 'chemicals.signalWord.none' | transloco }}
                </option>
                @for (w of signalWords; track w) {
                  <option [value]="w" [selected]="w === d.signal_word">
                    {{ 'chemicals.signalWord.' + w | transloco }}
                  </option>
                }
              </select>
            </app-hse-field>
            <fieldset class="sm:col-span-2">
              <legend class="flex min-h-6 items-center text-ui font-semibold text-fg-muted">
                {{ 'chemicals.fields.pictograms' | transloco }}
              </legend>
              <div
                class="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-3"
                data-testid="chem-pictograms"
              >
                @for (p of pictograms; track p) {
                  <button
                    type="button"
                    class="flex min-h-14 items-center gap-2 rounded-tile border px-2 text-left text-ui"
                    [class]="
                      d.pictograms.includes(p)
                        ? 'border-accent bg-accent-soft text-fg'
                        : 'border-border text-fg-muted hover:text-fg'
                    "
                    [attr.aria-pressed]="d.pictograms.includes(p)"
                    (click)="togglePictogram(p)"
                    [attr.data-testid]="'chem-pictogram-' + p"
                  >
                    <app-ghs-badge [code]="p" size="lg" [label]="pictogramName(p)" />
                    <span class="min-w-0 flex-1">{{ pictogramName(p) || p }}</span>
                  </button>
                }
              </div>
            </fieldset>
            <app-hse-field
              span="full"
              labelKey="chemicals.fields.hazard_statements"
              inputId="chem-h"
            >
              <app-statement-picker
                inputId="chem-h"
                testId="chem-h"
                placeholderKey="chemicals.picker.searchH"
                [label]="'chemicals.fields.hazard_statements' | transloco"
                [options]="hOptions()"
                [value]="d.hazard_statements"
                (valueChange)="set('hazard_statements', $event)"
              />
            </app-hse-field>
            <app-hse-field
              span="full"
              labelKey="chemicals.fields.precautionary_statements"
              inputId="chem-p"
            >
              <app-statement-picker
                inputId="chem-p"
                testId="chem-p"
                placeholderKey="chemicals.picker.searchP"
                [label]="'chemicals.fields.precautionary_statements' | transloco"
                [options]="pOptions()"
                [value]="d.precautionary_statements"
                (valueChange)="set('precautionary_statements', $event)"
              />
            </app-hse-field>
          </app-form-section>

          <app-form-section
            [title]="'chemicals.edit.sdsSection' | transloco"
            [description]="'chemicals.edit.sdsSectionHint' | transloco"
          >
            <app-hse-field labelKey="chemicals.fields.sds_date" inputId="chem-sds-date">
              <app-date-input
                inputId="chem-sds-date"
                [value]="d.sds_date"
                (valueChange)="setSdsDate($event ?? '')"
              />
            </app-hse-field>
            <app-hse-field
              labelKey="chemicals.fields.sds_revision_due"
              inputId="chem-sds-due"
              [hintKey]="revisionTouched() ? null : 'chemicals.edit.revisionHint'"
            >
              <app-date-input
                inputId="chem-sds-due"
                [value]="d.sds_revision_due"
                (valueChange)="setRevisionDue($event ?? '')"
              />
            </app-hse-field>
            <p class="flex items-start gap-2 text-meta text-fg-muted sm:col-span-2">
              <app-icon name="upload" [size]="14" class="mt-0.5 flex-none" />
              {{ (id() ? 'chemicals.edit.sdsFileEdit' : 'chemicals.edit.sdsFileNew') | transloco }}
            </p>
          </app-form-section>

          <app-form-section
            [title]="'chemicals.edit.exposureSection' | transloco"
            [description]="'chemicals.edit.exposureSectionHint' | transloco"
          >
            <app-hse-field labelKey="chemicals.fields.exposure_likelihood" inputId="chem-l">
              <select
                id="chem-l"
                (change)="setScale('exposure_likelihood', $any($event.target).value)"
                data-testid="chem-l"
              >
                <option value="" [selected]="!d.exposure_likelihood">
                  {{ 'chemicals.edit.notAssessed' | transloco }}
                </option>
                @for (n of scale; track n) {
                  <option [value]="n" [selected]="n === d.exposure_likelihood">
                    {{ 'chemicals.likelihood.' + n | transloco: { n } }}
                  </option>
                }
              </select>
            </app-hse-field>
            <app-hse-field labelKey="chemicals.fields.exposure_consequence" inputId="chem-c">
              <select
                id="chem-c"
                (change)="setScale('exposure_consequence', $any($event.target).value)"
                data-testid="chem-c"
              >
                <option value="" [selected]="!d.exposure_consequence">
                  {{ 'chemicals.edit.notAssessed' | transloco }}
                </option>
                @for (n of scale; track n) {
                  <option [value]="n" [selected]="n === d.exposure_consequence">
                    {{ 'chemicals.consequence.' + n | transloco: { n } }}
                  </option>
                }
              </select>
            </app-hse-field>
            <div
              class="flex min-h-10 flex-wrap items-center gap-2 rounded-tile bg-surface-2 px-3 py-2 text-ui sm:col-span-2"
              role="status"
              data-testid="chem-score"
            >
              @if (preview(); as pv) {
                <span class="text-fg">
                  {{ 'chemicals.edit.scoreLine' | transloco: { score: pv.score } }}
                </span>
                <app-status-badge
                  meaning="severity"
                  [value]="pv.level"
                  [labelKey]="'chemicals.exposureLevel.' + pv.level"
                />
              } @else {
                <span class="text-fg-muted">{{ 'chemicals.edit.scoreEmpty' | transloco }}</span>
              }
            </div>
            <app-hse-field
              span="full"
              labelKey="chemicals.fields.exposure_measures"
              inputId="chem-measures"
              hintKey="chemicals.edit.measuresHint"
            >
              <textarea
                id="chem-measures"
                rows="3"
                [value]="d.exposure_measures"
                (input)="set('exposure_measures', $any($event.target).value)"
              ></textarea>
            </app-hse-field>
            <app-hse-field
              span="full"
              labelKey="chemicals.fields.risk"
              inputId="chem-risk"
              hintKey="chemicals.edit.riskHint"
            >
              <app-hse-record-picker
                entityType="risk"
                inputId="chem-risk"
                placeholderKey="chemicals.edit.riskPlaceholder"
                [value]="d.risk"
                (valueChange)="set('risk', $event)"
                testId="chem-risk"
              />
            </app-hse-field>
            <fieldset class="sm:col-span-2">
              <legend class="flex min-h-6 items-center text-ui font-semibold text-fg-muted">
                {{ 'chemicals.fields.required_ppe' | transloco }}
              </legend>
              <div class="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="chem-ppe">
                @for (c of ppeCategories(); track c) {
                  <label
                    class="flex min-h-10 cursor-pointer items-center gap-2 rounded-tile border border-border px-3 text-ui text-fg"
                  >
                    <input
                      type="checkbox"
                      class="h-4 w-4 accent-[var(--accent)]"
                      [checked]="d.required_ppe.includes(c)"
                      (change)="toggleList('required_ppe', c)"
                    />
                    {{ 'hse.ppeCategory.' + c | transloco }}
                  </label>
                }
              </div>
            </fieldset>
            <app-hse-field
              span="full"
              labelKey="chemicals.fields.ppe_items"
              inputId="chem-ppe-items"
              hintKey="chemicals.edit.ppeItemsHint"
            >
              @if (d.ppe_items.length) {
                <ul class="mb-2 flex flex-col gap-1.5" data-testid="chem-ppe-items">
                  @for (p of d.ppe_items; track p.id) {
                    <li
                      class="flex min-h-10 items-center gap-2 rounded-tile border border-border px-3 py-1"
                    >
                      <span class="min-w-0 flex-1"><app-entity-chip [ref]="chip(p)" /></span>
                      <button
                        type="button"
                        class="inline-flex h-8 items-center gap-1 rounded-tile px-2 text-ui font-semibold text-fg-muted hover:bg-surface-2 hover:text-fail"
                        [attr.aria-label]="
                          'hse.picker.removeNamed' | transloco: { name: p.title || p.code }
                        "
                        (click)="removePpeItem(p.id)"
                      >
                        <app-icon name="x" [size]="13" />
                        {{ 'hse.picker.remove' | transloco }}
                      </button>
                    </li>
                  }
                </ul>
              }
              <app-hse-record-picker
                entityType="ppe_item"
                inputId="chem-ppe-items"
                placeholderKey="chemicals.edit.ppeItemsPlaceholder"
                [value]="null"
                (valueChange)="addPpeItem($event)"
                testId="chem-ppe-picker"
              />
            </app-hse-field>
          </app-form-section>

          <app-form-section
            [title]="'chemicals.edit.substitutionSection' | transloco"
            [description]="'chemicals.edit.substitutionSectionHint' | transloco"
          >
            <label
              class="flex min-h-10 cursor-pointer items-center gap-2 rounded-tile border border-border px-3 text-ui text-fg sm:col-span-2"
            >
              <input
                type="checkbox"
                class="h-4 w-4 accent-[var(--accent)]"
                [checked]="d.substitution_assessed"
                (change)="set('substitution_assessed', $any($event.target).checked)"
                data-testid="chem-substitution"
              />
              {{ 'chemicals.fields.substitution_assessed' | transloco }}
            </label>
            <app-hse-field
              span="full"
              labelKey="chemicals.fields.substitution_note"
              inputId="chem-subst-note"
              [hintKey]="
                d.substitution_assessed
                  ? 'chemicals.edit.substitutionNoteHint'
                  : 'chemicals.edit.substitutionTodoHint'
              "
            >
              <textarea
                id="chem-subst-note"
                rows="3"
                [value]="d.substitution_note"
                (input)="set('substitution_note', $any($event.target).value)"
              ></textarea>
            </app-hse-field>
          </app-form-section>

          <app-form-section
            [title]="'chemicals.edit.responsibilitySection' | transloco"
            [description]="'chemicals.edit.responsibilitySectionHint' | transloco"
          >
            <app-hse-field labelKey="chemicals.fields.responsible" inputId="chem-responsible">
              <app-hse-directory-select
                inputId="chem-responsible"
                kind="user"
                [value]="d.responsible_user_id"
                [currentName]="d.responsible_name"
                (valueChange)="set('responsible_user_id', $event)"
              />
            </app-hse-field>
            @if (id()) {
              <app-hse-field labelKey="chemicals.fields.status" inputId="chem-status">
                <select id="chem-status" (change)="set('status', $any($event.target).value)">
                  @for (s of statuses; track s) {
                    <option [value]="s" [selected]="s === d.status">
                      {{ 'chemicals.status.' + s | transloco }}
                    </option>
                  }
                </select>
              </app-hse-field>
            }
            <app-hse-field span="full" labelKey="chemicals.fields.notes" inputId="chem-notes">
              <textarea
                id="chem-notes"
                rows="3"
                [value]="d.notes"
                (input)="set('notes', $any($event.target).value)"
              ></textarea>
            </app-hse-field>
          </app-form-section>

          <app-form-actions
            [message]="
              submitted() && !d.name.trim() ? ('chemicals.edit.fixErrors' | transloco) : ''
            "
          >
            <a [routerLink]="backLink()" tabindex="-1">
              <app-button variant="secondary">{{ 'hse.common.cancel' | transloco }}</app-button>
            </a>
            <app-button
              type="submit"
              [loading]="saving()"
              [disabled]="saving()"
              data-testid="chem-save"
            >
              {{ (id() ? 'hse.common.save' : 'chemicals.edit.create') | transloco }}
            </app-button>
          </app-form-actions>
        </form>
      }
    </div>
  `,
})
export class ChemicalEditor implements HasUnsavedChanges {
  private readonly api = inject(ChemicalsApi);
  private readonly selectedOrg = inject(SelectedOrgService);
  private readonly router = inject(Router);
  private readonly notifications = inject(NotificationService);
  private readonly language = inject(LanguageService);

  readonly id = input<string | undefined>(undefined);

  protected readonly quantityClasses = QUANTITY_CLASSES;
  protected readonly signalWords = SIGNAL_WORDS;
  protected readonly pictograms = GHS_PICTOGRAMS;
  protected readonly statuses = CHEMICAL_STATUSES;
  protected readonly scale = SCALE;

  protected readonly state = signal<'loading' | 'ready' | 'error'>(
    inject(ActivatedRoute).snapshot.paramMap.has('id') ? 'loading' : 'ready',
  );
  protected readonly code = signal('');
  protected readonly draft = signal<ChemicalDraft>(EMPTY_CHEMICAL_DRAFT);
  protected readonly catalogue = signal<ChemicalCatalogue | null>(null);
  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  /** The user set the revision date themselves (else the server derives it). */
  protected readonly revisionTouched = signal(false);
  /** Hazard fields were filled from a suggestion (shows the "verify" note). */
  protected readonly suggested = signal(false);
  private initial = JSON.stringify(EMPTY_CHEMICAL_DRAFT);
  private saved = false;

  protected readonly breadcrumbs = computed(() => {
    const id = this.id();
    return id
      ? [
          HSE_ROOT_CRUMB,
          CHEMICALS_CRUMB,
          { label: this.code() || '…', link: [CHEMICALS_LINK, id] },
          { labelKey: 'hse.common.edit' },
        ]
      : [HSE_ROOT_CRUMB, CHEMICALS_CRUMB, { labelKey: 'chemicals.edit.newTitle' }];
  });
  protected readonly backLink = computed(() => {
    const id = this.id();
    return id ? [CHEMICALS_LINK, id] : [CHEMICALS_LINK];
  });
  protected readonly hOptions = computed(() =>
    options(this.catalogue()?.hazard_statements, this.language.active()),
  );
  protected readonly pOptions = computed(() =>
    options(this.catalogue()?.precautionary_statements, this.language.active()),
  );
  protected readonly ppeCategories = computed<readonly string[]>(() => {
    const fromServer = this.catalogue()?.ppe_categories ?? [];
    return fromServer.length ? fromServer : PPE_CATEGORIES;
  });
  protected readonly preview = computed(() =>
    exposurePreview(this.draft().exposure_likelihood, this.draft().exposure_consequence),
  );
  protected readonly suggestFields = computed(() =>
    suggestDefs(CHEMICAL_SUGGEST_FIELDS, (key, params) => this.language.translate(key, params)),
  );
  protected readonly suggestValues = computed(() => {
    const d = this.draft();
    return {
      name: d.name || null,
      producer: d.producer || null,
      signal_word: d.signal_word || null,
      pictograms: d.pictograms,
      hazard_statements: d.hazard_statements,
      precautionary_statements: d.precautionary_statements,
      required_ppe: d.required_ppe,
      use_description: d.use_description || null,
      exposure_measures: d.exposure_measures || null,
    };
  });

  constructor() {
    providePageContext(() => ({
      module: HSE_MODULE,
      entityType: CHEMICALS_ENTITY,
      entityId: this.id() ?? null,
      view: this.id() ? 'edit' : 'new',
      title: this.draft().name || this.language.translate('chemicals.edit.newTitle'),
    }));
    effect(() => {
      const orgId = this.selectedOrg.currentOrgId();
      const id = this.id();
      untracked(() => {
        if (orgId) {
          this.api.catalogue(orgId).subscribe({
            next: (c) => this.catalogue.set(c),
            error: () => this.catalogue.set(null),
          });
        }
        if (id) {
          this.load(orgId, id);
        }
      });
    });
  }

  hasUnsavedChanges(): boolean {
    return !this.saved && this.state() === 'ready' && JSON.stringify(this.draft()) !== this.initial;
  }

  private load(orgId: string | null, id: string): void {
    if (!orgId) {
      return;
    }
    this.state.set('loading');
    this.api.get(orgId, id).subscribe({
      next: (c) => {
        const d = draftOf(c);
        this.code.set(c.code);
        this.draft.set(d);
        this.initial = JSON.stringify(d);
        this.revisionTouched.set(false);
        this.state.set('ready');
      },
      error: () => this.state.set('error'),
    });
  }

  protected reload(): void {
    const id = this.id();
    if (id) {
      this.load(this.selectedOrg.currentOrgId(), id);
    }
  }

  protected set<K extends keyof ChemicalDraft>(key: K, value: ChemicalDraft[K]): void {
    this.draft.update((d) => ({ ...d, [key]: value }));
  }

  protected setScale(key: 'exposure_likelihood' | 'exposure_consequence', raw: string): void {
    const n = Number(raw);
    this.set(key, Number.isInteger(n) && n >= 1 && n <= 5 ? n : null);
  }

  /** A new SDS date: the revision date follows it (server default) unless set by hand. */
  protected setSdsDate(day: string): void {
    this.draft.update((d) => ({
      ...d,
      sds_date: day,
      sds_revision_due: this.revisionTouched() ? d.sds_revision_due : '',
    }));
  }

  protected setRevisionDue(day: string): void {
    this.revisionTouched.set(true);
    this.set('sds_revision_due', day);
  }

  protected togglePictogram(code: string): void {
    this.toggleList('pictograms', code);
  }

  protected toggleList(key: 'pictograms' | 'required_ppe', value: string): void {
    this.draft.update((d) => {
      const list = d[key];
      return {
        ...d,
        [key]: list.includes(value) ? list.filter((v) => v !== value) : [...list, value],
      };
    });
  }

  protected addPpeItem(ref: LinkedRef | null): void {
    if (ref && !this.draft().ppe_items.some((p) => p.id === ref.id)) {
      this.set('ppe_items', [...this.draft().ppe_items, ref]);
    }
  }

  protected removePpeItem(id: string): void {
    this.set(
      'ppe_items',
      this.draft().ppe_items.filter((p) => p.id !== id),
    );
  }

  protected chip(p: LinkedRef) {
    return {
      entity_type: 'ppe_item',
      entity_id: p.id,
      title: p.title ?? p.code ?? '',
      code: p.code,
      url: p.url,
    };
  }

  protected pictogramName(code: string): string {
    const p = this.catalogue()?.pictograms.find((x) => x.code === code);
    return p ? localized(p.label, this.language.active()) : '';
  }

  /** Accepted suggestions fill the form; nothing is saved until "Save". */
  protected applySuggestion(accepted: AcceptedSuggestion): void {
    const known = (list: readonly StatementOption[]) => {
      const codes = new Set(list.map((o) => o.code));
      return (values: unknown) =>
        Array.isArray(values)
          ? values.filter(
              (v): v is string => typeof v === 'string' && (!codes.size || codes.has(v)),
            )
          : undefined;
    };
    const patch = suggestPatch(CHEMICAL_SUGGEST_FIELDS, accepted) as Partial<ChemicalDraft>;
    const h = known(this.hOptions())(patch.hazard_statements);
    const p = known(this.pOptions())(patch.precautionary_statements);
    const next: Partial<ChemicalDraft> = { ...patch };
    if (h) {
      next.hazard_statements = h;
    }
    if (p) {
      next.precautionary_statements = p;
    }
    this.draft.update((d) => ({ ...d, ...next }));
    if (
      ['signal_word', 'pictograms', 'hazard_statements', 'precautionary_statements'].some(
        (k) => k in patch,
      )
    ) {
      this.suggested.set(true);
    }
  }

  protected save(): void {
    this.submitted.set(true);
    const orgId = this.selectedOrg.currentOrgId();
    const d = this.draft();
    if (!orgId || !d.name.trim() || this.saving()) {
      return;
    }
    this.saving.set(true);
    const id = this.id();
    const body = chemicalBody(d, this.revisionTouched());
    const request = id ? this.api.update(orgId, id, body) : this.api.create(orgId, body);
    request.subscribe({
      next: (c) => {
        this.saving.set(false);
        this.saved = true;
        this.notifications.success(id ? 'hse.common.saved' : 'chemicals.created', {
          code: c.code,
        });
        void this.router.navigate([CHEMICALS_LINK, c.id]);
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.notifications.error(chemicalErrorKey(error));
      },
    });
  }
}
