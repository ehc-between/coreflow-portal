import { Component, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { LEGACY_REDIRECTS } from './legacy-redirects';

@Component({ template: '' })
class Blank {}

describe('LEGACY_REDIRECTS into Å gjøre', () => {
  async function go(url: string): Promise<string> {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([
          ...LEGACY_REDIRECTS,
          { path: 'todo', component: Blank },
          { path: 'tasks/:id', component: Blank },
          { path: 'review/:id', component: Blank },
        ]),
      ],
    });
    const router = TestBed.inject(Router);
    await router.navigateByUrl(url);
    return router.url;
  }

  afterEach(() => TestBed.resetTestingModule());

  it.each([
    ['/my-work', '/todo'],
    ['/my-work?tab=overdue', '/todo?filter=overdue'],
    ['/my-work?tab=this_week', '/todo?filter=week'],
    ['/my-work?tab=review', '/todo?filter=waiting'],
    ['/my-work?tab=acknowledge', '/todo?filter=waiting'],
    ['/my-work?tab=later&scope=all', '/todo'],
    ['/my-work?tab=overdue&org=o-1', '/todo?org=o-1&filter=overdue'],
    ['/tasks', '/todo?filter=mine'],
    ['/tasks?module=hse', '/todo?filter=mine'],
    ['/review', '/todo?filter=waiting'],
  ])('%s -> %s', async (from, to) => {
    expect(await go(from)).toBe(to);
  });

  it('keeps task and proposal pages', async () => {
    expect(await go('/tasks/t-1')).toBe('/tasks/t-1');
    TestBed.resetTestingModule();
    expect(await go('/review/p-1')).toBe('/review/p-1');
  });
});
