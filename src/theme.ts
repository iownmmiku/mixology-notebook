import { useSyncExternalStore } from 'react';
import { bakeGrain } from './grain';

/**
 * Looks the notebook can be printed in. The default is the warm paper menu; the
 * others only change colours and ornaments (theme stylesheets under
 * src/themes/, keyed on <html data-theme>), never the layout or the data.
 *
 * public/theme-boot.js applies the saved look before the first paint, so keep
 * its key and ids in step with these.
 */
export const THEME_KEY = 'mixology-theme-v1';

export type ThemeId = 'press' | 'goddess';

export type ThemeOption = {
  id: ThemeId;
  name: string;
  english: string;
  note: string;
  /** Browser and system bar colour (meta theme-color). */
  bar: string;
};

export const THEMES: ThemeOption[] = [
  { id: 'press', name: '印刷酒单', english: 'the printed menu', note: '米色纸张、黑墨与朱红套印。', bar: '#efe5cf' },
  {
    id: 'goddess',
    name: '酒鬼女神的酒诡',
    english: 'the goddess’s shot trick',
    note: '午夜酒馆：深紫天鹅绒、玫红烛蜡与烫金花饰。',
    bar: '#140e15',
  },
];

/** A few lines of copy that change with the look. */
export const THEME_COPY: Record<ThemeId, { brandSub: string; motto: [string, string] }> = {
  press: { brandSub: '私人酒吧 · 自用本', motto: ['慢慢探索，认真记录，', '找到属于你的那一杯。'] },
  goddess: { brandSub: '午夜酒馆 · 女神在座', motto: ['斟满这一杯，规则由你定；', '别贪杯，女神在看着。'] },
};

const isTheme = (value: unknown): value is ThemeId => THEMES.some((theme) => theme.id === value);

export function savedTheme(): ThemeId {
  try {
    const value = localStorage.getItem(THEME_KEY);
    return isTheme(value) ? value : 'press';
  } catch {
    return 'press';
  }
}

let current: ThemeId | undefined;
const listeners = new Set<() => void>();

/** The look now showing, for components whose copy follows it. */
export function useTheme(): ThemeId {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => (current ??= savedTheme()),
  );
}

/** Shows a look at once; `save` also keeps it for the next start. */
export function applyTheme(id: ThemeId, { save = false } = {}): void {
  current = id;
  listeners.forEach((listener) => listener());
  const root = document.documentElement;
  if (id === 'press') delete root.dataset.theme;
  else root.dataset.theme = id;
  const bar = THEMES.find((theme) => theme.id === id)?.bar;
  if (bar) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bar);
  if (save) {
    try {
      if (id === 'press') localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, id);
    } catch {
      // Private mode or full storage: the look still applies until the app closes.
    }
  }
  // Each look prints on its own paper: draw that texture again.
  void bakeGrain(root);
}
