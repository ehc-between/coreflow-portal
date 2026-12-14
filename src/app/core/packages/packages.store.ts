/**
 * SHARED: `src/app/core/packages/packages.store.ts`. The selected org's packages as signals
 * (Grunnpakke + standards + add-ons, menu flags, feature visibility, example price).
 * Loads on first injection and on every org change; `reload()` after changes elsewhere.
 * Writes (`replace` = PUT, `change` = PATCH) update the state and reload `ModuleService`
 * so the module gates and menu follow. Errors propagate to the caller (no toast).
 */
import { Injectable, Signal, computed, effect, inject, signal, untracked } from '@angular/core';
import { Observable, catchError, finalize, map, of, shareReplay, tap } from 'rxjs';
import { ModuleService } from '../modules/module.service';
import { SelectedOrgService } from '../org/selected-org.service';
import { PackagesApi } from './packages-api';
import {
  PackageCatalogueEntry,
  PackageFlags,
  PackagesChange,
  PackagesPatch,
  PackagesState,
  PackagesUpdate,
} from './packages.models';

interface Loaded {
  readonly orgId: string | null;
  readonly state: PackagesState | null;
}

@Injectable({ providedIn: 'root' })
export class PackagesStore {
  private readonly api = inject(PackagesApi);
  private readonly selectedOrg = inject(SelectedOrgService);
  private readonly modules = inject(ModuleService);

  private readonly loadedState = signal<Loaded | null>(null);
  private pending: { readonly orgId: string; readonly request: Observable<boolean> } | null = null;

  /** The GET payload for the selected org (null until loaded or on a failed load). */
  readonly state: Signal<PackagesState | null> = computed(() => this.current()?.state ?? null);
  /** True once the selected org's packages were answered (successfully or not). */
  readonly loaded: Signal<boolean> = computed(() => this.current() !== null);

  readonly flags: Signal<PackageFlags | null> = computed(() => this.state()?.flags ?? null);
  readonly catalogue: Signal<readonly PackageCatalogueEntry[]> = computed(
    () => this.state()?.catalogue ?? [],
  );
  readonly selected: Signal<ReadonlySet<string>> = computed(
    () => new Set(this.state()?.selected ?? []),
  );
  /** Feature keys to show in the menu (`visible`). */
  readonly visibleFeatures: Signal<ReadonlySet<string>> = computed(
    () => new Set((this.state()?.features ?? []).filter((f) => f.visible).map((f) => f.key)),
  );
  /** Modules whose area belongs in the menu (selected or kept). */
  readonly menuModules: Signal<ReadonlySet<string>> = computed(() => {
    const s = this.state();
    return new Set([...(s?.selected_modules ?? []), ...(s?.kept_modules ?? [])]);
  });
  readonly keptModules: Signal<ReadonlySet<string>> = computed(
    () => new Set(this.state()?.kept_modules ?? []),
  );

  constructor() {
    effect(() => {
      const orgId = this.selectedOrg.currentOrgId();
      untracked(() => {
        if (this.loadedState()?.orgId !== orgId) {
          this.ensureLoaded().subscribe();
        }
      });
    });
  }

  /** Whether a feature flag is visible in the menu (reactive). */
  isVisible(feature: string): boolean {
    return this.visibleFeatures().has(feature);
  }

  reload(): void {
    this.pending = null;
    this.fetch(this.selectedOrg.currentOrgId()).subscribe();
  }

  ensureLoaded(): Observable<boolean> {
    const orgId = this.selectedOrg.currentOrgId();
    if (this.loadedState()?.orgId === orgId) {
      return of(true);
    }
    if (this.pending && this.pending.orgId === orgId) {
      return this.pending.request;
    }
    return this.fetch(orgId);
  }

  /** PUT: replace the selection. */
  replace(orgId: string, body: PackagesUpdate): Observable<PackagesChange> {
    return this.api.put(orgId, body).pipe(tap((res) => this.applied(orgId, res)));
  }

  /** PATCH: add / remove single packages. */
  change(orgId: string, body: PackagesPatch): Observable<PackagesChange> {
    return this.api.patch(orgId, body).pipe(tap((res) => this.applied(orgId, res)));
  }

  private applied(orgId: string, res: PackagesState): void {
    this.loadedState.set({ orgId, state: res });
    this.modules.reload();
  }

  private current(): Loaded | null {
    const s = this.loadedState();
    return s && s.orgId === this.selectedOrg.currentOrgId() ? s : null;
  }

  private fetch(orgId: string | null): Observable<boolean> {
    if (!orgId) {
      this.loadedState.set({ orgId: null, state: null });
      return of(true);
    }
    const request = this.api.get(orgId).pipe(
      catchError(() => of(null)),
      tap((state) => {
        if (this.selectedOrg.currentOrgId() === orgId) {
          this.loadedState.set({ orgId, state });
        }
      }),
      map(() => true),
      finalize(() => {
        if (this.pending?.orgId === orgId) {
          this.pending = null;
        }
      }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    this.pending = { orgId, request };
    return request;
  }
}
