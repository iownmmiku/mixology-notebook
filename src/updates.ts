import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { desktopBridge } from './desktop';
import { isCatalog } from './storage';
import type { Catalog, Recipe } from './types';

const REPO = 'iownmmiku/mixology-notebook';
/** Tried in order: GitHub itself, then a CDN mirror that is often easier to reach. */
export const CATALOG_SOURCES = [
  `https://raw.githubusercontent.com/${REPO}/main/catalog/recipes.json`,
  `https://cdn.jsdelivr.net/gh/${REPO}@main/catalog/recipes.json`,
];
export const LATEST_RELEASE_API = `https://api.github.com/repos/${REPO}/releases/latest`;
const TIMEOUT_MS = 15000;
const MAX_CHARS = 5 * 1024 * 1024;

/** Which installer to offer: the Android APK or the Windows setup program. */
export type InstallerKind = 'apk' | 'exe';
export type Release = { version: string; url: string; installerUrl?: string; notes: string };

class HttpError extends Error {
  constructor(readonly status: number) { super(`HTTP ${status}`); }
}
class CatalogFormatError extends Error {}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function parse(text: string): unknown {
  if (text.length > MAX_CHARS) throw new Error('内容超过大小限制');
  return JSON.parse(text);
}

/** GET a JSON document; Android and the desktop app make the request natively, like the bartender does. */
async function getJson(url: string, accept = 'application/json'): Promise<unknown> {
  const desktop = desktopBridge();
  if (desktop) {
    const response = await desktop.request({
      url, method: 'GET', headers: { Accept: accept }, timeoutMs: TIMEOUT_MS, redirect: 'follow',
    });
    if (!response.ok) throw new Error(response.error === 'timeout' ? '连接超时' : '网络连接失败');
    if (response.status < 200 || response.status >= 300) throw new HttpError(response.status);
    return parse(response.body);
  }
  if (Capacitor.isNativePlatform()) {
    const response = await CapacitorHttp.get({
      url, headers: { Accept: accept }, responseType: 'text',
      connectTimeout: TIMEOUT_MS, readTimeout: TIMEOUT_MS,
    });
    if (response.status < 200 || response.status >= 300) throw new HttpError(response.status);
    // The plugin may already have parsed a JSON response.
    return typeof response.data === 'string' ? parse(response.data) : response.data;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { headers: { Accept: accept }, signal: controller.signal, cache: 'no-cache' });
    if (!response.ok) throw new HttpError(response.status);
    return parse(await response.text());
  } catch (error) {
    if (controller.signal.aborted) throw new Error('连接超时');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/** Accept only a complete list this app understands; anything else leaves the library alone. */
export function parseCatalog(data: unknown): Catalog {
  if (record(data) && data.app === 'mixology-notebook' && data.schema !== 1) {
    throw new CatalogFormatError('线上酒单需要更新的软件版本才能读取，请先更新软件');
  }
  if (!isCatalog(data)) throw new CatalogFormatError('线上酒单内容不完整或格式不正确');
  return data;
}

export async function fetchCatalog(sources = CATALOG_SOURCES): Promise<Catalog> {
  let formatError: Error | undefined;
  for (const url of sources) {
    try {
      return parseCatalog(await getJson(url));
    } catch (error) {
      // A format problem is the same on every mirror; report it over network noise.
      if (error instanceof CatalogFormatError) formatError = error;
    }
  }
  throw formatError ?? new Error('无法获取线上酒单，请检查网络后重试');
}

export async function fetchLatestRelease(installer: InstallerKind = 'apk'): Promise<Release> {
  let data: unknown;
  try {
    data = await getJson(LATEST_RELEASE_API, 'application/vnd.github+json');
  } catch (error) {
    if (error instanceof HttpError && (error.status === 403 || error.status === 429)) {
      throw new Error('查询太频繁，请过一会儿再试');
    }
    if (error instanceof HttpError && error.status === 404) throw new Error('还没有发布过安装包');
    throw new Error('无法连接 GitHub 查询新版本，请检查网络后重试');
  }
  const githubUrl = (value: unknown): value is string =>
    typeof value === 'string' && value.startsWith('https://github.com/');
  if (!record(data) || typeof data.tag_name !== 'string' || !githubUrl(data.html_url)
    || !/^v?\d+(\.\d+)*/.test(data.tag_name)) {
    throw new Error('发行版信息格式不正确');
  }
  const asset = Array.isArray(data.assets)
    ? data.assets.find((item): item is { name: string; browser_download_url: string } => record(item)
      && typeof item.name === 'string' && item.name.toLowerCase().endsWith(`.${installer}`)
      && githubUrl(item.browser_download_url))
    : undefined;
  return {
    version: data.tag_name.replace(/^v/, ''),
    url: data.html_url,
    installerUrl: asset?.browser_download_url,
    notes: typeof data.body === 'string' ? data.body.slice(0, 4000) : '',
  };
}

/** Compare dotted version numbers: positive when a is newer than b. */
export function compareVersions(a: string, b: string): number {
  const parts = (version: string) => (version.replace(/^v/, '').match(/^\d+(\.\d+)*/)?.[0] ?? '0').split('.').map(Number);
  const left = parts(a);
  const right = parts(b);
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    const diff = (left[index] ?? 0) - (right[index] ?? 0);
    if (diff) return diff;
  }
  return 0;
}

/** The library: the downloaded list in its own order, plus any built-in recipe it leaves out. */
export function mergeCatalog(builtIn: Recipe[], catalog: Catalog | null): Recipe[] {
  if (!catalog) return builtIn;
  const ids = new Set(catalog.recipes.map((recipe) => recipe.id));
  return [...catalog.recipes, ...builtIn.filter((recipe) => !ids.has(recipe.id))];
}

export function catalogChanges(current: Recipe[], next: Recipe[]): { added: number; revised: number } {
  const before = new Map(current.map((recipe) => [recipe.id, JSON.stringify(recipe)]));
  let added = 0;
  let revised = 0;
  for (const recipe of next) {
    const previous = before.get(recipe.id);
    if (previous === undefined) added++;
    else if (previous !== JSON.stringify(recipe)) revised++;
  }
  return { added, revised };
}

/** How often the app looks for updates by itself. */
export const AUTO_CHECK_INTERVAL = 24 * 60 * 60 * 1000;
/** Due when a day has passed since the last check that reached a server, or the clock went back. */
export function updateCheckDue(last: number, now: number): boolean {
  return !(last > 0) || now < last || now - last >= AUTO_CHECK_INTERVAL;
}
