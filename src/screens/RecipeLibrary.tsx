import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowUp,
  ChevronDown,
  Heart,
  PackageCheck,
  Plus,
  Search,
  Shuffle,
  X,
} from "lucide-react";
import { canSubstitute, missingFor, searchRecipes } from "../domain";
import type { Recipe } from "../types";
import { CocktailVisual } from "../ui/RecipeVisuals";
import { SectionHeading, Empty, PageFooter, strengthLabel } from "../ui/shared";

const dateKey = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const cnDigits = "〇一二三四五六七八九";
/** 271 → 二百七十一, used for printed dates and counts. */
const chineseNumber = (n: number): string => {
  if (n < 10) return cnDigits[n];
  if (n < 20) return `十${n % 10 ? cnDigits[n % 10] : ""}`;
  if (n < 100)
    return `${cnDigits[Math.floor(n / 10)]}十${n % 10 ? cnDigits[n % 10] : ""}`;
  if (n < 1000) {
    const rest = n % 100;
    const tail =
      rest === 0
        ? ""
        : rest < 10
          ? `零${cnDigits[rest]}`
          : rest < 20
            ? `一${chineseNumber(rest)}`
            : chineseNumber(rest);
    return `${cnDigits[Math.floor(n / 100)]}百${tail}`;
  }
  return String(n);
};
const formalNumerals = "壹贰叁肆伍陆柒捌玖拾";
const printedDate = (date = new Date()) =>
  `${chineseNumber(date.getMonth() + 1)}月${chineseNumber(date.getDate())}日 · 星期${"日一二三四五六"[date.getDay()]}`;
type Era = "全部" | "经典" | "现代" | "无酒精" | "特调";
type Scope = "all" | "ready" | "favorites";
type SortKey = "默认" | "能调优先" | "名称" | "由淡到烈";
const eras: Era[] = ["全部", "经典", "现代", "无酒精", "特调"];
/** Main spirits first; everything else follows by recipe count. */
const primaryBases = ["金酒", "威士忌", "朗姆酒", "龙舌兰", "伏特加", "白兰地", "无酒精"];
/** The masthead follows the clock: a day menu until five, then tonight's. */
const menuTitle = () => {
  const hour = new Date().getHours();
  return hour >= 5 && hour < 17 ? "今日酒单" : "今晚酒单";
};
export function RecipeLibrary({
  recipes,
  favorites,
  recent,
  pantry,
  onSelect,
  onCreate,
  onFavorite,
  onOpenPantry,
}: {
  recipes: Recipe[];
  favorites: string[];
  recent: { recipeId: string; date: string }[];
  pantry: string[];
  onSelect: (r: Recipe) => void;
  onCreate: () => void;
  onFavorite: (id: string) => void;
  onOpenPantry: () => void;
}) {
  const [query, setQuery] = useState("");
  const [era, setEra] = useState<Era>("全部");
  const [base, setBase] = useState<string | null>(null);
  const [flavor, setFlavor] = useState<string | null>(null);
  const [scope, setScope] = useState<Scope>("all");
  const [sort, setSort] = useState<SortKey>("默认");
  const [visible, setVisible] = useState(30);
  const [allBases, setAllBases] = useState(false);
  const [shuffle, setShuffle] = useState(0);
  const [showTop, setShowTop] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  const scrollToTop = (behavior: ScrollBehavior = "auto") =>
    sectionRef.current?.closest("main")?.scrollTo({ top: 0, behavior });

  /** Missing ingredients per recipe, only when the pantry has something in it. */
  const missing = useMemo(
    () =>
      pantry.length
        ? new Map(recipes.map((recipe) => [recipe.id, missingFor(recipe, pantry)]))
        : null,
    [recipes, pantry],
  );
  const missingCount = (id: string) => missing?.get(id)?.length;
  const readyCount = missing
    ? [...missing.values()].filter((list) => !list.length).length
    : 0;
  const nearCount = missing
    ? [...missing.values()].filter((list) => list.length === 1).length
    : 0;
  const activeScope = scope === "ready" && !missing ? "all" : scope;
  const activeSort = sort === "能调优先" && !missing ? "默认" : sort;
  const browsing = !query.trim() && !base && !flavor && activeScope === "all";

  const bases = useMemo(() => {
    const counts = new Map<string, number>();
    for (const recipe of recipes)
      counts.set(recipe.base, (counts.get(recipe.base) ?? 0) + 1);
    const rank = (name: string) => {
      const index = primaryBases.indexOf(name);
      return index < 0 ? primaryBases.length : index;
    };
    return [...counts]
      .filter(([name]) => name)
      .sort(
        ([a, countA], [b, countB]) =>
          rank(a) - rank(b) || countB - countA || a.localeCompare(b, "zh-CN"),
      )
      .map(([name, count]) => ({ name, count }));
  }, [recipes]);
  const flavors = useMemo(() => {
    const counts = new Map<string, number>();
    for (const recipe of recipes)
      for (const tag of recipe.profile) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    return [...counts]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([name]) => name);
  }, [recipes]);

  const filtered = useMemo(() => {
    const list = searchRecipes(recipes, query).filter(
      (recipe) =>
        (era === "全部" ||
          (era === "无酒精" ? recipe.strength === 0 : recipe.era === era)) &&
        (!base || recipe.base === base) &&
        (!flavor || recipe.profile.includes(flavor)) &&
        (activeScope === "all" ||
          (activeScope === "favorites"
            ? favorites.includes(recipe.id)
            : missing?.get(recipe.id)?.length === 0)),
    );
    if (activeSort === "名称")
      return [...list].sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
    if (activeSort === "由淡到烈")
      return [...list].sort((a, b) => a.strength - b.strength);
    if (activeSort === "能调优先" && missing)
      return [...list].sort(
        (a, b) => missing.get(a.id)!.length - missing.get(b.id)!.length,
      );
    return list;
  }, [recipes, query, era, base, flavor, activeScope, activeSort, favorites, missing]);

  const byId = useMemo(
    () => new Map(recipes.map((recipe) => [recipe.id, recipe])),
    [recipes],
  );
  /** Catalogue numbers follow the default order, like entries in a printed menu. */
  const numbers = useMemo(
    () => new Map(recipes.map((recipe, index) => [recipe.id, index + 1])),
    [recipes],
  );
  const pantryShelf = missing
    ? recipes
        .filter((recipe) => missing.get(recipe.id)!.length <= 1)
        .sort((a, b) => missing.get(a.id)!.length - missing.get(b.id)!.length)
        .slice(0, 12)
    : [];
  const recentShelf = useMemo(() => {
    const seen = new Set<string>();
    return recent
      .filter((item) => {
        if (!byId.has(item.recipeId) || seen.has(item.recipeId)) return false;
        seen.add(item.recipeId);
        return true;
      })
      .slice(0, 12);
  }, [recent, byId]);
  const favoriteShelf = [...favorites]
    .reverse()
    .map((id) => byId.get(id))
    .filter((recipe): recipe is Recipe => Boolean(recipe))
    .slice(0, 12);

  const dayHash =
    Array.from(dateKey()).reduce(
      (sum, letter) => sum * 31 + letter.charCodeAt(0),
      0,
    ) >>> 0;
  const stableRecipes = useMemo(
    () => [...recipes].sort((a, b) => a.id.localeCompare(b.id)),
    [recipes],
  );
  const featured =
    stableRecipes[(dayHash + shuffle * 7919) % Math.max(stableRecipes.length, 1)];

  const clearAll = () => {
    setQuery("");
    setBase(null);
    setFlavor(null);
    setScope("all");
    setEra("全部");
  };
  useEffect(() => setVisible(30), [query, era, base, flavor, scope, sort]);
  useEffect(() => {
    scrollToTop();
  }, [browsing]);
  useEffect(() => {
    const main = sectionRef.current?.closest("main");
    if (!main) return;
    const onScroll = () => setShowTop(main.scrollTop > 900);
    main.addEventListener("scroll", onScroll, { passive: true });
    return () => main.removeEventListener("scroll", onScroll);
  }, []);

  const resultTitle =
    activeScope === "ready"
      ? "现在就能调"
      : activeScope === "favorites"
        ? "我的收藏"
        : base || flavor
          ? [base, flavor].filter(Boolean).join(" · ")
          : "搜索结果";
  const shownBases = allBases ? bases : bases.slice(0, 8);

  return (
    <section className="screen library-screen" ref={sectionRef}>
      <div className="print-marks" aria-hidden="true">
        <svg className="reg-mark">
          <use href="#reg" />
        </svg>
        <span>no. {recipes.length} · private list</span>
        <svg className="reg-mark">
          <use href="#reg" />
        </svg>
      </div>
      <header className="masthead">
        <span className="masthead-kicker">the mixology notebook</span>
        <h1 className="misprint" data-text={menuTitle()}>
          {menuTitle()}
        </h1>
        <span className="masthead-date">
          {printedDate()} · 共{chineseNumber(recipes.length)}款
        </span>
      </header>
      <div className="double-rule" aria-hidden="true" />
      <div className="search-line">
        <b aria-hidden="true">寻</b>
        <span className="search-field">
          <input
            aria-label="搜索配方"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="酒名、原料，或一种风味"
          />
          {query ? (
            <button aria-label="清空搜索" onClick={() => setQuery("")}>
              <X size={16} />
            </button>
          ) : (
            <i aria-hidden="true">search</i>
          )}
        </span>
        <button
          className="print-button new-recipe"
          aria-label="新建配方"
          onClick={onCreate}
        >
          <Plus size={15} />
          <span>新建</span>
        </button>
      </div>

      {browsing ? (
        <div className="home-grid">
          {featured && (
            <div className="ticket">
              <button
                className="daily-open"
                aria-label={`${shuffle ? "再来一杯" : "今日一杯"}：${featured.name}`}
                onClick={() => onSelect(featured)}
              >
                <span className="ticket-stub">
                  {shuffle ? "再来一杯" : "今日特选"}
                  <em>no.{numbers.get(featured.id)}</em>
                </span>
                <span className="ticket-body">
                  <span className="ticket-label">
                    {shuffle ? "another pour" : "today's pour"}
                  </span>
                  <strong>{featured.name}</strong>
                  <span className="english-name">{featured.englishName}</span>
                  <span className="ticket-recipe">
                    {featured.ingredients
                      .slice(0, 3)
                      .map((item) => item.name)
                      .join(" · ")}
                    {featured.ingredients.length > 3 ? " 等" : ""}
                    <br />
                    {featured.method} · {featured.glass.split("或")[0]}
                  </span>
                </span>
                <span className="ticket-art">
                  <CocktailVisual recipe={featured} />
                </span>
              </button>
              <Postmark />
              <button
                className="daily-shuffle"
                aria-label="换一杯"
                onClick={() => setShuffle((value) => value + 1)}
              >
                <Shuffle size={13} />
                换一杯
              </button>
            </div>
          )}

          <section className="home-section" aria-label="用你的酒柜">
            <div className="orn">
              <h2>柜中可调</h2>
            </div>
            {!pantry.length ? (
              <>
                <p className="orn-sub">from your cabinet</p>
                <button className="pantry-cta" onClick={onOpenPantry}>
                  <b>酒柜还是空的</b>
                  <small>把家里的酒和辅料记下来，马上知道现在能调哪几杯。</small>
                  <span className="pantry-cta-go">去酒柜 →</span>
                </button>
              </>
            ) : (
              <>
                <p className="orn-sub">
                  {pantry.length} 种原料 · 现在能调 {readyCount} 杯
                  {nearCount > 0 && `，补一样再多 ${nearCount} 杯`}
                </p>
                {pantryShelf.length ? (
                  pantryShelf.slice(0, 6).map((recipe, index) => {
                    const lacking = missing!.get(recipe.id)!;
                    return (
                      <MenuEntry
                        key={recipe.id}
                        recipe={recipe}
                        no={formalNumerals[index]}
                        stamp={lacking.length ? undefined : "可调"}
                        note={lacking.length ? `缺${lacking[0]}` : undefined}
                        tilt={index}
                        onClick={() => onSelect(recipe)}
                      />
                    );
                  })
                ) : (
                  <button className="pantry-cta" onClick={onOpenPantry}>
                    <b>还差几样原料</b>
                    <small>去酒柜看看，补哪一样能解锁最多配方。</small>
                    <span className="pantry-cta-go">去酒柜 →</span>
                  </button>
                )}
                <div className="section-links">
                  {readyCount > 0 && (
                    <button className="text-button" onClick={() => setScope("ready")}>
                      全部 {readyCount} 杯 →
                    </button>
                  )}
                  <button className="text-button" onClick={onOpenPantry}>
                    去酒柜 →
                  </button>
                </div>
              </>
            )}
          </section>

          {recentShelf.length > 0 && (
            <section className="home-section" aria-label="最近调过">
              <div className="orn">
                <h2>最近调过</h2>
              </div>
              <p className="orn-sub">lately poured</p>
              {recentShelf.slice(0, 5).map((item, index) => {
                const recipe = byId.get(item.recipeId)!;
                const date = new Date(item.date);
                return (
                  <MenuEntry
                    key={recipe.id}
                    recipe={recipe}
                    no={formalNumerals[index]}
                    right={
                      <span className="entry-date">
                        {date.getMonth() + 1}·{String(date.getDate()).padStart(2, "0")}
                      </span>
                    }
                    onClick={() => onSelect(recipe)}
                  />
                );
              })}
            </section>
          )}

          {favoriteShelf.length > 0 && (
            <section className="home-section" aria-label="我的收藏">
              <div className="orn">
                <h2>我的收藏</h2>
              </div>
              <p className="orn-sub">kept · {favorites.length} 杯</p>
              {favoriteShelf.slice(0, 5).map((recipe, index) => (
                <MenuEntry
                  key={recipe.id}
                  recipe={recipe}
                  no={formalNumerals[index]}
                  onClick={() => onSelect(recipe)}
                />
              ))}
              <div className="section-links">
                <button className="text-button" onClick={() => setScope("favorites")}>
                  全部 →
                </button>
              </div>
            </section>
          )}

          <section className="home-section" aria-label="按基酒">
            <div className="orn">
              <h2>基酒索引</h2>
            </div>
            <p className="orn-sub">index of spirits</p>
            <div className="base-index">
              {shownBases.map(({ name, count }) => (
                <button
                  key={name}
                  aria-label={`${name}，${count} 杯`}
                  onClick={() => setBase(name)}
                >
                  <span>{name}</span>
                  <span className="leader" />
                  <em>{count}</em>
                </button>
              ))}
            </div>
            {bases.length > 8 && (
              <button
                className="text-button index-more"
                aria-expanded={allBases}
                onClick={() => setAllBases((value) => !value)}
              >
                {allBases ? "收起 ↑" : `其余 ${bases.length - 8} 类 ↓`}
              </button>
            )}
          </section>

          <section className="home-section" aria-label="按口味">
            <div className="orn">
              <h2>按口味</h2>
            </div>
            <p className="orn-sub">by the palate</p>
            <div className="flavor-line">
              <div>
                {flavors.map((item) => (
                  <button key={item} onClick={() => setFlavor(item)}>
                    {item}
                  </button>
                ))}
              </div>
            </div>
          </section>
        </div>
      ) : (
        <div className="result-bar">
          <button className="result-back" onClick={clearAll}>
            <ArrowLeft size={15} /> 返回
          </button>
          {base && (
            <button className="active-chip" aria-label={`去掉基酒：${base}`} onClick={() => setBase(null)}>
              {base} <X size={12} />
            </button>
          )}
          {flavor && (
            <button className="active-chip" aria-label={`去掉口味：${flavor}`} onClick={() => setFlavor(null)}>
              {flavor} <X size={12} />
            </button>
          )}
          {activeScope !== "all" && (
            <button
              className="active-chip"
              aria-label={`去掉${activeScope === "ready" ? "现在能调" : "我的收藏"}`}
              onClick={() => setScope("all")}
            >
              {activeScope === "ready" ? "现在能调" : "我的收藏"} <X size={12} />
            </button>
          )}
        </div>
      )}

      <section className="home-section catalog" aria-label="配方列表">
        <SectionHeading
          title={browsing ? "全部配方" : resultTitle}
          count={`${filtered.length} 杯`}
        >
          <label className="sort-select">
            <small>sort</small>
            <select
              aria-label="排序方式"
              value={activeSort}
              onChange={(event) => setSort(event.target.value as SortKey)}
            >
              <option>默认</option>
              {missing && <option>能调优先</option>}
              <option>名称</option>
              <option>由淡到烈</option>
            </select>
            <ChevronDown size={13} />
          </label>
        </SectionHeading>
        <div className="filter-row era-row" role="group" aria-label="配方分类">
          {eras.map((item) => (
            <button
              key={item}
              aria-pressed={era === item}
              className={era === item ? "active" : ""}
              onClick={() => setEra(item)}
            >
              {item}
            </button>
          ))}
        </div>
        <div className="catalog-list">
          {filtered.slice(0, visible).map((recipe) => (
            <RecipeListItem
              key={recipe.id}
              recipe={recipe}
              no={numbers.get(recipe.id)}
              missing={missingCount(recipe.id)}
              alternate={canSubstitute(missing?.get(recipe.id) || [], pantry)}
              favorite={favorites.includes(recipe.id)}
              onFavorite={() => onFavorite(recipe.id)}
              onClick={() => onSelect(recipe)}
            />
          ))}
        </div>
        {!filtered.length && (
          <Empty
            icon={activeScope === "ready" ? PackageCheck : Search}
            title={activeScope === "ready" ? "这里还没有能调的" : "还没有找到这杯酒"}
            text={
              activeScope === "favorites"
                ? "打开喜欢的配方，点一下爱心，把它留在这里。"
                : activeScope === "ready"
                  ? "换个条件，或者去酒柜看看还差哪样。"
                  : "试试其他原料或风味，也可以清除筛选。"
            }
            action={
              <div className="empty-actions">
                {activeScope === "ready" && (
                  <button className="button outline" onClick={onOpenPantry}>
                    去酒柜看看
                  </button>
                )}
                <button className="button outline" onClick={clearAll}>
                  清除筛选
                </button>
              </div>
            }
          />
        )}
        {visible < filtered.length && (
          <button
            className="button outline load-more"
            onClick={() => setVisible((value) => value + 30)}
          >
            继续翻页 <ChevronDown size={15} />
            <span>还有 {filtered.length - visible} 杯</span>
          </button>
        )}
      </section>
      {showTop && (
        <button
          className="back-to-top"
          aria-label="回到顶部"
          onClick={() => scrollToTop("smooth")}
        >
          <ArrowUp size={18} />
        </button>
      )}
      <PageFooter />
    </section>
  );
}
/** Round red cancellation stamp with today's date, pressed over the ticket. */
function Postmark() {
  const now = new Date();
  return (
    <svg className="postmark" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <path id="postmark-ring" d="M50 50m-36 0a36 36 0 1 1 72 0a36 36 0 1 1-72 0" />
      </defs>
      <circle cx="50" cy="50" r="46" fill="none" stroke="currentColor" strokeWidth="2.4" />
      <circle cx="50" cy="50" r="27" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <text className="postmark-ring" fill="currentColor">
        <textPath href="#postmark-ring">· mixology notebook · today's pour </textPath>
      </text>
      <text x="50" y="47" textAnchor="middle" className="postmark-zh" fill="currentColor">
        今日
      </text>
      <text x="50" y="61" textAnchor="middle" className="postmark-date" fill="currentColor">
        {now.getMonth() + 1}·{String(now.getDate()).padStart(2, "0")}
      </text>
    </svg>
  );
}
/** One line of the printed menu: number, name, dot leader, and a stamp or pencil note. */
function MenuEntry({
  recipe,
  no,
  right,
  stamp,
  note,
  tilt = 0,
  onClick,
}: {
  recipe: Recipe;
  no: string;
  right?: ReactNode;
  stamp?: string;
  note?: string;
  tilt?: number;
  onClick: () => void;
}) {
  return (
    <button
      className="menu-entry"
      aria-label={`查看${recipe.name}配方`}
      onClick={onClick}
    >
      <span className="entry-no">{no}</span>
      <span className="entry-name">{recipe.name}</span>
      <span className="entry-en">{recipe.englishName}</span>
      <span className="leader" />
      {right || <span className="entry-base">{recipe.base || "原创"}</span>}
      {stamp && <span className={`stamp ${tilt % 2 ? "tilt" : ""}`}>{stamp}</span>}
      {note && <span className="pencil-note">{note}</span>}
    </button>
  );
}
function RecipeListItem({
  recipe,
  no,
  alternate,
  missing,
  favorite,
  onFavorite,
  onClick,
}: {
  recipe: Recipe;
  /** Catalogue number printed beside the entry. */
  no?: number;
  /** Missing ingredients for the current pantry; undefined hides the badge. */
  alternate: boolean;
  missing?: number;
  favorite: boolean;
  onFavorite: () => void;
  onClick: () => void;
}) {
  return (
    <article className="recipe-item">
      <button
        className="recipe-item-open"
        onClick={onClick}
        aria-label={`查看${recipe.name}配方`}
      >
        <span className="item-no">{no}</span>
        <span className="item-visual">
          <CocktailVisual recipe={recipe} />
        </span>
        <span className="item-copy">
          <span className="item-title">
            <strong>{recipe.name}</strong>
            {recipe.isCustom && <em>我的版本</em>}
            <span className="leader" />
            <span className="item-meta">
              <span>{recipe.base || "原创"}</span>
              <span className="strength" title={strengthLabel(recipe.strength)}>
                <i className={recipe.strength > 0 ? "on" : ""} />
                <i className={recipe.strength > 1 ? "on" : ""} />
                <i className={recipe.strength > 2 ? "on" : ""} />
              </span>
            </span>
          </span>
          <span className="item-sub">
            <span className="english-name">
              {recipe.englishName || "my original recipe"}
            </span>
            <span className="item-tags">
              {[...recipe.profile.slice(0, 3), strengthLabel(recipe.strength)].join(" · ")}
            </span>
          </span>
        </span>
        {missing !== undefined && (alternate || missing <= 2) && (
          <span className={`pantry-badge ${missing ? "" : "ready"}`}>
            {alternate ? "可替代" : missing ? `差${missing}样` : "可调"}
          </span>
        )}
      </button>
      <button
        className={`favorite-button ${favorite ? "active" : ""}`}
        aria-label={`${favorite ? "取消收藏" : "收藏"}${recipe.name}`}
        aria-pressed={favorite}
        onClick={onFavorite}
      >
        <Heart size={16} fill={favorite ? "currentColor" : "none"} />
      </button>
    </article>
  );
}
