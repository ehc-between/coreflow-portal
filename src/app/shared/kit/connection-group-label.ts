import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { LanguageService } from '../../core/i18n/language.service';
import { EntityTypesService } from '../../core/kit/entity-types.service';
import { ConnectionView } from './connection-groups';

/**
 * The heading of a group of connections: plain group name and count ("Tiltak (2)")
 * and, when the whole group shares a meaningful relation, that relation after it
 * ("Avvik (1) · Opprettet fra"). A relation that only repeats the group name
 * ("Tiltak (2) · Tiltak") is left out.
 */
@Component({
  selector: 'app-connection-group-label',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="font-semibold text-fg" data-testid="connection-group-name">{{
      name()
    }}</span>
    <span class="text-fg-subtle"> ({{ group().count }})</span>
    @if (relation(); as rel) {
      <span class="text-fg-subtle" data-testid="connection-group-relation"> · {{ rel }}</span>
    }`,
  host: { class: 'min-w-0' },
})
export class ConnectionGroupLabel {
  private readonly types = inject(EntityTypesService);
  private readonly language = inject(LanguageService);

  readonly group = input.required<ConnectionView>();

  protected readonly name = computed(() =>
    this.types.groupLabel(this.group().entityType, this.group().labelKey),
  );

  /** Shared relation, when it adds something to the group name. */
  readonly relation = computed(() => groupRelationText(this.group(), this.name(), this.language));
}

/** The translated shared relation of a group, or null when absent or the same as its name. */
export function groupRelationText(
  group: ConnectionView,
  name: string,
  language: Pick<LanguageService, 'translate'>,
): string | null {
  const key = group.relationKey;
  if (!key) {
    return null;
  }
  const text = language.translate(key);
  if (!text || text === key || text.toLocaleLowerCase() === name.toLocaleLowerCase()) {
    return null;
  }
  return text;
}
