import { Capacitor, registerPlugin } from '@capacitor/core';
import { desktopBridge } from './desktop';
import { storage as defaultStorage, type SaveResult } from './storage';
import type { ApiSettings } from './types';

/**
 * The system's encrypted store for the API key: Windows DPAPI through Electron
 * safeStorage on the desktop, the Android Keystore on phones. The web build has
 * none and keeps the key in localStorage as before.
 */
export type KeyVault = {
  /** The saved key, or null when none is saved or it can no longer be read. */
  get(): Promise<string | null>;
  set(key: string): Promise<boolean>;
  remove(): Promise<void>;
};
type Store = Pick<typeof defaultStorage, 'getApi' | 'saveApi' | 'apiKeyInVault' | 'useVaultKey'>;

type SecureKeyPlugin = {
  get(): Promise<{ value?: string | null }>;
  set(options: { value: string }): Promise<{ ok: boolean }>;
  remove(): Promise<void>;
};
const SecureKey = registerPlugin<SecureKeyPlugin>('SecureKey');

export function platformVault(): KeyVault | null {
  const desktop = desktopBridge();
  if (desktop?.secret) return desktop.secret;
  if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('SecureKey')) {
    return {
      get: async () => (await SecureKey.get()).value ?? null,
      set: async (value) => (await SecureKey.set({ value })).ok,
      remove: () => SecureKey.remove(),
    };
  }
  return null;
}

/** Writes the key and reads it back; false (never a throw) when that did not work. */
async function stash(vault: KeyVault, key: string) {
  try {
    return (await vault.set(key)) && (await vault.get()) === key;
  } catch {
    return false;
  }
}

/**
 * Run once before the app renders: loads the key from the encrypted store, or
 * moves a key still saved in plain storage there. Whatever fails, the settings
 * stay readable; at worst the key stays where it was.
 */
export async function prepareApiKey(store: Store = defaultStorage, vault = platformVault()) {
  if (!vault) return;
  if (store.apiKeyInVault()) {
    let key: string | null = null;
    try {
      key = await vault.get();
    } catch {
      /* Unreadable (e.g. restored onto another device): the key must be entered again. */
    }
    store.useVaultKey(key ?? '');
    return;
  }
  const settings = store.getApi();
  if (!settings.apiKey || !(await stash(vault, settings.apiKey))) return;
  store.useVaultKey(settings.apiKey);
  // Rewrites the settings without the key; if that fails the plain copy simply stays.
  store.saveApi(settings);
}

/** Saves settings from the settings sheet, putting a new key in the encrypted store when there is one. */
export async function saveApiSettings(
  settings: ApiSettings, store: Store = defaultStorage, vault = platformVault(),
): Promise<SaveResult & { encrypted: boolean }> {
  if (!vault) return { ...store.saveApi(settings), encrypted: false };
  const encrypted = !!settings.apiKey && (await stash(vault, settings.apiKey));
  store.useVaultKey(encrypted ? settings.apiKey : null);
  const result = store.saveApi(settings);
  // No key, or it went to plain storage: drop any older key from the vault.
  if (result.ok && !encrypted) await vault.remove().catch(() => undefined);
  return { ...result, encrypted };
}
