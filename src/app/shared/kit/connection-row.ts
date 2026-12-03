import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { ConnectionItem } from '../../core/kit/connections.models';
import { EntityTypesService } from '../../core/kit/entity-types.service';
import { LocalDatePipe } from '../locale/locale-pipes';
import { Badge } from '../ui/badge/badge';
import { toneFor } from '../ui/tones';
import { linkTypeKey } from './kit-format';
import { provideKitScope } from './kit-scope';
import { OriginBadge } from './origin-badge';

/**
 * One connected record on a single line: the title (truncated, full title on hover),
 * its code in small muted type and its status as a small text chip. Used by the
 * aside "Koblet til" and the Related tab, so both read the same.
 *
 * `detail` (Related tab) adds a second line: the relation (unless the group header
 * already says it), how the link came about and when it was made. Row actions
 * (unlink) are projected at the end.
 */
@Component({
  selector: 'app-connection-row',
  imports: [TranslocoPipe, Badge, OriginBadge, LocalDatePipe],
  viewProviders: [provideKitScope()],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let r = item().other;
    <div class="flex min-w-0 items-center gap-2">
      <div class="flex min-w-0 flex-1 items-baseline gap-1.5">
        @if (r.url) {
          <a
            [href]="r.url"
            class="min-w-0 truncate rounded font-medium text-fg outline-none hover:text-accent hover:underline focus-visible:ring-2 focus-visible:ring-accent"
            [class]="detail() ? 'text-ui' : 'text-meta'"
            [title]="r.title"
            [attr.aria-label]="'kit.chip.open' | transloco: { type: typeLabel(), title: r.title }"
            (click)="open($event, r.url)"
            data-testid="connection-title"
            >{{ r.title }}</a
          >
        } @else {
          <span
            class="min-w-0 truncate font-medium text-fg"
            [class]="detail() ? 'text-ui' : 'text-meta'"
            [title]="r.title"
            data-testid="connection-title"
            >{{ r.title }}</span
          >
        }
        @if (r.code) {
          <span
            class="flex-none font-mono text-micro text-fg-subtle"
            data-testid="connection-code"
            >{{ r.code }}</span
          >
        }
      </div>
      @if (r.status) {
        <app-badge
          class="flex-none"
          size="sm"
          [tone]="tone()"
          [attr.title]="statusLabel()"
          data-testid="connection-status"
          >{{ statusLabel() }}</app-badge
        >
      }
      <ng-content />
    </div>
    @if (detail() && (relationShown() || originShown() || item().created_at)) {
      <p class="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-micro text-fg-subtle">
        @if (relationShown()) {
          <span data-testid="link-relation">{{ relationKey() | transloco }}</span>
        }
        @if (originShown()) {
          <app-origin-badge [item]="item()" />
        }
        @if (item().created_at; as at) {
          @if (relationShown()) {
            <span aria-hidden="true">·</span>
          }
          <span data-testid="connection-linked-at">{{
            'kit.connections.linkedAt' | transloco: { date: at | localDate: 'mediumDate' }
          }}</span>
        }
      </p>
    }
  `,
  host: { class: 'block min-w-0' },
})
export class ConnectionRow {
  private readonly router = inject(Router);
  private readonly types = inject(EntityTypesService);

  readonly item = input.required<ConnectionItem>();
  /** Related tab: a second line with relation, origin and link date. */
  readonly detail = input(false);
  /** Show the relation on the row (off when the group header already names it). */
  readonly showRelation = input(true);

  protected readonly typeLabel = computed(() =>
    this.types.label(this.item().other.entity_type, this.item().other.label_key),
  );
  protected readonly statusLabel = computed(() =>
    this.types.statusLabel(this.item().other.status ?? '', this.item().other.module),
  );
  protected readonly tone = computed(() => toneFor('lifecycle', this.item().other.status));
  protected readonly relationShown = computed(
    () => this.showRelation() && this.item().link_type !== 'relates_to',
  );
  protected readonly originShown = computed(() => {
    const origin = this.item().origin;
    return origin === 'auto' || origin === 'ai' || origin === 'flow';
  });
  protected readonly relationKey = computed(() =>
    linkTypeKey(this.item().link_type, this.item().direction),
  );

  protected open(event: MouseEvent, url: string): void {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    void this.router.navigateByUrl(url);
  }
}
