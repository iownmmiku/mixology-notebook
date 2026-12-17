import test from 'node:test';
import assert from 'node:assert/strict';
import { builtInRecipes as recipes } from '../src/data/recipes';
import { allowedRecipes, linkRecipes, pantryMatches, missingFor, substitutes } from '../src/domain';
import { scaledStep, duration, quantity, stepIngredients } from '../src/making';
import { shoppingPlans } from '../src/shopping';
import type { Ingredient } from '../src/types';

const item = (name: string, amount: number, unit = 'ml'): Ingredient => ({ name, amount, unit });

test('linked cards obey alcohol, garnish, and pantry constraints', () => {
  const allowed = allowedRecipes('只要无酒精，不要薄荷', recipes, []);
  assert.deepEqual(linkRecipes('不推荐内格罗尼', allowed), []);
  assert.ok(allowed.length && allowed.every(r => !r.garnish.includes('薄荷') && !r.strength));
  assert.deepEqual(allowedRecipes('只用酒柜原料', recipes, []), []);
});

test('suggestions distinguish owned substitutions and respect exclusions', () => {
  assert.equal(substitutes(['波本'], ['黑麦'])[0].owned, true);
  assert.deepEqual(substitutes(['波本'], ['黑麦'], '不要黑麦威士忌'), []);
  assert.deepEqual(substitutes(['青柠汁'], ['柠檬'], '不要柑橘'), []);
  assert.deepEqual(substitutes(['糖浆'], [], '不要蜂蜜'), []);
});

test('batch sizes, ranges and times are independent', () => {
  assert.equal(scaledStep('制作基底：水 100ml', 2, 'ml'), '制作基底：水 100ml');
  assert.equal(scaledStep('量取 7.5–15 ml，摇和 15 秒', 2, 'ml'), '量取 15–30 ml，摇和 15 秒');
  assert.equal(scaledStep('加入 30ml', .5, 'oz'), '加入 0.5 oz');
  assert.equal(duration('先加 30ml，摇和约 15 秒'), 15);
  assert.equal(duration('静置 5 分钟'), 300);
  assert.equal(duration('搅拌 10–15 次'), 0);
});

test('ounces round to the quarter ounce and spoon-sized amounts stay in ml', () => {
  assert.equal(quantity(item('糖浆', 20), 1, 'oz'), '0.75 oz');
  assert.equal(quantity(item('柠檬汁', 25), 1, 'oz'), '0.75 oz');
  assert.equal(quantity(item('金酒', 50), 1, 'oz'), '1.75 oz');
  assert.equal(quantity(item('糖浆', 7.5), 1, 'oz'), '0.25 oz');
  assert.equal(quantity(item('石榴糖浆', 5), 1, 'oz'), '5 ml');
  assert.equal(quantity(item('糖浆', 20), 1.5, 'ml'), '30 ml');
  assert.equal(quantity(item('苏打水', 0, '适量'), 2, 'oz'), '适量');
  assert.equal(quantity(item('薄荷叶', 8, '片'), 1.5, 'oz'), '12 片');
});

test('steps keep source quotes as written, count whole pieces and give a range one unit', () => {
  const grenadine = '来源每四杯用 5–10ml，先用 1.25ml，喜欢更甜可增至 2.5ml。';
  assert.equal(scaledStep(grenadine, 2, 'ml'), '来源每四杯用 5–10ml，先用 2.5 ml，喜欢更甜可增至 5 ml。');
  assert.equal(scaledStep(grenadine, 1, 'oz'), '来源每四杯用 5–10ml，先用 1.25 ml，喜欢更甜可增至 2.5 ml。');
  assert.equal(scaledStep('轻压 2–3 片黄瓜', 1.5, 'ml'), '轻压 3–5 片黄瓜');
  assert.equal(scaledStep('轻压 2–3 片黄瓜', .5, 'ml'), '轻压 1–2 片黄瓜');
  assert.equal(scaledStep('可在 7.5–15 ml 范围内调整', 1, 'oz'), '可在 0.25–0.5 oz 范围内调整');
  assert.equal(scaledStep('可在 5–10 ml 范围内调整', 1, 'oz'), '可在 5–10 ml 范围内调整');
  for (const recipe of recipes) for (const step of recipe.steps) {
    assert.doesNotMatch(scaledStep(step, 3, 'oz'), /\d\.\d{3}/, step);
  }
});

test('a step naming a kind of spirit lists that bottle only', () => {
  const ingredients = [item('波本威士忌', 60), item('方糖', 1, '块'), item('安格仕苦精', 2, 'dash')];
  assert.deepEqual(stepIngredients('加入大冰块和威士忌，搅拌至冰凉。', ingredients).map(i => i.name), ['波本威士忌']);
  assert.deepEqual(stepIngredients('方糖上滴苦精，压碎。', ingredients).map(i => i.name), ['方糖', '安格仕苦精']);
  assert.equal(stepIngredients('加入冰块再用力摇和。', ingredients), ingredients);
  assert.equal(stepIngredients('倒入全部威士忌。', ingredients), ingredients);
  assert.deepEqual(stepIngredients('加入波本和碎冰。', ingredients).map(i => i.name), ['波本威士忌']);
  const sour = [item('金酒', 45), item('鲜榨柠檬汁', 20), item('糖浆', 15), item('苏打水', 60)];
  assert.deepEqual(stepIngredients('前三种材料加冰摇和。', sour).map(i => i.name), ['金酒', '鲜榨柠檬汁', '糖浆']);
});

test('basket results match inventory, prioritize favorites and handle shared purchases', () => {
  const pantry = ['金酒', '青柠汁', '糖浆'];
  const matches = pantryMatches(recipes, pantry);
  for (const limit of [1,2,3]) {
    for (const plan of shoppingPlans(matches, limit, ['iba-negroni'])) {
      assert.ok(plan.items.length <= limit);
      assert.deepEqual(new Set(plan.drinks), new Set(matches.filter(m => m.missing.length &&
        !missingFor(m.recipe, [...pantry,...plan.items]).length).map(m => m.recipe)));
    }
  }
  assert.equal(shoppingPlans(matches, 2, ['iba-negroni'])[0].stars, 1);
  const pairs = [['a','b'],['b','c'],['a','c']].map((missing,i) => ({ recipe: recipes[i], missing }));
  assert.equal(shoppingPlans(pairs, 3, [])[0].drinks.length, 3);
});
