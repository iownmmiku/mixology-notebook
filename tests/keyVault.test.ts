import assert from 'node:assert/strict';
import { test } from 'node:test';
import { prepareApiKey, saveApiSettings, type KeyVault } from '../src/keyVault';
import { createStorage, STORAGE_KEYS } from '../src/storage';
import type { ApiSettings } from '../src/types';

class FakeStorage {
  data = new Map<string, string>();
  getItem(key: string) { return this.data.get(key) ?? null; }
  setItem(key: string, value: string) { this.data.set(key, value); }
  removeItem(key: string) { this.data.delete(key); }
}
class FakeVault implements KeyVault {
  saved: string | null = null;
  broken = false;
  async get() { if (this.broken) throw new Error('locked'); return this.saved; }
  async set(key: string) { if (this.broken) return false; this.saved = key; return true; }
  async remove() { this.saved = null; }
}
const settings: ApiSettings = { endpoint: 'https://example.com/v1/chat/completions', apiKey: 'test-only-key', model: 'm' };
const savedRecord = (backend: FakeStorage) => JSON.parse(backend.getItem(STORAGE_KEYS.api)!).data;

test('a key saved in plain storage moves to the encrypted store at launch', async () => {
  const backend = new FakeStorage();
  createStorage(backend).saveApi(settings);
  const vault = new FakeVault();
  const storage = createStorage(backend);
  await prepareApiKey(storage, vault);
  assert.equal(vault.saved, 'test-only-key');
  assert.deepEqual(savedRecord(backend), { ...settings, apiKey: '', keyStore: 'vault' });
  assert.doesNotMatch(backend.getItem(STORAGE_KEYS.api)!, /test-only-key/);
  assert.equal(storage.getApi().apiKey, 'test-only-key');

  // Next launch reads it back; settings saved later (a test result) keep it out of plain storage.
  const next = createStorage(backend);
  assert.equal(next.getApi().apiKey, '', 'unknown until the store has been read');
  await prepareApiKey(next, vault);
  assert.deepEqual(next.getApi(), settings);
  const lastTest = { ok: true, detail: '对话请求成功', testedAt: '2026-12-06T10:00:00.000Z' };
  assert.equal(next.saveApi({ ...next.getApi(), lastTest }).ok, true);
  assert.deepEqual(savedRecord(backend), { ...settings, apiKey: '', keyStore: 'vault', lastTest });
});

test('when the encrypted store fails the key stays where it was', async () => {
  const backend = new FakeStorage();
  createStorage(backend).saveApi(settings);
  const vault = new FakeVault();
  vault.broken = true;
  const storage = createStorage(backend);
  await prepareApiKey(storage, vault);
  assert.deepEqual(savedRecord(backend), settings);
  assert.equal(storage.getApi().apiKey, 'test-only-key');

  // A store that cannot be read (another device, wiped keystore) just means entering the key again.
  const inVault = new FakeStorage();
  inVault.setItem(STORAGE_KEYS.api, JSON.stringify({ version: 2, data: { ...settings, apiKey: '', keyStore: 'vault' } }));
  const restored = createStorage(inVault);
  await prepareApiKey(restored, vault);
  assert.equal(restored.getApi().apiKey, '');
  assert.equal(restored.getApi().endpoint, settings.endpoint);
});

test('the settings sheet saves new keys encrypted and clears removed ones', async () => {
  const backend = new FakeStorage();
  const vault = new FakeVault();
  const storage = createStorage(backend);
  await prepareApiKey(storage, vault);
  assert.deepEqual(await saveApiSettings(settings, storage, vault), { ok: true, encrypted: true });
  assert.equal(vault.saved, 'test-only-key');
  assert.equal(savedRecord(backend).apiKey, '');
  assert.equal(storage.getApi().apiKey, 'test-only-key');

  assert.equal((await saveApiSettings({ ...settings, apiKey: 'test-new-key' }, storage, vault)).encrypted, true);
  assert.equal(vault.saved, 'test-new-key');
  assert.equal(storage.getApi().apiKey, 'test-new-key');

  assert.deepEqual(await saveApiSettings({ ...settings, apiKey: '' }, storage, vault), { ok: true, encrypted: false });
  assert.equal(vault.saved, null);
  assert.deepEqual(savedRecord(backend), { ...settings, apiKey: '' });

  // A failing store falls back to plain storage rather than losing the key.
  vault.broken = true;
  assert.deepEqual(await saveApiSettings(settings, storage, vault), { ok: true, encrypted: false });
  assert.deepEqual(savedRecord(backend), settings);
});

test('without an encrypted store (the web build) nothing changes', async () => {
  const backend = new FakeStorage();
  const storage = createStorage(backend);
  await prepareApiKey(storage, null);
  assert.deepEqual(await saveApiSettings(settings, storage, null), { ok: true, encrypted: false });
  assert.deepEqual(savedRecord(backend), settings);
  assert.deepEqual(storage.getApi(), settings);
});
