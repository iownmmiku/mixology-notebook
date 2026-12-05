import { useMemo, useRef, useState } from "react";
import { ChevronDown, FlaskConical, GlassWater, Plus, Search, ShoppingBag, X } from "lucide-react";
import { commonPantry, pantryGroups } from "../data/recipes";
import { normalizeIngredient, pantryMatches, refinementsFor, shoppingSuggestions } from "../domain";
import type { Recipe } from "../types";
import { Notify, PageHeader, SectionHeading, Empty } from "../ui/shared";
import { RecipeRow } from "../ui/RecipeVisuals";

const tidy = (value: string) => value.trim().toLowerCase().replace(/\s+/g, "");
export function Pantry({
  recipes,
  pantry,
  setPantry,
  onSelect,
  notify,
}: {
  recipes: Recipe[];
  pantry: string[];
  setPantry: (value: string[]) => void;
  onSelect: (recipe: Recipe) => void;
  notify: Notify;
}) {
  const [input, setInput] = useState("");
  const [visible, setVisible] = useState(8);
  const [readyVisible, setReadyVisible] = useState(8);
  const [group, setGroup] = useState(pantryGroups[0].label);
  const [skipped, setSkipped] = useState<string[]>([]);
  const latest = useRef(pantry);
  latest.current = pantry;
  const owned = (name: string, list = pantry) =>
    list.find(
      (item) => normalizeIngredient(item) === normalizeIngredient(name),
    );
  const ingredientNames = useMemo(
    () => [
      ...new Set([
        ...commonPantry,
        ...recipes.flatMap((item) =>
          item.ingredients.map((ingredient) => ingredient.name),
        ),
      ]),
    ],
    [recipes],
  );
  const suggestions = input
    ? ingredientNames
        .filter((name) => !owned(name) && tidy(name).includes(tidy(input)))
        .slice(0, 8)
    : [];
  const matches = useMemo(
    () => pantryMatches(recipes, pantry),
    [recipes, pantry],
  );
  const exact = matches.filter((item) => !item.missing.length);
  // With an empty pantry every two-ingredient recipe would look "nearly ready".
  const close = pantry.length
    ? matches.filter(
        (item) => item.missing.length > 0 && item.missing.length <= 2,
      )
    : [];
  const shopping = useMemo(
    () =>
      pantry.length ? shoppingSuggestions(recipes, pantry).slice(0, 4) : [],
    [recipes, pantry],
  );
  const refinements = useMemo(
    () =>
      pantry
        .filter((item) => !skipped.includes(item))
        .map((item) => ({
          item,
          options: refinementsFor(item, recipes, pantry),
        }))
        .filter((entry) => entry.options.length > 0),
    [recipes, pantry, skipped],
  );
  const currentGroup =
    pantryGroups.find((item) => item.label === group) || pantryGroups[0];
  const add = (name: string) => {
    const value = name.trim();
    if (value && !owned(value)) setPantry([...pantry, value]);
    setInput("");
  };
  const remove = (name: string) => {
    const position = pantry.indexOf(name);
    setPantry(pantry.filter((item) => item !== name));
    notify(`已移除「${name}」`, {
      label: "撤销",
      run: () => {
        const current = latest.current;
        if (owned(name, current)) return;
        const at = position < 0 ? current.length : Math.min(position, current.length);
        setPantry([...current.slice(0, at), name, ...current.slice(at)]);
      },
    });
  };
  const toggle = (name: string) => {
    const existing = owned(name);
    if (existing) remove(existing);
    else setPantry([...pantry, name]);
  };
  const refine = (generic: string, specific: string) =>
    setPantry([...pantry.filter((item) => item !== generic), specific]);
  return (
    <section className="screen">
      <PageHeader
        eyebrow="YOUR HOME BAR"
        title="好原料，就在手边"
        description="记下家里的酒与辅料，看看下一杯能做什么。"
        action={
          <span className="header-count">
            <b>{pantry.length}</b> 种原料
          </span>
        }
      />
      <div className="pantry-layout">
        <div className="pantry-inventory panel">
          <SectionHeading title="我的原料" count={`${pantry.length}`} />
          <form
            className="ingredient-add"
            onSubmit={(event) => {
              event.preventDefault();
              add(input);
            }}
          >
            <Search size={18} />
            <input
              aria-label="添加或搜索酒柜原料"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="输入酒名或辅料…"
            />
            <button aria-label="添加原料" disabled={!input.trim()}>
              <Plus size={20} />
            </button>
          </form>
          {input && (
            <div className="suggestions">
              {suggestions.map((name) => (
                <button key={name} onClick={() => add(name)}>
                  {name}
                  <Plus size={15} />
                </button>
              ))}
            </div>
          )}
          <div className="pantry-chips">
            {pantry.map((name) => (
              <button
                key={name}
                onClick={() => remove(name)}
                aria-label={`移除${name}`}
              >
                {name}
                <X size={13} />
              </button>
            ))}
          </div>
          {!pantry.length && (
            <p className="muted-text inventory-empty">
              先选一瓶基酒，再加一些果汁、糖浆和气泡。
            </p>
          )}
          {refinements.map(({ item, options }) => (
            <div className="refine-card" key={item}>
              <p>
                <b>「{item}」</b>具体是哪一种？选一下能多调几杯。
              </p>
              <div>
                {options.map((option) => (
                  <button
                    key={option.name}
                    onClick={() => refine(item, option.name)}
                    aria-label={`把${item}改为${option.name}`}
                  >
                    {option.name}
                    {option.unlocks > 0 && <small>+{option.unlocks}</small>}
                  </button>
                ))}
                <button
                  className="refine-skip"
                  onClick={() => setSkipped([...skipped, item])}
                >
                  先不选
                </button>
              </div>
            </div>
          ))}
          <span className="small-label">
            {input ? "也可以直接添加输入的原料" : "常用原料 · 点一下加入，再点移除"}
          </span>
          {!input && (
            <>
              <div className="group-tabs" aria-label="原料分类">
                {pantryGroups.map((item) => {
                  const count = item.items.filter((name) => owned(name)).length;
                  return (
                    <button
                      key={item.label}
                      className={item.label === currentGroup.label ? "active" : ""}
                      aria-pressed={item.label === currentGroup.label}
                      onClick={() => setGroup(item.label)}
                    >
                      {item.label}
                      {count > 0 && <small>{count}</small>}
                    </button>
                  );
                })}
              </div>
              <div className="quick-pantry">
                {currentGroup.items.map((name) => {
                  const selected = !!owned(name);
                  return (
                    <button
                      key={name}
                      className={selected ? "owned" : ""}
                      aria-pressed={selected}
                      onClick={() => toggle(name)}
                    >
                      {name}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
        <div className="match-summary">
          <span className="small-label">THE POSSIBILITIES</span>
          <div>
            <strong>
              {exact.length}
              <span>杯</span>
            </strong>
            <p>现在就能调</p>
          </div>
          <div>
            <strong>
              {close.length}
              <span>杯</span>
            </strong>
            <p>只差一两样</p>
          </div>
          <small>按必需原料匹配，可选装饰不计入缺料</small>
        </div>
      </div>
      {shopping.length > 0 && (
        <div className="shopping-panel">
          <div>
            <span className="small-label">ONE MORE INGREDIENT</span>
            <h2>
              <ShoppingBag size={20} />
              买一样，多一些可能
            </h2>
            <p>补齐下面的原料，可以完整解锁这些配方。</p>
          </div>
          <div className="shopping-grid">
            {shopping.map(({ ingredient, unlocks }) => (
              <div key={ingredient}>
                <b>{ingredient}</b>
                <span>
                  新解锁 <strong>{unlocks}</strong> 杯
                </span>
                <button
                  onClick={() => add(ingredient)}
                  aria-label={`将${ingredient}加入酒柜`}
                >
                  <Plus size={16} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="match-columns">
        <div>
          <SectionHeading title="现在能调" count={`${exact.length} 杯`} />
          <div className="recipe-list panel">
            {exact.slice(0, readyVisible).map(({ recipe }) => (
              <RecipeRow
                key={recipe.id}
                recipe={recipe}
                onClick={() => onSelect(recipe)}
                aside={<span className="ready">可调</span>}
              />
            ))}
            {!exact.length && (
              <Empty
                icon={GlassWater}
                title="再添一点原料"
                text="记录家里的辅料，或从缺料清单找点灵感。"
              />
            )}
          </div>
          {readyVisible < exact.length && (
            <button
              className="text-button load-more"
              onClick={() => setReadyVisible((value) => value + 8)}
            >
              查看更多 <ChevronDown size={16} />
            </button>
          )}
        </div>
        <div>
          <SectionHeading title="差一点就能调" count={`${close.length} 杯`} />
          <div className="recipe-list panel">
            {close.slice(0, visible).map(({ recipe, missing }) => (
              <RecipeRow
                key={recipe.id}
                recipe={recipe}
                onClick={() => onSelect(recipe)}
                aside={
                  <span className="missing">还缺 {missing.join("、")}</span>
                }
              />
            ))}
            {!close.length && (
              <Empty
                icon={FlaskConical}
                title="从一瓶基酒开始"
                text="加进你的第一种原料，看看新的搭配。"
              />
            )}
          </div>
          {visible < close.length && (
            <button
              className="text-button load-more"
              onClick={() => setVisible((value) => value + 8)}
            >
              查看更多 <ChevronDown size={16} />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
