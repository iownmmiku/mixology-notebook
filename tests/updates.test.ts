import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CATALOG_REVISION, CATALOG_UPDATED } from '../src/data/catalogInfo';
import { builtInRecipes } from '../src/data/recipes';
import { createStorage, STORAGE_KEYS } from '../src/storage';
import type { DesktopRequest, DesktopResponse } from '../src/desktop';
import type { Catalog, Recipe } from '../src/types';
import {
  CATALOG_SOURCES, LATEST_RELEASE_API, catalogChanges, compareVersions, fetchCatalog,
  fetchLatestRelease, mergeCatalog, parseCatalog, updateCheckDue,
} from '../src/updates';

class FakeStorage {
  data = new Map<string, string>();
  getItem(key: string) { return this.data.get(key) ?? null; }
  setItem(key: string, value: string) { this.data.set(key, value); }
  removeItem(key: string) { this.data.delete(key); }
}
const extra: Recipe = {
  id: 'collected-test-new', name: '测试新酒', englishName: 'Test Pour', era: '现代', base: '金酒',
  profile: ['清爽'], description: '', ingredients: [{ name: '金酒', amount: 45, unit: 'ml' }],
  steps: ['加冰摇匀'], glass: '碟形杯', method: '摇和', garnish: '', strength: 2, color: '#aabbcc',
};
const catalogOf = (revision: number, recipes: Recipe[] = builtInRecipes): Catalog => ({
  app: 'mixology-notebook', schema: 1, revision, updatedAt: '2026-12-06', recipes,
});
async function withFetch(mock: (url: string) => Response | Promise<Response>, run: () => Promise<void>) {
  const original = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    calls.push(String(input));
    return mock(String(input));
  }) as typeof fetch;
  try { await run(); } finally { globalThis.fetch = original; }
  return calls;
}
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });

test('the published catalog matches the built-in recipes; run npm run catalog after editing src/data', () => {
  const file = JSON.parse(readFileSync(new URL('../catalog/recipes.json', import.meta.url), 'utf8'));
  assert.equal(file.revision, CATALOG_REVISION);
  assert.equal(file.updatedAt, CATALOG_UPDATED);
  assert.deepEqual(file.recipes, JSON.parse(JSON.stringify(builtInRecipes)));
  assert.equal(parseCatalog(file).recipes.length, builtInRecipes.length);
});

test('catalogs from a newer format or with broken recipes are refused', () => {
  assert.throws(() => parseCatalog({ ...catalogOf(2), schema: 2 }), /更新的软件版本/);
  assert.throws(() => parseCatalog(catalogOf(2, [])), /格式不正确/);
  assert.throws(() => parseCatalog(catalogOf(2, [extra, extra])), /格式不正确/);
  assert.throws(() => parseCatalog(catalogOf(2, [{ ...extra, sourceUrl: 'javascript:alert(1)' }])), /格式不正确/);
  assert.throws(() => parseCatalog({ ...catalogOf(2), extra: true }), /格式不正确/);
  assert.equal(parseCatalog(catalogOf(2, [extra])).revision, 2);
});

test('the library takes the downloaded list first and keeps built-ins it leaves out', () => {
  const revised = { ...builtInRecipes[0], description: '修订过的介绍' };
  const merged = mergeCatalog(builtInRecipes, catalogOf(2, [revised, extra]));
  assert.equal(merged.length, builtInRecipes.length + 1);
  assert.deepEqual(merged.slice(0, 2).map(item => item.id), [revised.id, extra.id]);
  assert.equal(merged.find(item => item.id === revised.id)!.description, '修订过的介绍');
  assert.deepEqual(catalogChanges(builtInRecipes, merged), { added: 1, revised: 1 });
  assert.equal(mergeCatalog(builtInRecipes, null), builtInRecipes);
});

test('a stored catalog is used only while it is newer than the built-in list', () => {
  const backend = new FakeStorage();
  const storage = createStorage(backend);
  assert.equal(storage.getCatalog(1), null);
  assert.equal(storage.saveCatalog(catalogOf(2, [extra])).ok, true);
  assert.equal(storage.getCatalog(1)?.revision, 2);
  // An app update that ships revision 2 drops the downloaded copy.
  assert.equal(storage.getCatalog(2), null);
  assert.equal(backend.getItem(STORAGE_KEYS.catalog), null);
  assert.equal(storage.saveCatalog({ ...catalogOf(3), recipes: [] }).ok, false);
  // The downloaded list is not personal data and stays out of backups.
  assert.equal(storage.saveCatalog(catalogOf(3, [extra])).ok, true);
  assert.doesNotMatch(storage.exportBackup(), /collected-test-new/);
});

test('fetching the catalog falls back to the mirror when GitHub cannot be reached', async () => {
  let result: Catalog | undefined;
  const calls = await withFetch(url => {
    if (url === CATALOG_SOURCES[0]) throw new TypeError('Failed to fetch');
    return json(catalogOf(5, [extra]));
  }, async () => { result = await fetchCatalog(); });
  assert.deepEqual(calls, CATALOG_SOURCES);
  assert.equal(result?.revision, 5);
});

test('fetching the catalog reports a format problem rather than a network error', async () => {
  await withFetch(url => url === CATALOG_SOURCES[0] ? json({}, 404) : json({ ...catalogOf(5), schema: 2 }),
    async () => { await assert.rejects(fetchCatalog(), /更新的软件版本/); });
  await withFetch(() => { throw new TypeError('Failed to fetch'); },
    async () => { await assert.rejects(fetchCatalog(), /无法获取线上酒单/); });
});

test('the latest release gives its version, page and installer', async () => {
  const release = {
    tag_name: 'v1.6.0', html_url: 'https://github.com/iownmmiku/mixology-notebook/releases/tag/v1.6.0', body: '更新日志',
    assets: [
      { name: 'notes.txt', browser_download_url: 'https://github.com/x/notes.txt' },
      { name: 'mixology-notebook-1.6.0.apk', browser_download_url: 'https://github.com/iownmmiku/mixology-notebook/releases/download/v1.6.0/mixology-notebook-1.6.0.apk' },
      { name: 'mixology-notebook-setup-1.6.0.exe', browser_download_url: 'https://github.com/iownmmiku/mixology-notebook/releases/download/v1.6.0/mixology-notebook-setup-1.6.0.exe' },
    ],
  };
  const calls = await withFetch(() => json(release), async () => {
    const latest = await fetchLatestRelease();
    assert.equal(latest.version, '1.6.0');
    assert.match(latest.installerUrl!, /1\.6\.0\.apk$/);
    assert.equal(latest.url, release.html_url);
    assert.match((await fetchLatestRelease('exe')).installerUrl!, /setup-1\.6\.0\.exe$/);
  });
  assert.deepEqual(calls, [LATEST_RELEASE_API, LATEST_RELEASE_API]);
  await withFetch(() => json({ ...release, assets: [{ name: 'x.apk', browser_download_url: 'https://evil.example/x.apk' }] }),
    async () => { assert.equal((await fetchLatestRelease()).installerUrl, undefined); });
  await withFetch(() => json({ message: 'rate limited' }, 403),
    async () => { await assert.rejects(fetchLatestRelease(), /太频繁/); });
  await withFetch(() => json({ tag_name: 'nightly', html_url: release.html_url }),
    async () => { await assert.rejects(fetchLatestRelease(), /格式不正确/); });
});

test('the desktop app fetches through its main process instead of the page', async () => {
  const requests: DesktopRequest[] = [];
  const answers: DesktopResponse[] = [
    { ok: false, error: 'network' },
    { ok: true, status: 200, body: JSON.stringify(catalogOf(7, [extra])) },
    { ok: true, status: 403, body: '{}' },
  ];
  (globalThis as { desktop?: unknown }).desktop = {
    request: async (options: DesktopRequest) => { requests.push(options); return answers.shift()!; },
  };
  try {
    const calls = await withFetch(() => { throw new Error('the page should not fetch'); }, async () => {
      assert.equal((await fetchCatalog()).revision, 7);
      await assert.rejects(fetchLatestRelease('exe'), /太频繁/);
    });
    assert.deepEqual(calls, []);
    assert.deepEqual(
      requests.map(item => [item.method, item.url, item.redirect]),
      [...CATALOG_SOURCES.map(url => ['GET', url, 'follow']), ['GET', LATEST_RELEASE_API, 'follow']],
    );
  } finally {
    delete (globalThis as { desktop?: unknown }).desktop;
  }
});

test('versions compare part by part', () => {
  assert.ok(compareVersions('1.10.0', '1.9.9') > 0);
  assert.ok(compareVersions('v1.5.2', '1.5.1') > 0);
  assert.equal(compareVersions('1.5', '1.5.0'), 0);
  assert.ok(compareVersions('1.5.1', '1.6.0') < 0);
});

test('the automatic check runs once a day and remembers when it reached a server', () => {
  const day = 24 * 60 * 60 * 1000;
  const now = Date.parse('2026-12-06T09:00:00Z');
  assert.equal(updateCheckDue(0, now), true);
  assert.equal(updateCheckDue(now - day + 60_000, now), false);
  assert.equal(updateCheckDue(now - day, now), true);
  assert.equal(updateCheckDue(now + 60_000, now), true, 'the clock went back');

  const backend = new FakeStorage();
  const storage = createStorage(backend);
  assert.equal(storage.getLastUpdateCheck(), 0);
  storage.saveLastUpdateCheck(now);
  assert.equal(storage.getLastUpdateCheck(), now);
  backend.setItem(STORAGE_KEYS.updateCheck, 'soon');
  assert.equal(storage.getLastUpdateCheck(), 0);
});
