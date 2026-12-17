import { normalizeIngredient } from "./domain";
import type { Ingredient, Recipe } from './types';

/** A quarter ounce in ml (1 oz ≈ 30 ml, as in the recipe sources). */
const QUARTER_OUNCE = 7.5;
const plain = (n: number) => String(Number(n.toFixed(4)));
const ounces = (ml: number) => String(Math.round(ml / QUARTER_OUNCE) / 4);

/**
 * A volume in the chosen unit. Ounces round to the quarter ounce a jigger
 * measures; anything under a quarter ounce is measured with a spoon or
 * dropper, so it stays in ml.
 */
export function volume(ml: number, unit: string) {
  return unit === 'oz' && ml >= QUARTER_OUNCE
    ? { amount: ounces(ml), unit: 'oz' }
    : { amount: plain(ml), unit: 'ml' };
}

export function measure(item: Ingredient, scale: number, unit: string) {
  if (item.unit === '适量') return { amount: item.unit, unit: '' };
  if (item.unit === 'ml') return volume(item.amount * scale, unit);
  return { amount: plain(item.amount * scale), unit: item.unit };
}

export function quantity(item: Ingredient, scale: number, unit: string) {
  const { amount, unit: label } = measure(item, scale, unit);
  return label ? amount + ' ' + label : amount;
}

const STEP_AMOUNT = /(?:(\d+(?:\.\d+)?)–)?(\d+(?:\.\d+)?)\s*(ml|片黄瓜)/gi;

function scaleAmount(low: string | undefined, high: string, suffix: string, scale: number, unit: string) {
  const from = low === undefined ? undefined : +low * scale;
  const to = +high * scale;
  let parts: string[];
  let label: string;
  if (suffix.toLowerCase() !== 'ml') {
    // Counted pieces stay whole.
    parts = [from, to].flatMap(n => n === undefined ? [] : [String(Math.max(1, Math.round(n)))]);
    label = suffix;
  } else {
    // Both ends of a range share one unit, chosen by the smaller end.
    const oz = volume(from ?? to, unit).unit === 'oz';
    parts = [from, to].flatMap(n => n === undefined ? [] : [oz ? ounces(n) : plain(n)]);
    label = oz ? 'oz' : 'ml';
  }
  if (parts.length === 2 && parts[0] === parts[1]) parts.pop();
  return parts.join('–') + ' ' + label;
}

/**
 * Amounts in a step follow the number of glasses. Batch preparations and any
 * clause quoting the source ("来源…") describe their own quantities and stay
 * as written.
 */
export function scaledStep(step: string, scale: number, unit: string) {
  if (/^(另做|制作)基底：/.test(step)) return step;
  return step.split(/(?<=[，。；])/)
    .map(clause => clause.includes('来源') ? clause : clause.replace(STEP_AMOUNT,
      (_, low: string | undefined, high: string, suffix: string) =>
        scaleAmount(low, high, suffix, scale, unit)))
    .join('');
}

export function duration(step: string) {
  const match = step.match(/(\d+)\s*(秒|分钟)/);
  return match ? Number(match[1]) * (match[2] === '分钟' ? 60 : 1) : 0;
}

export function progressKey(recipe: Recipe) {
  return 'mixology-making-v1:' + recipe.id;
}
export function readProgress(recipe: Recipe) {
  try {
    const data = JSON.parse(localStorage.getItem(progressKey(recipe)) || 'null');
    const valid = (n: number) => Number.isInteger(n) && n >= 0 && n < recipe.steps.length;
    if (data && data.steps === JSON.stringify(recipe.steps) && valid(data.index)
      && Array.isArray(data.done) && data.done.every(valid)
      && Number.isFinite(data.scale) && data.scale >= .5 && data.scale <= 12
      && Number.isInteger(data.elapsed) && data.elapsed >= 0) {
      return { index: Number(data.index), done: [...new Set<number>(data.done)], scale: Number(data.scale), elapsed: Number(data.elapsed) };
    }
  } catch { /* Optional local progress. */ }
  return null;
}

// Steps often name a bottle by its kind ("加入威士忌") or, for spirits, by
// what sets it apart ("加入波本") rather than in full ("波本威士忌").
const KINDS = ['威士忌', '朗姆酒', '金酒', '伏特加', '龙舌兰', '白兰地', '利口酒', '起泡酒', '味美思', '苦精', '糖浆'];
const SPIRITS = ['威士忌', '朗姆酒', '金酒', '龙舌兰', '白兰地'];
const COUNTS: Record<string, number> = { 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6 };

function mentions(text: string, name: string) {
  return text.includes(name) ||
    (name.endsWith('叶') && text.includes(name.slice(0, -1))) ||
    KINDS.some(kind => name.endsWith(kind) && text.includes(kind)) ||
    SPIRITS.some(kind => name.endsWith(kind) && name.length - kind.length >= 2
      && text.includes(name.slice(0, -kind.length)));
}

export function stepIngredients(step: string, ingredients: Ingredient[]) {
  // "前三种材料…" refers to the list order.
  const first = step.match(/前([两二三四五六])种(?:材料|原料)/);
  if (first && COUNTS[first[1]] < ingredients.length) return ingredients.slice(0, COUNTS[first[1]]);
  const text = step.toLowerCase();
  const mentioned = ingredients.filter(item =>
    [item.name, normalizeIngredient(item.name)]
      .some(name => mentions(text, name.split(/[（(]/)[0].toLowerCase())));
  return mentioned.length && !/全部|所有|其余|剩余/.test(step) ? mentioned : ingredients;
}
