import test from 'node:test';
import assert from 'node:assert/strict';
import { builtInRecipes as recipes } from '../src/data/recipes';
import { allowedRecipes, linkRecipes, pantryMatches, missingFor, substitutes } from '../src/domain';
import { scaledStep, duration } from '../src/making';
import { shoppingPlans } from '../src/shopping';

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
