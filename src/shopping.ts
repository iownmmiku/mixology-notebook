import { normalizeIngredient, satisfies } from './domain';
import type { Recipe } from './types';

type Match = { recipe: Recipe; missing: string[] };
export type Plan = { items: string[]; drinks: Recipe[]; stars: number };

// Build minimal purchases per recipe, then combine them. Every useful basket
// is a union of these sets. A specific bottle may cover multiple requirements.
export function shoppingPlans(matches: Match[], limit: number, favorites: string[]): Plan[] {
  const names = new Map<string, string>();
  for (const { missing } of matches)
    for (const item of missing) names.set(normalizeIngredient(item), item);
  const keys = [...names.keys()];
  const options = keys.map(required => keys.flatMap((key, i) => satisfies(key, required) ? [i] : []));
  const bundles = new Map<string, Set<Recipe>>();
  const seen = new Set<string>();
  for (const { recipe, missing } of matches) {
    if (!missing.length || seen.has(recipe.id)) continue;
    seen.add(recipe.id);
    const needs = missing.map(normalizeIngredient);
    function cover(items: number[]) {
      const next = needs.find(n => !items.some(i => satisfies(keys[i], n)));
      if (!next) {
        if (items.some(i => needs.every(n => items.some(j => j !== i && satisfies(keys[j], n))))) return;
        const id = items.slice().sort().join(',');
        if (!bundles.has(id)) bundles.set(id, new Set());
        bundles.get(id)!.add(recipe);
      } else if (items.length < limit) {
        for (const i of options[keys.indexOf(next)]) cover([...items, i]);
      }
    }
    cover([]);
  }
  const stars = new Set(favorites);
  // A single used only to fill spare slots adds its own score. If it
  // contributes to a pair or triple, that bundle is also considered directly.
  const singles = [...bundles.keys()].filter(k => !k.includes(','))
    .map(key => {
      const set = bundles.get(key)!;
      return { key, stars: [...set].filter(r => stars.has(r.id)).length, count: set.size };
    })
    .sort((a,b) => b.stars - a.stars || b.count - a.count)
    .slice(0, 4 + limit).map(s => s.key);
  const best: Plan[] = [];
  const visited = new Set<string>();
  function consider(items: string[]) {
    const id = items.sort().join(',');
    if (visited.has(id)) return;
    visited.add(id);
    const unlocked = new Set<Recipe>();
    for (let mask = 1; mask < (1 << items.length); mask++) {
      const subset = items.filter((_, i) => mask & (1 << i)).join(',');
      bundles.get(subset)?.forEach(r => unlocked.add(r));
    }
    const drinks = [...unlocked].sort((a, b) => Number(stars.has(b.id)) - Number(stars.has(a.id)));
    const plan = { items: items.map(i => names.get(keys[+i])!), drinks, stars: drinks.filter(r => stars.has(r.id)).length };
    best.push(plan);
    best.sort((a,b) => b.stars - a.stars || b.drinks.length - a.drinks.length || a.items.length - b.items.length);
    if (best.length > 4) best.pop();
    if (items.length < limit) for (const single of singles)
      if (!items.includes(single)) consider([...items, single]);
  }
  // Two pairs can share one item. Index them by that shared item.
  const peers = new Map<string, string[]>();
  for (const id of bundles.keys()) {
    const items = id.split(',');
    consider(items);
    if (limit === 3 && items.length === 2) {
      for (const key of items) {
        const others = peers.get(key) || [];
        for (const other of others) consider([...items, other]);
        others.push(items.find(i => i !== key)!);
        peers.set(key, others);
      }
    }
  }
  return best;
}
