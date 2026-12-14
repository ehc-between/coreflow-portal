import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { SelectedOrgService } from '../../../../core/org/selected-org.service';
import { HealthSurveillanceApi } from './health-surveillance-api';
import { ExposureType, ExposureTypeCreate, ExposureTypeUpdate } from './health-surveillance.models';

interface Cache {
  readonly orgId: string;
  readonly items: readonly ExposureType[];
}

/**
 * The organisation's exposure-type catalogue (active and inactive), cached per org
 * as a signal. The pickers use `active()`; the settings page all of them.
 */
@Injectable({ providedIn: 'root' })
export class HsExposureStore {
  private readonly api = inject(HealthSurveillanceApi);
  private readonly selectedOrg = inject(SelectedOrgService);

  private readonly cache = signal<Cache | null>(null);
  private loadingFor: string | null = null;
  readonly state = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');

  readonly all = computed<readonly ExposureType[]>(() => {
    const c = this.cache();
    return c && c.orgId === this.selectedOrg.currentOrgId() ? c.items : [];
  });
  readonly active = computed(() => this.all().filter((e) => e.active));

  byId(id: string | null | undefined): ExposureType | null {
    return (id && this.all().find((e) => e.id === id)) || null;
  }

  /** Load once per org (`force` reloads). */
  ensureLoaded(force = false): void {
    const orgId = this.selectedOrg.currentOrgId();
    if (!orgId || this.loadingFor === orgId) {
      return;
    }
    if (!force && this.cache()?.orgId === orgId) {
      return;
    }
    this.loadingFor = orgId;
    this.state.set('loading');
    this.api.listExposureTypes(orgId, true).subscribe({
      next: (res) => {
        this.loadingFor = null;
        this.cache.set({ orgId, items: res.items });
        this.state.set('ready');
      },
      error: () => {
        this.loadingFor = null;
        this.state.set('error');
      },
    });
  }

  create(body: ExposureTypeCreate): Observable<ExposureType> {
    const orgId = this.selectedOrg.currentOrgId() ?? '';
    return this.api.createExposureType(orgId, body).pipe(tap((e) => this.upsert(orgId, e)));
  }

  update(id: string, body: ExposureTypeUpdate): Observable<ExposureType> {
    const orgId = this.selectedOrg.currentOrgId() ?? '';
    return this.api.updateExposureType(orgId, id, body).pipe(tap((e) => this.upsert(orgId, e)));
  }

  private upsert(orgId: string, item: ExposureType): void {
    const items = this.cache()?.orgId === orgId ? this.cache()!.items : [];
    const exists = items.some((e) => e.id === item.id);
    this.cache.set({
      orgId,
      items: exists ? items.map((e) => (e.id === item.id ? item : e)) : [...items, item],
    });
  }
}
