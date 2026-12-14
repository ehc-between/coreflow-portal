import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { APP_CONFIG } from '../config/app-config';
import { TodoApi } from './todo-api';

const BASE = 'http://api.test';

describe('TodoApi', () => {
  let api: TodoApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: APP_CONFIG, useValue: { apiBaseUrl: BASE } },
      ],
    });
    api = TestBed.inject(TodoApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads one filter of the feed with the language and a limit', () => {
    api.list('org-1', 'overdue', 'nb').subscribe();
    const req = http.expectOne((r) => r.url === `${BASE}/v1/orgs/org-1/todo`);
    expect(req.request.params.get('filter')).toBe('overdue');
    expect(req.request.params.get('lang')).toBe('nb');
    expect(req.request.params.get('limit')).toBe('200');
    expect(req.request.params.has('cursor')).toBe(false);
    req.flush({});
  });

  it('passes the cursor of the next page', () => {
    api.list('org-1', 'all', 'en', { cursor: 'NTA=', limit: 10 }).subscribe();
    const req = http.expectOne((r) => r.url === `${BASE}/v1/orgs/org-1/todo`);
    expect(req.request.params.get('cursor')).toBe('NTA=');
    expect(req.request.params.get('limit')).toBe('10');
    req.flush({});
  });

  it('reads the badge count', () => {
    api.count('org-1').subscribe();
    http.expectOne(`${BASE}/v1/orgs/org-1/todo/count`).flush({ mine_open: 1 });
  });

  it('acts on a row, with or without an explicit command', () => {
    api.act('org-1', 'task:t-1').subscribe();
    const plain = http.expectOne(`${BASE}/v1/orgs/org-1/todo/task%3At-1/act`);
    expect(plain.request.method).toBe('POST');
    expect(plain.request.body).toEqual({});
    plain.flush({});

    api.act('org-1', 'task:t-1', 'reopen').subscribe();
    const undo = http.expectOne(`${BASE}/v1/orgs/org-1/todo/task%3At-1/act`);
    expect(undo.request.body).toEqual({ command: 'reopen' });
    undo.flush({});
  });
});
