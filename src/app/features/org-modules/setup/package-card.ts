import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { PackageCatalogueEntry } from '../../../core/packages/packages.models';
import { LocalNumberPipe } from '../../../shared/locale/locale-pipes';
import { Badge } from '../../../shared/ui/badge/badge';
import { Icon } from '../../../shared/ui/icon/icon';
import { Recommendation } from './onboarding';

/**
 * One selectable standard or add-on as a card. The whole card is a toggle button
 * (`aria-pressed`); its name is the accessible label and the contents are its description.
 * Texts (includes, "Typisk for", "I menyen") come from the packages catalogue.
 */
@Component({
  selector: 'app-package-card',
  imports: [TranslocoPipe, LocalNumberPipe, Badge, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @let p = 'onboarding.packages';
    <button
      type="button"
      class="flex h-full w-full flex-col gap-2 rounded-card border bg-surface p-4 text-left shadow-card transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      [class]="selected() ? 'border-accent ring-1 ring-accent' : 'border-border'"
      [attr.aria-pressed]="selected()"
      [attr.aria-labelledby]="id() + '-name'"
      [attr.aria-describedby]="id() + '-desc'"
      [disabled]="disabled()"
      [attr.data-testid]="'package-card-' + entry().key"
      (click)="toggled.emit(entry().key)"
    >
      <span class="flex items-start justify-between gap-2">
        <span class="min-w-0">
          <span [id]="id() + '-name'" class="block text-card font-bold text-fg">{{
            p + '.' + entry().key + '.name' | transloco
          }}</span>
          @if (recommendation(); as rec) {
            <span class="mt-1 flex flex-wrap gap-1.5">
              <app-badge
                size="sm"
                [tone]="rec.strength === 'recommended' ? 'accent' : 'info'"
                [attr.data-testid]="'package-rec-' + entry().key"
                >{{ p + '.badge.' + rec.strength | transloco }}</app-badge
              >
            </span>
          }
        </span>
        <span
          class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-tile border px-3 text-ui font-semibold"
          [class]="
            selected()
              ? 'border-transparent bg-accent text-white'
              : 'border-border bg-surface text-fg'
          "
          aria-hidden="true"
        >
          @if (selected()) {
            <app-icon name="check" [size]="14" />
            {{ p + '.chosen' | transloco }}
          } @else {
            {{ p + '.choose' | transloco }}
          }
        </span>
      </span>
      <span [id]="id() + '-desc'" class="flex flex-col gap-2">
        @if (recommendation(); as rec) {
          <span class="block text-meta text-fg">{{ rec.reason }}</span>
        }
        @if (entry().includes.length) {
          <span class="block">
            <span class="block text-meta font-semibold text-fg-muted">{{
              p + '.includes' | transloco
            }}</span>
            @for (item of entry().includes; track item) {
              <span class="mt-0.5 flex gap-1.5 text-ui text-fg">
                <span class="text-accent" aria-hidden="true">•</span>{{ item }}
              </span>
            }
          </span>
        }
        @if (entry().typical_for) {
          <span class="block text-meta text-fg-muted">
            <span class="font-semibold">{{ p + '.typicalFor' | transloco }}</span>
            {{ entry().typical_for }}
          </span>
        }
        @if (menu().length) {
          <span class="block text-meta text-fg-muted">
            <span class="font-semibold">{{ p + '.inMenu' | transloco }}</span>
            {{ menuText() }}
          </span>
        }
        @if (entry().price; as price) {
          <span class="block text-meta font-semibold text-fg">{{
            p + '.addonPrice' | transloco: { price: (price | localNumber) }
          }}</span>
        }
      </span>
    </button>
  `,
})
export class PackageCard {
  readonly entry = input.required<PackageCatalogueEntry>();
  readonly selected = input(false);
  readonly disabled = input(false);
  readonly recommendation = input<Recommendation | null>(null);
  /** "I menyen": the items this package adds (without what every standard adds). */
  readonly menu = input<readonly string[]>([]);
  readonly toggled = output<string>();

  protected readonly id = computed(() => `pkg-${this.entry().key}`);
  protected readonly menuText = computed(() => this.menu().join(', '));
}
