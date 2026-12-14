import { ChangeDetectionStrategy, Component, Signal, computed, inject, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { SelectedOrgService } from '../../../core/org/selected-org.service';
import { Icon } from '../../../shared/ui/icon/icon';
import { ModuleNavItem } from '../../../shared/ui/module-nav/module-nav';
import { Breadcrumb } from '../../../shared/ui/page-header/page-header';
import { ExposureRef, ExposureType } from './data/health-surveillance.models';

/** Portal root of the register. */
export const HS_ROOT = '/people/health-surveillance';

/** The entity type the backend registers the records under (requirement links). */
export const HS_ENTITY_TYPE = 'health_surveillance';

export const HS_NAV: readonly ModuleNavItem[] = [
  { labelKey: 'healthSurveillance.nav.register', link: HS_ROOT, exact: true },
  { labelKey: 'healthSurveillance.nav.mine', link: `${HS_ROOT}/mine` },
  { labelKey: 'healthSurveillance.nav.exposures', link: `${HS_ROOT}/exposures` },
];

/** Members without `hse:health_read` only see their own schedule. */
export const HS_NAV_MINE_ONLY: readonly ModuleNavItem[] = [
  { labelKey: 'healthSurveillance.nav.mine', link: `${HS_ROOT}/mine` },
];

export const HS_PEOPLE_CRUMB: Breadcrumb = {
  labelKey: 'nav.areas.people.label',
  link: '/people',
};
export const HS_ROOT_CRUMB: Breadcrumb = {
  labelKey: 'healthSurveillance.title',
  link: HS_ROOT,
};

export interface HsPermissions {
  readonly read: Signal<boolean>;
  readonly write: Signal<boolean>;
}

/** Reactive health-surveillance permissions in the selected org (injection context). */
export function injectHsPermissions(): HsPermissions {
  const org = inject(SelectedOrgService);
  const has = (key: string) => computed(() => (org.currentOrg()?.permissions ?? []).includes(key));
  return { read: has('hse:health_read'), write: has('hse:health_write') };
}

/**
 * The name of an exposure type: the translated built-in name
 * (`healthSurveillance.exposures.<key>`) or the organisation's own name.
 */
@Component({
  selector: 'app-hs-exposure-name',
  imports: [TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (exposure(); as e) {
    @if (e.builtin || !e.name) {
      {{ 'healthSurveillance.exposures.' + e.key | transloco }}
    } @else {
      {{ e.name }}
    }
  }`,
})
export class HsExposureName {
  readonly exposure = input<ExposureRef | ExposureType | null | undefined>(null);
}

/** One-line privacy note: only planning and status are stored, never health data. */
@Component({
  selector: 'app-hs-privacy-note',
  imports: [TranslocoPipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <p
      class="flex items-start gap-2 rounded-tile border border-border bg-surface-2 px-3 py-2 text-ui text-fg-muted"
      data-testid="hs-privacy-note"
    >
      <app-icon name="lock" [size]="15" class="mt-0.5 flex-none" />
      <span>{{ 'healthSurveillance.privacy.note' | transloco }}</span>
    </p>
  `,
})
export class HsPrivacyNote {}

/**
 * The restricted free note ("Begrenset"): shown only to users with
 * `hse:health_write`; others see that a restricted note exists, never its text.
 */
@Component({
  selector: 'app-hs-restricted-note',
  imports: [TranslocoPipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (restricted() || note()) {
      <section
        class="rounded-card border border-dashed border-warn bg-warn-soft/40 p-4"
        [attr.aria-label]="'healthSurveillance.note.title' | transloco"
        data-testid="hs-restricted-note"
      >
        <h3 class="mb-1 flex items-center gap-2 text-ui font-semibold text-fg">
          <app-icon name="lock" [size]="14" />
          {{ 'healthSurveillance.note.title' | transloco }}
        </h3>
        @if (restricted()) {
          <p class="text-ui text-fg-muted" data-testid="hs-note-hidden">
            {{ 'healthSurveillance.note.hidden' | transloco }}
          </p>
        } @else {
          <p class="text-ui whitespace-pre-line text-fg" data-testid="hs-note-text">{{ note() }}</p>
          <p class="mt-2 text-meta text-fg-muted">
            {{ 'healthSurveillance.note.visibility' | transloco }}
          </p>
        }
      </section>
    }
  `,
})
export class HsRestrictedNote {
  readonly note = input<string | null | undefined>(null);
  readonly restricted = input(false);
}
