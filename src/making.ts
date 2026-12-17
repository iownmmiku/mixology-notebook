import { normalizeIngredient } from "./domain";
import type { Ingredient, Recipe } from './types';

export function formatOunces(ml: number) {
  const ounces = ml / 30;
  return String(Number(ounces.toFixed(3)));
}

export function quantity(item: Ingredient, scale: number, unit: string) {
  if (item.unit === '适量') return item.unit;
  if (unit === 'oz' && item.unit === 'ml') return formatOunces(item.amount * scale) + ' oz';
  return Number((item.amount * scale).toFixed(4)) + ' ' + item.unit;
}

// Leave batch recipes and source references intact, including the four-glass example.
export function scaledStep(step: string, scale: number, unit: string) {
  if (step.startsWith('另做基底：') || step.startsWith('制作基底：')) return step;
  return step.replace('来源每四杯用 5–10ml', '来源每四杯用 5–10毫升')
    .replace(/(?:(\d+(?:\.\d+)?)–)?(\d+(?:\.\d+)?)\s*(ml|片黄瓜)/gi,
      (_, low, high, suffix) => {
        const oz = unit === 'oz' && suffix.toLowerCase() === 'ml';
        const number = (s: string) => oz ? formatOunces(+s * scale) : Number((+s * scale).toFixed(4));
        return (low ? number(low) + '–' : '') + number(high) + ' ' + (oz ? 'oz' : suffix);
      })
    .replace('来源每四杯用 5–10毫升', '来源每四杯用 5–10ml')
    .replace('单杯量取', '量取').replace('这杯先用', '先用');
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

export function stepIngredients(step: string, ingredients: Ingredient[]) {
  const mentioned = ingredients.filter(item => {
    const name = normalizeIngredient(item.name).split(/[（(]/)[0];
    return step.toLowerCase().includes(name.toLowerCase()) ||
      (name.endsWith('叶') && step.includes(name.slice(0, -1))) ||
      (name.endsWith('糖浆') && step.includes('糖浆'));
  });
  return mentioned.length && !/全部|所有|其余|剩余/.test(step) ? mentioned : ingredients;
}
