import type { Recipe } from './types';

/** Aliases describe the same ingredient; distinct liqueurs intentionally stay distinct. */
const aliasGroups: Record<string, string[]> = {
  '金酒': ['琴酒', '杜松子酒', 'gin'],
  '伦敦干金酒': ['伦敦干琴酒', 'london dry gin'],
  '老汤姆金酒': ['老汤姆琴酒', 'old tom gin'],
  '伏特加': ['vodka'],
  '威士忌': ['whisky', 'whiskey'],
  '波本威士忌': ['波本', 'bourbon', 'bourbon whiskey'],
  '黑麦威士忌': ['黑麦', 'rye whiskey', 'rye whisky'],
  '苏格兰威士忌': ['scotch', 'scotch whisky'],
  '爱尔兰威士忌': ['irish whiskey'],
  '朗姆酒': ['朗姆', 'rum'],
  '白朗姆酒': ['白朗姆', 'white rum', 'light rum'],
  '金色朗姆酒': ['金朗姆酒', '金朗姆', 'gold rum'],
  '深色朗姆酒': ['黑朗姆酒', '黑朗姆', 'dark rum'],
  '陈年朗姆酒': ['陈年朗姆', 'aged rum'],
  '白兰地': ['brandy'],
  '干邑': ['干邑白兰地', 'cognac'],
  '苹果白兰地': ['calvados'],
  '龙舌兰': ['龙舌兰酒', 'tequila'],
  '银龙舌兰': ['银龙舌兰酒', '白龙舌兰', 'blanco tequila', 'silver tequila'],
  '麦斯卡': ['梅斯卡尔', 'mezcal'],
  '青柠汁': ['鲜榨青柠汁', '新鲜青柠汁', '鲜榨酸橙汁', '酸橙汁', 'lime juice'],
  '柠檬汁': ['鲜榨柠檬汁', '新鲜柠檬汁', 'lemon juice'],
  '菠萝汁': ['鲜榨菠萝汁', '凤梨汁', '鲜榨凤梨汁', 'pineapple juice'],
  '橙汁': ['鲜榨橙汁', 'orange juice'],
  '西柚汁': ['葡萄柚汁', '鲜榨西柚汁', 'grapefruit juice'],
  '苏打水': ['气泡水', '苏打', 'soda water', 'club soda', 'sparkling water'],
  '汤力水': ['通宁水', 'tonic water'],
  '姜汁啤酒': ['无酒精姜汁啤酒（汽水）', '无酒精姜汁啤酒', 'alcohol-free ginger beer', 'ginger beer'],
  '糖浆': ['简单糖浆', '原味糖浆', 'simple syrup', 'sugar syrup'],
  '石榴糖浆': ['红石榴糖浆', 'grenadine', 'grenadine syrup'],
  '姜糖浆': ['ginger syrup'],
  '蜂蜜糖浆': ['honey syrup'],
  '甜味美思': ['甜味美丝', '红味美思', 'sweet vermouth'],
  '干味美思': ['干味美丝', 'dry vermouth'],
  '君度橙酒': ['君度', 'cointreau'],
  '金巴利': ['campari'],
  '阿佩罗': ['aperol'],
  '本笃会': ['本笃会利口酒', 'dom benedictine', 'benedictine'],
  '玛拉斯奇诺利口酒': ['maraschino', 'maraschino liqueur'],
  '绿色查特酒': ['绿查特酒', 'green chartreuse'],
  '黄查特酒': ['黄色查特酒', 'yellow chartreuse'],
  '圣日耳曼': ['接骨木花利口酒', 'st germain'],
  '费尔南布兰卡苦酒': ['fernet branca', 'fernet-branca'],
  '安格仕苦精': ['安格斯特拉苦精', 'angostura bitters'],
  '佩肖苦精': ['peychauds bitters', "peychaud's bitters"],
  '薄荷叶': ['新鲜薄荷叶', '薄荷', 'mint'],
  '罗勒叶': ['罗勒', 'basil'],
  '覆盆子': ['树莓', 'raspberry'],
  '覆盆子糖浆': ['树莓糖浆'],
  '覆盆子利口酒': ['树莓利口酒'],
  '淡奶油': ['鲜奶油', 'cream'],
  '蛋清': ['巴氏杀菌蛋清', 'egg white', 'pasteurized egg white'],
  'Applejack苹果白兰地': ['applejack', 'applejack 苹果白兰地'],
  'Reposado龙舌兰': ['reposado tequila', '陈酿龙舌兰'],
  '细砂糖': ['白砂糖', '砂糖'],
  '浓缩咖啡': ['espresso', '意式浓缩'],
};

const keyFor = (value: string) => value.normalize('NFKC').trim().toLowerCase().replace(/[\s·._'’\-]+/g, '');
const aliases = new Map<string, string>();
for (const [canonical, names] of Object.entries(aliasGroups)) {
  for (const name of [canonical, ...names]) aliases.set(keyFor(name), canonical);
}

export function normalizeIngredient(name: string): string {
  const key = keyFor(name);
  return aliases.get(key) ?? key;
}

// Matching is directional: a specific whisky can satisfy "whisky", but an
// unspecified whisky cannot satisfy a recipe that specifically asks for bourbon.
const parents: Record<string, string[]> = {
  '波本威士忌': ['威士忌'], '黑麦威士忌': ['威士忌'], '苏格兰威士忌': ['威士忌'],
  '爱尔兰威士忌': ['威士忌'], '日本威士忌': ['威士忌'], '加拿大威士忌': ['威士忌'],
  '伦敦干金酒': ['金酒'], '老汤姆金酒': ['金酒'],
  '白朗姆酒': ['朗姆酒'], '金色朗姆酒': ['朗姆酒'], '深色朗姆酒': ['朗姆酒'],
  '陈年朗姆酒': ['朗姆酒'], '牙买加朗姆酒': ['朗姆酒'], '151朗姆酒': ['朗姆酒'],
  '干邑': ['白兰地'], '苹果白兰地': ['白兰地'],
  '银龙舌兰': ['龙舌兰'], '陈年龙舌兰': ['龙舌兰'], '金龙舌兰': ['龙舌兰'],
  '加拿大黑麦威士忌': ['黑麦威士忌', '加拿大威士忌', '威士忌'],
  'Applejack苹果白兰地': ['苹果白兰地', '白兰地'],
  '菲诺雪莉酒': ['雪莉酒'], '阿蒙提亚多雪莉酒': ['雪莉酒'],
  'Reposado龙舌兰': ['龙舌兰'],
  '高酒度金酒': ['金酒'],
  '农业朗姆酒': ['朗姆酒'], '圭亚那朗姆酒': ['朗姆酒'],
  '高酒度牙买加朗姆酒': ['牙买加朗姆酒', '朗姆酒'],
  // Whole fruit can be squeezed or peeled at home; juice cannot become wedges.
  '青柠': ['青柠汁'], '柠檬': ['柠檬汁', '柠檬皮'], '橙子': ['橙汁'],
};

export function satisfies(available: string, required: string): boolean {
  return available === required || (parents[available] ?? []).includes(required);
}

const searchKey = (value: string) => value.normalize('NFKC').toLowerCase().replace(/\s+/g, '');

/** Every space- or comma-separated term must match a name, flavour, garnish or ingredient. */
export function searchRecipes(recipes: Recipe[], query: string): Recipe[] {
  const terms = query.split(/[\s,，、;；/]+/).map(term => term.trim()).filter(Boolean);
  if (!terms.length) return recipes;
  return recipes.filter(recipe => {
    const text = searchKey([
      recipe.name, recipe.englishName, recipe.base, recipe.description, recipe.garnish,
      ...recipe.profile, ...recipe.ingredients.map(item => item.name),
    ].join(' '));
    const ingredients = recipe.ingredients.map(item => normalizeIngredient(item.name));
    return terms.every(term => text.includes(searchKey(term))
      || ingredients.some(name => name.includes(normalizeIngredient(term))));
  });
}

function requiredIngredients(recipe: Recipe): string[] {
  const seen = new Set<string>();
  return recipe.ingredients.filter(item => !item.optional).map(item => item.name).filter(name => {
    const key = normalizeIngredient(name);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function missingFor(recipe: Recipe, pantry: string[]): string[] {
  const available = [...new Set(pantry.map(normalizeIngredient))];
  return requiredIngredients(recipe).filter(name => !available.some(item => satisfies(item, normalizeIngredient(name))));
}

export function pantryMatches(recipes: Recipe[], pantry: string[]): { recipe: Recipe; missing: string[]; matched: number }[] {
  return recipes.map((recipe, order) => {
    const missing = missingFor(recipe, pantry);
    return { recipe, missing, matched: requiredIngredients(recipe).length - missing.length, order };
  }).sort((a, b) => a.missing.length - b.missing.length || b.matched - a.matched || a.order - b.order)
    .map(({ recipe, missing, matched }) => ({ recipe, missing, matched }));
}

/**
 * For a general spirit such as "朗姆酒", the specific kinds that recipes ask for
 * and how many more recipes each would make possible. Empty when nothing gains.
 */
export function refinementsFor(item: string, recipes: Recipe[], pantry: string[]): { name: string; unlocks: number }[] {
  const generic = normalizeIngredient(item);
  const children = Object.entries(parents).filter(([, list]) => list.includes(generic)).map(([child]) => child);
  if (!children.length) return [];
  const available = pantry.map(normalizeIngredient);
  if (children.some(child => available.includes(child))) return [];
  const uses = new Map<string, number>();
  for (const recipe of recipes) {
    for (const name of requiredIngredients(recipe)) {
      const key = normalizeIngredient(name);
      if (children.includes(key)) uses.set(key, (uses.get(key) ?? 0) + 1);
    }
  }
  const ready = (list: string[]) => recipes.filter(recipe => missingFor(recipe, list).length === 0).length;
  const current = ready(pantry);
  const options = [...uses.keys()].map(name => ({
    name,
    uses: uses.get(name) ?? 0,
    unlocks: ready([...pantry.filter(entry => normalizeIngredient(entry) !== generic), name]) - current,
  })).filter(option => option.unlocks > 0 || option.uses >= 5)
    .sort((a, b) => b.unlocks - a.unlocks || b.uses - a.uses);
  return options.some(option => option.unlocks > 0)
    ? options.slice(0, 5).map(({ name, unlocks }) => ({ name, unlocks }))
    : [];
}

export function shoppingSuggestions(recipes: Recipe[], pantry: string[]): { ingredient: string; unlocks: number }[] {
  const uniqueRecipes = [...new Map(recipes.map(recipe => [recipe.id, recipe])).values()];
  const incomplete = uniqueRecipes.map(recipe => ({ missing: missingFor(recipe, pantry) })).filter(item => item.missing.length > 0);
  const candidates = new Map<string, string>();
  for (const { missing } of incomplete) {
    for (const name of missing) candidates.set(normalizeIngredient(name), name);
  }
  const missingGroups = incomplete.map(({ missing }) => missing.map(normalizeIngredient));
  return [...candidates.entries()].map(([candidate, ingredient]) => ({
    ingredient,
    unlocks: missingGroups.filter(missing => missing.every(required => satisfies(candidate, required))).length,
  })).filter(item => item.unlocks > 0).sort((a, b) => b.unlocks - a.unlocks || a.ingredient.localeCompare(b.ingredient, 'zh-CN'));
}

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function containsTerm(text: string, term: string): boolean {
  if (!term) return false;
  const normalizedText = text.normalize('NFKC').toLowerCase();
  const normalizedTerm = term.normalize('NFKC').toLowerCase();
  return /[a-z]/i.test(normalizedTerm)
    ? new RegExp(`(^|[^a-z])${escapeRegExp(normalizedTerm)}([^a-z]|$)`, 'i').test(normalizedText)
    : normalizedText.includes(normalizedTerm);
}

type RequestConstraints = {
  alcoholFree: boolean; exclusions: string[]; positiveText: string; pantryOnly: boolean;
  lighter: boolean; stronger: boolean; lessSweet: boolean; lessSour: boolean;
};

// Degree words are preferences, not exclusions: "不要太烈" asks for a lighter drink.
const lighterRequest = /不要太烈|别太烈|不太烈|不要那么烈|别那么烈|不要太冲|别太冲|不要太浓|别太浓|淡一点|淡一些|度数低|度数别太高|少点酒|微醺|低度|低酒精|轻盈|light(?![ -]?rum)|low[ -]alcohol/g;
const lessSweetRequest = /不要太甜|别太甜|不太甜|不要那么甜|别那么甜|少甜|少糖|不甜|别甜|偏干|干一点|干型/g;
const lessSourRequest = /不要太酸|别太酸|不太酸|不要那么酸|别那么酸|不酸|别酸/g;

const fruitTerms = ['柠檬', '青柠', '菠萝', '橙', '西柚', '苹果', '草莓', '芒果', '百香果', '覆盆子', '香蕉', '黄瓜', '石榴', '葡萄', '蔓越莓', '蓝莓', '黑莓', '樱桃', '荔枝'];
const foodTerms = [...fruitTerms, '咖啡', '杏仁', '豆蔻', '芫荽', '橙花', '玫瑰', '洛神', '月桂', '鼠尾草', '八角', '蜂蜜'];

function constraintsFor(question: string, recipes: Recipe[]): RequestConstraints {
  const original = question.normalize('NFKC').toLowerCase().replace(/(?:对)?([^,，。;；!?！？]+?)过敏/g, '排除$1');
  const lighter = new RegExp(lighterRequest.source).test(original);
  const lessSweet = new RegExp(lessSweetRequest.source).test(original);
  const lessSour = new RegExp(lessSourRequest.source).test(original);
  const text = original.replace(lighterRequest, ' ').replace(lessSweetRequest, ' ').replace(lessSourRequest, ' ');
  const negative = /(?:不想要|不想喝|不能喝|不喜欢|不要|不加|不含|不放|不用|不喝|避开|排除|去掉|without\s+|avoid\s+|exclude\s+|allergic\s+to\s+|no\s+)([^,，。;；!?！？]+?)(?=$|[,，。;；!?！？]|但|不过|而是)/g;
  const exclusions = new Set<string>();
  const terms = [
    ...recipes.flatMap(recipe => recipe.ingredients.map(item => item.name)),
    ...Object.entries(aliasGroups).flatMap(([canonical, names]) => [canonical, ...names]),
    ...Object.keys(parents), ...Object.values(parents).flat(), '乳制品', '奶', '蛋', '糖', '利口酒', '椰子', '柑橘', ...foodTerms,
  ];
  const distinctTerms = [...new Set(terms)].sort((a, b) => b.length - a.length);
  let positiveText = text;
  for (const match of text.matchAll(negative)) {
    let clause = match[1];
    for (const term of distinctTerms) {
      if (containsTerm(clause, term)) {
        exclusions.add(normalizeIngredient(term));
        // Remove the longest match before checking shorter category/alias names.
        clause = clause.replace(new RegExp(escapeRegExp(term), 'gi'), ' ');
      }
    }
    positiveText = positiveText.replace(match[0], ' ');
  }
  const alcoholFree = /无酒精|不含酒精|不加酒精|不要(?:含)?酒精|零酒精|不喝酒|不想喝酒|不能喝酒|不饮酒|non[ -]?alcoholic|alcohol[ -]?free|mocktail|zero[ -]?proof|0\s*%/.test(text)
    && !/不要无酒精|不想(?:要|喝)无酒精/.test(text);
  return {
    alcoholFree,
    exclusions: [...exclusions],
    positiveText,
    lighter,
    stronger: !lighter && /高度|烈|够劲|强劲|strong|boozy/.test(positiveText),
    lessSweet,
    lessSour,
    pantryOnly: /(?:只用|只使用|仅用)(?:我(?:的)?|当前|现在)?(?:现有|已有|酒柜|手头)|只推荐能(?:做|调)|现在能(?:做|调)|用现有(?:材料|原料)|(?:现有|已有|手头)(?:材料|原料).*能(?:做|调)|酒柜(?:里|中)?.*(?:能|可以)(?:做|调)|only.*(?:pantry|available ingredients)/.test(text),
  };
}

function excludedIngredient(name: string, excluded: string): boolean {
  const ingredient = normalizeIngredient(name);
  if (satisfies(ingredient, excluded)) return true;
  if (excluded === '金酒' && (/金酒|琴酒|杜松子酒/.test(ingredient) || containsTerm(name, 'gin'))) return true;
  if (excluded === '伏特加' && (/伏特加/.test(ingredient) || containsTerm(name, 'vodka'))) return true;
  if (excluded === '威士忌' && (/威士忌/.test(ingredient) || containsTerm(name, 'whiskey') || containsTerm(name, 'whisky'))) return true;
  if (excluded === '朗姆酒' && (/朗姆/.test(ingredient) || containsTerm(name, 'rum'))) return true;
  if (excluded === '白兰地' && (/白兰地|干邑/.test(ingredient) || containsTerm(name, 'brandy') || containsTerm(name, 'cognac'))) return true;
  if (excluded === '柑橘') return /橙|柠檬|青柠|西柚|柚子|库拉索/.test(ingredient);
  if (excluded === '椰子') return /椰/.test(ingredient);
  if (foodTerms.includes(excluded)) return ingredient.includes(excluded);
  if (excluded === '乳制品') return /牛奶|奶油|乳酪|奶酪|酸奶/.test(ingredient) && !/椰子|植物|燕麦|杏仁/.test(ingredient);
  if (excluded === '奶') return /牛奶|奶油|乳酪|奶酪|酸奶/.test(ingredient);
  if (excluded === '蛋') return ingredient === '蛋清' || ingredient === '蛋黄' || ingredient === '鸡蛋';
  if (excluded === '糖') return /糖|蜂蜜/.test(ingredient);
  if (excluded === '利口酒') return /利口酒|查特酒|本笃会|圣日耳曼|君度橙酒|加利亚诺|金巴利|阿佩罗|阿玛罗|苦酒/.test(ingredient);
  return false;
}

const alcoholIngredientNames = new Set([
  '金酒', '伏特加', '威士忌', '朗姆酒', '白兰地', '干邑', '龙舌兰', '麦斯卡', '皮斯科', '卡莎萨',
  '君度橙酒', '金巴利', '阿佩罗', '本笃会', '绿色查特酒', '黄查特酒', '圣日耳曼', '加利亚诺',
  '阿玛罗', '香槟', '苦艾酒', '安格仕苦精', '佩肖苦精', '橙味苦精',
]);

/** Recognized alcohol ingredients also protect incorrectly labelled personal recipes. */
export function isAlcoholicIngredient(name: string): boolean {
  if (/无酒精|零酒精|non[ -]?alcoholic|alcohol[ -]?free|0(?:\.0)?\s*%/i.test(name)) return false;
  const ingredient = normalizeIngredient(name);
  if (ingredient === '姜汁啤酒') return false; // The mixer in this recipe collection.
  if (alcoholIngredientNames.has(ingredient)) return true;
  if ((parents[ingredient] ?? []).some(parent => alcoholIngredientNames.has(parent))) return true;
  if (Object.entries(aliasGroups).some(([canonical, names]) =>
    (alcoholIngredientNames.has(canonical) || (parents[canonical] ?? []).some(parent => alcoholIngredientNames.has(parent)))
    && names.some(alias => /[a-z]/i.test(alias) && containsTerm(name, alias)))) return true;
  return /金酒|伏特加|威士忌|朗姆|白兰地|龙舌兰酒|麦斯卡|利口酒|味美思|葡萄酒|起泡酒|波特酒|雪莉酒|查特酒|苦酒|苦精|啤酒|酒精/.test(ingredient);
}

/** Garnish is free text such as "酒渍樱桃与橙皮"; split it into individual items. */
function garnishItems(recipe: Recipe): string[] {
  return recipe.garnish.replace(/[（(][^）)]*[）)]/g, ' ')
    .split(/[、，,；;\/\s]+|与|和|或|及|可选/)
    .map(item => item.trim()).filter(item => item && item !== '无');
}

function garnishExcluded(item: string, excluded: string): boolean {
  if (excludedIngredient(item, excluded)) return true;
  // "薄荷枝" should count for an exclusion of 薄荷叶, whose alias is 薄荷.
  return [excluded, ...(aliasGroups[excluded] ?? [])]
    .some(name => name.length >= 2 && !/[a-z]/i.test(name) && item.includes(name));
}

function matchesConstraints(recipe: Recipe, constraints: RequestConstraints, pantry: string[]): boolean {
  if (constraints.alcoholFree && (recipe.strength !== 0 || recipe.ingredients.some(item => isAlcoholicIngredient(item.name)))) return false;
  if (constraints.exclusions.some(excluded => recipe.ingredients.some(item => excludedIngredient(item.name, excluded))
    || garnishItems(recipe).some(item => garnishExcluded(item, excluded)))) return false;
  return !constraints.pantryOnly || missingFor(recipe, pantry).length === 0;
}

const tasteGroups: [RegExp, RegExp][] = [
  [/酸甜|sweet.*sour|sour.*sweet/, /酸甜|酸爽/],
  [/酸|sour|tart/, /酸|柠檬|青柠/],
  [/甜|sweet/, /(?<!苦)甜|蜂蜜|糖|巧克力/],
  [/清爽|清新|refreshing|fresh/, /清爽|清新|清冽|干爽|气泡/],
  [/苦|bitter/, /苦|草本/],
  [/气泡|汽泡|sparkling|fizz/, /气泡/],
  [/果香|水果|fruit/, /果|莓|桃|苹果|菠萝|柑橘|樱桃|西柚/],
  [/奶香|奶油|creamy/, /奶|柔滑|绵密/],
  [/咖啡|coffee/, /咖啡/],
  [/烟熏|smoky/, /烟熏/],
  [/花香|floral/, /花香|接骨木/],
  [/草本|herbal/, /草本|草药|杜松|薄荷|罗勒/],
];

const occasions: { ask: RegExp; good: RegExp; bad?: RegExp; best?: RegExp; lighter?: boolean }[] = [
  {
    ask: /夏天|夏日|夏季|解暑|消暑|炎热|天热|好热|很热|太热|冰爽|summer/,
    good: /清爽|清新|清冽|气泡|果香|热带|柑橘|薄荷|西瓜|黄瓜|莓/,
    bad: /温暖|奶香|奶油|浓郁|醇厚|热水|热咖啡/, lighter: true,
  },
  {
    ask: /冬天|冬日|冬季|天冷|好冷|很冷|太冷|暖身|暖和|驱寒|热饮|winter|warm/,
    good: /温暖|醇厚|浓郁|香料|奶香|咖啡|热水|热咖啡|肉桂|丁香|蜂蜜/, bad: /冰爽|气泡/,
    best: /热水|热咖啡|热茶|耐热|爱尔兰咖啡杯/,
  },
  { ask: /餐前|饭前|开胃|aperitif|aperitivo/, good: /苦|干爽|草本|开胃/ },
  { ask: /餐后|饭后|甜点|消化|digestif|dessert|after dinner/, good: /(?<!苦)甜|奶|咖啡|巧克力|可可|醇厚|坚果|杏仁/, bad: /开胃|气泡/ },
  { ask: /派对|聚会|朋友|party|brunch|早午餐/, good: /气泡|果香|清爽|热带|起泡/ },
];

// Words that name part of an ingredient: "蔓越莓" should find 蔓越莓汁.
const ingredientWords = [...new Set([...foodTerms, '薄荷', '姜', '番茄', '茶', '可可', '巧克力', '椰', '接骨木', '西瓜', '奶', '辣', '盐'])];

function questionScore(recipe: Recipe, constraints: RequestConstraints): number {
  const question = constraints.positiveText;
  let score = 0;
  if (containsTerm(question, recipe.name) || containsTerm(question, recipe.englishName)) score += 100;
  if (containsTerm(question, recipe.base) && recipe.base !== '无酒精') score += 12;
  const profile = [...recipe.profile, recipe.description].join(' ');
  for (const [request, taste] of tasteGroups) if (request.test(question) && taste.test(profile)) score += 6;
  for (const [canonical, aliasesForIngredient] of Object.entries(aliasGroups)) {
    if ([canonical, ...aliasesForIngredient].some(term => containsTerm(question, term))
      && recipe.ingredients.some(item => satisfies(normalizeIngredient(item.name), canonical))) score += 10;
  }
  for (const ingredient of recipe.ingredients) if (containsTerm(question, ingredient.name)) score += 5;
  for (const word of ingredientWords) {
    if (question.includes(word) && recipe.ingredients.some(item => !item.optional && item.name.includes(word))) score += 8;
  }
  const everything = [profile, recipe.method, recipe.glass, ...recipe.ingredients.map(item => item.name)].join(' ');
  for (const occasion of occasions) {
    if (!occasion.ask.test(question)) continue;
    if (occasion.good.test(everything)) score += 10;
    if (occasion.bad?.test(everything)) score -= 8;
    if (occasion.best?.test(everything)) score += 8;
    if (occasion.lighter) score += (3 - recipe.strength) * 2;
  }
  // "不要太烈" still means a drink with some alcohol, so light drinks rank above mocktails.
  if (constraints.lighter) score += [6, 15, 5, -10][recipe.strength];
  if (constraints.stronger) score += recipe.strength * 5;
  if (constraints.lessSweet) score += (/甜/.test(recipe.profile.join(' ')) ? -8 : 0) + (/干爽|干型|苦/.test(profile) ? 4 : 0);
  if (constraints.lessSour && /酸/.test(recipe.profile.join(' '))) score -= 8;
  if (/简单|容易|新手|easy|simple/.test(question)) score += Math.max(0, 7 - requiredIngredients(recipe).length) * 3;
  return score;
}

function pantryScore(recipe: Recipe, pantry: string[]): number {
  if (!pantry.length) return 0;
  const missing = missingFor(recipe, pantry).length;
  const total = requiredIngredients(recipe).length;
  return missing === 0 ? 18 : (total - missing) / Math.max(1, total) * 8 - missing;
}

/** A small stable hash so an unclear question still gets a varied but repeatable pick. */
function spread(value: string): number {
  let hash = 2166136261;
  for (const char of value) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
}

/**
 * Recommendations plus whether the question said anything the recommender could use.
 * When it did not, the picks favour the pantry and otherwise vary by question.
 */
export function recommend(question: string, recipes: Recipe[], pantry: string[], limit = 4): { recipes: Recipe[]; understood: boolean } {
  if (!Number.isFinite(limit) || limit <= 0) return { recipes: [], understood: true };
  const constraints = constraintsFor(question, recipes);
  const scored = recipes.filter(recipe => matchesConstraints(recipe, constraints, pantry))
    .map((recipe, order) => ({ recipe, order, asked: questionScore(recipe, constraints), owned: pantryScore(recipe, pantry) }));
  const understood = constraints.alcoholFree || constraints.pantryOnly || constraints.exclusions.length > 0
    || constraints.lighter || constraints.stronger || constraints.lessSweet || constraints.lessSour
    || scored.some(item => item.asked !== 0);
  const key = question.normalize('NFKC').trim();
  const sorted = understood
    ? scored.sort((a, b) => (b.asked + b.owned) - (a.asked + a.owned) || a.order - b.order)
    : scored.sort((a, b) => b.owned - a.owned || spread(key + a.recipe.id) - spread(key + b.recipe.id));
  return { recipes: sorted.slice(0, Math.floor(limit)).map(item => item.recipe), understood };
}

export function recommendRecipes(question: string, recipes: Recipe[], pantry: string[], limit = 4): Recipe[] {
  return recommend(question, recipes, pantry, limit).recipes;
}

/**
 * Recipe ids mentioned in a free-text answer, in the order they first appear.
 * Two-character names ("古典", "宝石") are common words, so they only count when
 * the recipe was in the context sent to the model or the name is quoted or bold.
 */
export function linkRecipes(text: string, recipes: Recipe[], preferred: string[] = [], limit = 4): string[] {
  let masked = text.normalize('NFKC');
  const found = new Map<string, number>();
  const hide = (start: number, length: number) => {
    masked = masked.slice(0, start) + '\u0000'.repeat(length) + masked.slice(start + length);
  };
  for (const recipe of [...recipes].sort((a, b) => b.name.length - a.name.length)) {
    const name = recipe.name.trim().normalize('NFKC');
    if (name.length < 2) continue;
    for (let at = masked.indexOf(name); at !== -1; at = masked.indexOf(name, at + name.length)) {
      if (/^(?:酒)?杯/.test(masked.slice(at + name.length))) continue; // "古典杯" is a glass.
      const quoted = /[「『“"《【*]/.test(masked[at - 1] ?? '');
      if (name.length < 3 && !quoted && !preferred.includes(recipe.id)) continue;
      if (!found.has(recipe.id)) found.set(recipe.id, at);
      hide(at, name.length);
    }
  }
  for (const recipe of [...recipes].sort((a, b) => b.englishName.length - a.englishName.length)) {
    const name = recipe.englishName.trim();
    if (name.length < 4 || found.has(recipe.id)) continue;
    const match = new RegExp(`(^|[^a-z])${escapeRegExp(name.normalize('NFKC'))}(?![a-z])`, 'i').exec(masked);
    if (!match) continue;
    const at = match.index + match[1].length;
    found.set(recipe.id, at);
    hide(at, name.length);
  }
  return [...found].sort((a, b) => a[1] - b[1]).slice(0, limit).map(([id]) => id);
}

/** Keep complete recipe records within a character budget, including actual steps. */
export function selectRecipeContext(question: string, recipes: Recipe[], pantry: string[], maxChars = 6000): string {
  const budget = Math.max(0, Math.floor(maxChars));
  if (!Number.isFinite(budget) || budget === 0) return '';
  const selected = recommendRecipes(question, recipes, pantry, 24);
  const context: { pantry: string[]; recipes: unknown[]; note?: string } = {
    pantry: [...new Set(pantry)].slice(0, 50).map(name => name.slice(0, 80)), recipes: [],
  };
  if (JSON.stringify(context).length > budget) context.pantry = [];
  for (const recipe of selected) {
    const entry = {
      id: recipe.id, name: recipe.name, englishName: recipe.englishName, base: recipe.base,
      profile: recipe.profile, strength: recipe.strength,
      ingredients: recipe.ingredients, steps: recipe.steps,
      method: recipe.method, glass: recipe.glass, garnish: recipe.garnish,
      missing: missingFor(recipe, pantry), sourceLabel: recipe.sourceLabel, sourceUrl: recipe.sourceUrl,
    };
    const next = { ...context, recipes: [...context.recipes, entry] };
    if (JSON.stringify(next).length <= budget) context.recipes.push(entry);
  }
  if (context.recipes.length === 0) {
    context.note = selected.length === 0 ? '配方库中没有满足本次条件的配方。请说明缺少的条件，不要忽略用户的排除项。' : '上下文空间不足以提供完整配方。';
  }
  const result = JSON.stringify(context);
  return result.length <= budget ? result : '{}'.slice(0, budget);
}

export function allowedRecipes(question: string, recipes: Recipe[], pantry: string[]) {
  const rules = constraintsFor(question, recipes);
  return recipes.filter(recipe => matchesConstraints(recipe, rules, pantry));
}

// Directional substitutions are optional variations, never exact inventory matches.
const swaps: [string, string, string][] = [
  ['波本威士忌', '黑麦威士忌', '辛香更明显，甜感减弱'],
  ['黑麦威士忌', '波本威士忌', '香草与焦糖感更突出'],
  ['白朗姆酒', '金色朗姆酒', '酒色较深，带少许木香'],
  ['金色朗姆酒', '白朗姆酒', '口感更轻，木香减弱'],
  ['伦敦干金酒', '老汤姆金酒', '甜感更明显，可少放糖浆'],
  ['青柠汁', '柠檬汁', '酸香更柔和，少了青柠的清香'],
  ['柠檬汁', '青柠汁', '青皮香更浓，先少量加入再调整'],
  ['糖浆', '蜂蜜糖浆', '增加蜜香，按甜度少量添加'],
  ['蜂蜜糖浆', '糖浆', '减少花香，甜度按口味调整'],
  ['苏打水', '汤力水', '增加苦味与甜味'],
  ['汤力水', '苏打水', '苦甜感减弱，更清淡'],
];

export function substitutes(missing: string[], pantry: string[], question = '') {
  const rules = question && constraintsFor(question, []);
  return missing.flatMap(name => {
    const swap = swaps.find(([from]) => from === normalizeIngredient(name));
    if (!swap) return [];
    const [, to, taste] = swap;
    const owned = pantry.find(item => satisfies(normalizeIngredient(item), to));
    const replacement = owned || to;
    if (rules && ((rules.alcoholFree && isAlcoholicIngredient(replacement))
      || rules.exclusions.some(term => excludedIngredient(replacement, term))
      || (rules.pantryOnly && !owned))) return [];
    return [{ name, replacement, taste, owned: !!owned }];
  });
}

export function canSubstitute(missing: string[], pantry: string[]) {
  return missing.length > 0 && substitutes(missing, pantry).filter(item => item.owned).length === missing.length;
}
