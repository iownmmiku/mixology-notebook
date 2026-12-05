import {
  cloneElement,
  isValidElement,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowUp,
  ArrowUpFromLine,
  BookOpen,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Clock3,
  Copy,
  Edit3,
  ExternalLink,
  FlaskConical,
  GlassWater,
  Heart,
  KeyRound,
  LoaderCircle,
  Minus,
  PackageCheck,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Settings2,
  ShoppingBag,
  Shuffle,
  Star,
  Timer,
  Trash2,
  X,
} from "lucide-react";
import { builtInRecipes, commonPantry, pantryGroups } from "./data/recipes";
import { CATALOG_REVISION, CATALOG_UPDATED } from "./data/catalogInfo";
import { version as APP_VERSION } from "../package.json";
import { postChatCompletion, testConnection, type TestResult } from "./api";
import { desktopBridge } from "./desktop";
import {
  catalogChanges,
  compareVersions,
  fetchCatalog,
  fetchLatestRelease,
  mergeCatalog,
  type Release,
} from "./updates";
import {
  isAlcoholicIngredient,
  linkRecipes,
  missingFor,
  normalizeIngredient,
  pantryMatches,
  recommend,
  refinementsFor,
  searchRecipes,
  selectRecipeContext,
  shoppingSuggestions,
} from "./domain";
import { storage } from "./storage";
import { exportBackupFile } from "./backupExport";
import { useAndroidBack } from "./useAndroidBack";
import { Markdown } from "./Markdown";
import type { ApiSettings, Catalog, ChatRecord, Ingredient, Recipe } from "./types";

type Tab = "recipes" | "pantry" | "chat" | "profile";
type Note = { rating: number; text: string };
type Notebook = {
  favorites: string[];
  recent: { recipeId: string; date: string }[];
  notes: Record<string, Note>;
};
type ToastAction = { label: string; run: () => void };
type Notify = (message: string, action?: ToastAction) => void;
const tidy = (value: string) => value.trim().toLowerCase().replace(/\s+/g, "");
const strengthLabel = (value: Recipe["strength"]) =>
  ["无酒精", "轻盈", "适中", "浓烈"][value];
const dateKey = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
/** 1 oz ≈ 30 ml, as in the recipe sources; jigger-friendly quarter ounces. */
const formatOunces = (ml: number) => {
  const ounces = ml / 30;
  return String(
    ounces >= 0.25 ? Math.round(ounces * 4) / 4 : Math.round(ounces * 100) / 100,
  );
};
const formatDate = (value: string) =>
  new Date(value).toLocaleDateString("zh-CN", {
    month: "long",
    day: "numeric",
  });
const tabs: {
  id: Tab;
  label: string;
  /** Printed on the bottom tab bar; always contained in `label`. */
  short: string;
  en: string;
  subtitle: string;
}[] = [
  { id: "recipes", label: "酒单", short: "酒单", en: "the menu", subtitle: "发现下一杯" },
  { id: "pantry", label: "我的酒柜", short: "酒柜", en: "cabinet", subtitle: "用手边的原料" },
  { id: "chat", label: "调酒师", short: "调酒师", en: "barkeep", subtitle: "聊聊你的口味" },
  { id: "profile", label: "我的手册", short: "手册", en: "notebook", subtitle: "记录每一次尝试" },
];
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
const romanNumeral = (n: number) => {
  const table: [number, string][] = [
    [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"],
  ];
  let out = "";
  for (const [value, letter] of table)
    while (n >= value) {
      out += letter;
      n -= value;
    }
  return out;
};
const printedDate = (date = new Date()) =>
  `${chineseNumber(date.getMonth() + 1)}月${chineseNumber(date.getDate())}日 · 星期${"日一二三四五六"[date.getDay()]}`;
function App() {
  const [tab, setTab] = useState<Tab>("recipes");
  useAndroidBack(tab, () => setTab("recipes"));
  const [customRecipes, setCustomRecipes] = useState<Recipe[]>(
    storage.getRecipes,
  );
  const [pantry, setPantry] = useState<string[]>(storage.getPantry);
  const [notebook, setNotebook] = useState<Notebook>(storage.getNotebook);
  const [selected, setSelected] = useState<Recipe | null>(null);
  const [editing, setEditing] = useState<Recipe | "new" | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    action?: ToastAction;
  } | null>(null);
  const [revision, setRevision] = useState(0);
  const [issues, setIssues] = useState<string[]>(() => {
    storage.getApi();
    return storage.getIssues();
  });
  const mainRef = useRef<HTMLElement>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(() =>
    storage.getCatalog(CATALOG_REVISION),
  );
  const library = useMemo(
    () => mergeCatalog(builtInRecipes, catalog),
    [catalog],
  );
  const recipes = useMemo(
    () => [
      ...customRecipes,
      ...library.filter(
        (item) => !customRecipes.some((custom) => custom.id === item.id),
      ),
    ],
    [customRecipes, library],
  );
  const applyCatalog = (next: Catalog) => {
    const result = storage.saveCatalog(next);
    if (!result.ok) {
      notify(result.error || "酒单保存失败");
      return false;
    }
    setCatalog(next);
    return true;
  };
  const notify: Notify = (message, action) => setToast({ message, action });
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [tab]);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(
      () => setToast(null),
      toast.action ? 6500 : 4200,
    );
    return () => window.clearTimeout(timer);
  }, [toast]);
  const saveNotebook = (value: Notebook) => {
    const result = storage.saveNotebook(value);
    if (!result.ok) {
      setIssues(storage.getIssues());
      notify(result.error || "保存失败，请先导出备份再重试");
      return false;
    }
    setNotebook(value);
    return true;
  };
  const toggleFavorite = (id: string) =>
    saveNotebook({
      ...notebook,
      favorites: notebook.favorites.includes(id)
        ? notebook.favorites.filter((item) => item !== id)
        : [...notebook.favorites, id],
    });
  const updatePantry = (value: string[]) => {
    const result = storage.savePantry(value);
    if (!result.ok) {
      setIssues(storage.getIssues());
      notify(result.error || "酒柜保存失败");
      return;
    }
    setPantry(value);
  };
  const saveRecipe = (recipe: Recipe) => {
    const next = [
      recipe,
      ...customRecipes.filter((item) => item.id !== recipe.id),
    ];
    const result = storage.saveRecipes(next);
    if (!result.ok) {
      setIssues(storage.getIssues());
      notify(result.error || "配方保存失败");
      return;
    }
    setCustomRecipes(next);
    setSelected(recipe);
    setEditing(null);
    notify("配方已保存");
  };
  const deleteRecipe = (recipe: Recipe) => {
    const builtin = library.find((item) => item.id === recipe.id);
    if (
      !window.confirm(
        builtin
          ? "撤销修改并恢复内置配方？"
          : `删除「${recipe.name}」？确定删除这份个人配方？`,
      )
    )
      return;
    const next = customRecipes.filter((item) => item.id !== recipe.id);
    const result = storage.saveRecipes(next);
    if (!result.ok) {
      setIssues(storage.getIssues());
      notify(result.error || "删除失败");
      return;
    }
    setCustomRecipes(next);
    setSelected(builtin || null);
    notify(builtin ? "已恢复内置配方" : "配方已删除");
  };
  const complete = (recipe: Recipe) => {
    if (
      saveNotebook({
        ...notebook,
        recent: [
          { recipeId: recipe.id, date: new Date().toISOString() },
          ...notebook.recent,
        ].slice(0, 60),
      })
    ) {
      notify("已记入最近调制，记下这杯的味道吧");
      return true;
    }
    return false;
  };
  const afterImport = () => {
    setCustomRecipes(storage.getRecipes());
    setPantry(storage.getPantry());
    setNotebook(storage.getNotebook());
    setIssues(storage.getIssues());
    setRevision((value) => value + 1);
    notify("本地数据已更新");
  };
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a
          className="brand"
          href="#"
          onClick={(event) => {
            event.preventDefault();
            setTab("recipes");
          }}
        >
          <small className="brand-kicker">the mixology notebook</small>
          <strong className="misprint" data-text="调酒手册">调酒手册</strong>
          <small className="brand-sub">私人酒吧 · 自用本</small>
        </a>
        <p className="sidebar-label">contents · 目录</p>
        <nav aria-label="主导航" className="desktop-nav">
          {tabs.map(({ id, label, en, subtitle }, index) => (
            <button
              key={id}
              className={tab === id ? "active" : ""}
              aria-current={tab === id ? "page" : undefined}
              aria-label={label}
              onClick={() => setTab(id)}
            >
              <i className="nav-no">{romanNumeral(index + 1)}.</i>
              <span>
                <b>{label}</b>
                <small>{subtitle}</small>
              </span>
              <em>{en}</em>
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <svg className="reg-mark" aria-hidden="true">
            <use href="#reg" />
          </svg>
          <p>
            慢慢探索，认真记录，
            <br />
            找到属于你的那一杯。
          </p>
          <span className="sidebar-edition">private edition</span>
        </div>
      </aside>
      <main
        className={`main-content ${tab === "chat" ? "chat-main" : ""}`}
        ref={mainRef}
        inert={selected || editing ? true : undefined}
      >
        {issues.length > 0 && (
          <div className="issue-banner" role="alert">
            <div>
              <b>部分本地数据暂时无法读取</b>
              <p>
                {issues.join("；")}。请到我的手册导入有效备份，或撤销最近一次修改。
              </p>
            </div>
            <button aria-label="关闭提示" onClick={() => setIssues([])}>
              <X size={18} />
            </button>
          </div>
        )}
        <div hidden={tab !== "recipes"}>
          <RecipeLibrary
            recipes={recipes}
            favorites={notebook.favorites}
            recent={notebook.recent}
            pantry={pantry}
            onSelect={setSelected}
            onCreate={() => setEditing("new")}
            onFavorite={toggleFavorite}
            onOpenPantry={() => setTab("pantry")}
          />
        </div>
        <div hidden={tab !== "pantry"}>
          <Pantry
            recipes={recipes}
            pantry={pantry}
            setPantry={updatePantry}
            onSelect={setSelected}
            notify={notify}
          />
        </div>
        <div hidden={tab !== "chat"} className="chat-container">
          <Bartender
            key={revision}
            recipes={recipes}
            pantry={pantry}
            onSelect={setSelected}
            notify={notify}
            active={tab === "chat"}
          />
        </div>
        <div hidden={tab !== "profile"}>
          <Profile
            recipes={recipes}
            customRecipes={customRecipes}
            notebook={notebook}
            pantry={pantry}
            onSelect={setSelected}
            onCreate={() => setEditing("new")}
            onImported={afterImport}
            notify={notify}
            library={library}
            catalog={catalog}
            onCatalog={applyCatalog}
          />
        </div>
      </main>
      <nav className="bottom-nav" aria-label="移动端主导航">
        {tabs.map(({ id, label, short, en }) => (
          <button
            key={id}
            className={tab === id ? "active" : ""}
            aria-current={tab === id ? "page" : undefined}
            aria-label={label}
            onClick={() => setTab(id)}
          >
            <span>{short}</span>
            <small>{en}</small>
          </button>
        ))}
      </nav>
      {selected && !editing && (
        <RecipeDetail
          key={selected.id}
          recipe={selected}
          pantry={pantry}
          favorite={notebook.favorites.includes(selected.id)}
          note={notebook.notes[selected.id] || { rating: 0, text: "" }}
          onFavorite={() => toggleFavorite(selected.id)}
          onSaveNote={(note) => {
            if (
              saveNotebook({
                ...notebook,
                notes: { ...notebook.notes, [selected.id]: note },
              })
            ) {
              notify("口味笔记已保存");
              return true;
            }
            return false;
          }}
          onComplete={() => complete(selected)}
          isSaved={customRecipes.some((item) => item.id === selected.id)}
          isLibrary={library.some((item) => item.id === selected.id)}
          onClose={() => setSelected(null)}
          onEdit={() => setEditing(selected)}
          onCopy={() =>
            setEditing({
              ...selected,
              id: `custom-${crypto.randomUUID()}`,
              name: `${selected.name} · 我的版本`,
              sourceLabel: `个人改编 · ${(selected.sourceLabel || "手册收录配方").replace("（已核对）", "")}`,
              isCustom: true,
            })
          }
          onDelete={() => deleteRecipe(selected)}
        />
      )}
      {editing && (
        <RecipeEditor
          initial={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSave={saveRecipe}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          <Check size={17} />
          <span>{toast.message}</span>
          {toast.action && (
            <button
              className="toast-action"
              onClick={() => {
                toast.action?.run();
                setToast(null);
              }}
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
function PageHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h1 className="misprint" data-text={title}>
          {title}
        </h1>
        <p>{description}</p>
      </div>
      {action}
    </header>
  );
}
function SectionHeading({
  title,
  count,
  children,
}: {
  title: string;
  count?: string;
  children?: ReactNode;
}) {
  return (
    <div className="section-heading">
      <h2>
        {title}
        {count && <span>{count}</span>}
      </h2>
      {children}
    </div>
  );
}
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
function RecipeLibrary({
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
/** Colour bars and the slug line printed at the foot of each page. */
function PageFooter() {
  return (
    <footer className="page-footer">
      <span className="proof-strip" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
        <i />
        <i />
      </span>
      <span>以好奇为起点，以一杯为单位。</span>
      <small>k + pms 179</small>
    </footer>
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
      <circle cx="50" cy="50" r="46" fill="none" stroke="#c63d28" strokeWidth="2.4" />
      <circle cx="50" cy="50" r="27" fill="none" stroke="#c63d28" strokeWidth="1.4" />
      <text className="postmark-ring" fill="#c63d28">
        <textPath href="#postmark-ring">· mixology notebook · today's pour </textPath>
      </text>
      <text x="50" y="47" textAnchor="middle" className="postmark-zh" fill="#c63d28">
        今日
      </text>
      <text x="50" y="61" textAnchor="middle" className="postmark-date" fill="#c63d28">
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
type GlassShape = "tall" | "rocks" | "martini" | "flute" | "wine" | "coupe";
/** Picks the drawing from the first glass named ("高球杯或大葡萄酒杯" → tall). */
const glassShape = (glass: string): GlassShape => {
  const primary = glass.split("或")[0];
  if (/高球|柯林|飓风|铜杯|骡子|耐热|朱莉普|爱尔兰咖啡|tiki|迈泰/i.test(primary))
    return "tall";
  if (/古典|老式|平底/.test(primary)) return "rocks";
  if (/马天尼|鸡尾酒杯/.test(primary)) return "martini";
  if (/香槟/.test(primary)) return "flute";
  if (/葡萄酒|白兰地/.test(primary)) return "wine";
  return "coupe";
};
const SPOT = "#c63d28";
const PAPER = "#efe5cf";
/** A citrus peel twist: a red band with a hairline left unprinted. */
const twist = (d: string) => (
  <g className="garnish">
    <path d={d} stroke={SPOT} strokeWidth="5.5" fill="none" strokeLinecap="round" />
    <path d={d} stroke={PAPER} strokeWidth="1.3" fill="none" strokeLinecap="round" />
  </g>
);
/** A citrus wheel: halftone flesh, solid rind, hairline segments. */
const wheel = (cx: number, cy: number, r: number) => (
  <g className="garnish">
    <circle cx={cx} cy={cy} r={r} fill="url(#dots-red)" stroke={SPOT} strokeWidth="2.4" />
    <circle cx={cx} cy={cy} r={r * 0.72} fill="none" stroke={SPOT} strokeWidth="1" />
    <path
      d={`M${cx} ${cy - r * 0.72}v${r * 1.44}M${cx - r * 0.72} ${cy}h${r * 1.44}`}
      stroke={SPOT}
      strokeWidth="1"
    />
  </g>
);
const glassArt: Record<
  GlassShape,
  {
    glass: string;
    rim: [number, number, number, number];
    drink: string;
    surface: [number, number, number, number];
    stem?: [number, number];
    detail?: ReactNode;
    garnish: ReactNode;
  }
> = {
  rocks: {
    glass: "M34 80h92l-7 79q-38 9-78 0Z",
    rim: [80, 80, 46, 6.5],
    drink: "M37 103h86l-5 52q-38 8-76 0Z",
    surface: [80, 103, 43, 5],
    detail: (
      <>
        <rect x="58" y="98" width="32" height="30" rx="3" transform="rotate(-10 75 112)" />
        <path d="M43 148q37 8 74 0" strokeWidth="1.2" />
      </>
    ),
    garnish: twist("M104 78q16-16 28-5"),
  },
  martini: {
    glass: "M20 38h120L80 102Z",
    rim: [80, 38, 60, 7],
    drink: "M31 47h98L80 94Z",
    surface: [80, 47, 49, 5],
    stem: [102, 31],
    garnish: twist("M108 25q12 2 17 17"),
  },
  flute: {
    glass: "M60 20h40q3 72-20 92q-23-20-20-92Z",
    rim: [80, 20, 20, 4],
    drink: "M62.5 42h35q0 54-17.5 64q-17.5-10-17.5-64Z",
    surface: [80, 42, 17.5, 3],
    stem: [112, 26],
    detail: (
      <>
        <circle cx="77" cy="92" r="1.8" strokeWidth="1.2" />
        <circle cx="84" cy="78" r="1.5" strokeWidth="1.2" />
        <circle cx="78" cy="63" r="1.3" strokeWidth="1.2" />
      </>
    ),
    garnish: null,
  },
  wine: {
    glass: "M44 28h72q6 52-36 72q-42-20-36-72Z",
    rim: [80, 28, 36, 5.5],
    drink: "M45.5 56h69q-4 30-34.5 41q-30.5-11-34.5-41Z",
    surface: [80, 56, 34.5, 4.5],
    stem: [100, 29],
    garnish: wheel(112, 34, 13),
  },
  tall: {
    glass: "M43 32h74l-7 128q-30 10-60 0Z",
    rim: [80, 33, 37, 6],
    drink: "M49 60h62l-6 92q-25 8-50 0Z",
    surface: [80, 60, 31, 4],
    detail: (
      <>
        <rect x="58" y="76" width="22" height="23" rx="3" transform="rotate(14 70 86)" />
        <rect x="82" y="108" width="18" height="19" rx="3" transform="rotate(-15 90 118)" />
        <path d="M95 22l-6 106" strokeWidth="2.6" />
      </>
    ),
    garnish: wheel(47, 53, 16),
  },
  coupe: {
    glass: "M22 39h116q-6 48-58 58Q28 87 22 39Z",
    rim: [80, 39, 58, 7],
    drink: "M28 51h104q-11 31-52 39-39-8-52-39Z",
    surface: [80, 50, 52, 6],
    stem: [97, 31],
    garnish: twist("M103 27q12 2 17 17"),
  },
};
/**
 * The glass as a two-colour print: black line art on top, the drink laid down
 * as an offset tint plus a halftone screen in the drink's own colour.
 */
function CocktailVisual({
  recipe,
  large = false,
}: {
  recipe: Recipe;
  large?: boolean;
}) {
  const shape = glassShape(recipe.glass);
  const art = glassArt[shape];
  const [rx, ry, rw, rh] = art.rim;
  const [sx, sy, sw, sh] = art.surface;
  return (
    <svg
      className={`cocktail-visual ${large ? "large" : ""}`}
      viewBox="0 0 160 190"
      aria-hidden="true"
      data-glass={shape}
      style={{ "--drink": recipe.color } as CSSProperties}
    >
      {large && (
        <>
          <circle cx="92" cy="86" r="66" fill="url(#dots-red-fine)" opacity=".75" />
          <path d="M18 176h124M32 182h96" stroke="currentColor" strokeWidth="1" />
        </>
      )}
      <g className="drink" transform="translate(2.6 1.8)">
        <path d={art.drink} fill={recipe.color} opacity=".62" />
        <ellipse cx={sx} cy={sy} rx={sw} ry={sh} fill={recipe.color} opacity=".62" />
        <path d={art.drink} fill={recipe.color} mask="url(#halftone)" />
      </g>
      <g
        className={`glass-line ${large ? "press" : ""}`}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinejoin="round"
      >
        <path d={art.glass} />
        <ellipse cx={rx} cy={ry} rx={rw} ry={rh} strokeWidth="1.8" />
        {art.stem && (
          <>
            <path d={`M80 ${art.stem[0]}V157`} strokeWidth="2.6" />
            <ellipse cx="80" cy="159" rx={art.stem[1]} ry="5" strokeWidth="1.8" />
          </>
        )}
        {art.detail}
      </g>
      {art.garnish}
    </svg>
  );
}
function RecipeListItem({
  recipe,
  no,
  missing,
  favorite,
  onFavorite,
  onClick,
}: {
  recipe: Recipe;
  /** Catalogue number printed beside the entry. */
  no?: number;
  /** Missing ingredients for the current pantry; undefined hides the badge. */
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
        {missing !== undefined && missing <= 2 && (
          <span className={`pantry-badge ${missing ? "" : "ready"}`}>
            {missing ? `差${missing}样` : "可调"}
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
function RecipeRow({
  recipe,
  onClick,
  aside,
}: {
  recipe: Recipe;
  onClick: () => void;
  aside?: ReactNode;
}) {
  return (
    <button className="recipe-row" onClick={onClick}>
      <span className="row-visual">
        <CocktailVisual recipe={recipe} />
      </span>
      <span className="recipe-row-copy">
        <strong>{recipe.name}</strong>
        <small>{recipe.englishName || recipe.base}</small>
        <span>
          {recipe.profile.slice(0, 2).join(" · ")}
          {recipe.profile.length ? " · " : ""}
          {strengthLabel(recipe.strength)}
        </span>
      </span>
      {aside || <ChevronRight size={18} />}
    </button>
  );
}
function Pantry({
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
type DisplayMessage = ChatRecord;
function Bartender({
  recipes,
  pantry,
  onSelect,
  notify,
  active,
}: {
  recipes: Recipe[];
  pantry: string[];
  onSelect: (recipe: Recipe) => void;
  notify: Notify;
  active: boolean;
}) {
  const [messages, setMessages] = useState<DisplayMessage[]>(storage.getChat);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [settings, setSettings] = useState<ApiSettings>(storage.getApi);
  const [tested, setTested] = useState(() => !!settings.lastTest?.ok);
  const [showSettings, setShowSettings] = useState(false);
  const [failure, setFailure] = useState("");
  const controller = useRef<AbortController | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const lastRequest = useRef<DisplayMessage[]>([]);
  useEffect(() => {
    if (active)
      bodyRef.current?.scrollTo({
        top: bodyRef.current.scrollHeight,
        behavior: "smooth",
      });
  }, [messages, loading, active]);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => storage.saveChat(messages), [messages]);
  useEffect(() => {
    if (!loading) return;
    const started = Date.now();
    setElapsed(0);
    const timer = window.setInterval(
      () => setElapsed(Math.floor((Date.now() - started) / 1000)),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [loading]);
  const rememberWorking = () => {
    if (tested) return;
    setTested(true);
    const next: ApiSettings = {
      ...settings,
      lastTest: {
        ok: true,
        detail: "对话请求成功",
        testedAt: new Date().toISOString(),
      },
    };
    if (storage.saveApi(next).ok) setSettings(next);
  };
  const request = async (next: DisplayMessage[]) => {
    const requestController = new AbortController();
    controller.current = requestController;
    setLoading(true);
    setFailure("");
    lastRequest.current = next;
    try {
      const context = selectRecipeContext(
        next[next.length - 1]?.content || "",
        recipes,
        pantry,
      );
      let contextIds: string[] = [];
      try {
        contextIds = (
          (JSON.parse(context) as { recipes?: { id: string }[] }).recipes || []
        ).map((item) => item.id);
      } catch {
        /* The context is only used to rank linked recipes. */
      }
      const answer = await postChatCompletion(
        settings,
        next.slice(-12).map(({ role, content }) => ({ role, content })),
        pantry,
        context,
        requestController.signal,
      );
      if (!requestController.signal.aborted) {
        const recipeIds = linkRecipes(answer, recipes, contextIds);
        setMessages([
          ...next,
          {
            role: "assistant",
            content: answer,
            ...(recipeIds.length ? { recipeIds } : {}),
          },
        ]);
        rememberWorking();
      }
    } catch (error) {
      if (!requestController.signal.aborted)
        setFailure(
          error instanceof Error ? error.message : "连接失败，请检查设置后重试",
        );
    } finally {
      if (controller.current === requestController) {
        setLoading(false);
        controller.current = null;
      }
    }
  };
  const send = async (preset?: string) => {
    const question = (preset ?? input).trim();
    if (!question || loading) return;
    const next = [...messages, { role: "user" as const, content: question }];
    setMessages(next);
    setInput("");
    setFailure("");
    if (settings.apiKey.trim()) {
      await request(next);
      return;
    }
    const { recipes: recommendations, understood } = recommend(
      question,
      recipes,
      pantry,
      4,
    );
    const content = !recommendations.length
      ? "配方库里暂时没有同时满足这些条件的配方。试试放宽风味要求，或换一种基酒。"
      : understood
        ? `根据你的要求，挑了 ${recommendations.length} 杯配方。点开看看比例和步骤${pantry.length ? "，缺少的原料也会一起列出" : ""}。`
        : `先随手挑了 ${recommendations.length} 杯${pantry.length ? "你手边比较好做的" : "不同风格的"}。想更准一点，可以说说风味（酸甜、清爽、苦、奶香）、基酒、原料，或者场合（夏天、餐后、聚会）。`;
    setMessages([
      ...next,
      {
        role: "assistant",
        content,
        recipeIds: recommendations.map((item) => item.id),
      },
    ]);
  };
  const cancel = () => {
    controller.current?.abort();
    setLoading(false);
    setFailure("已停止生成。你可以重试这条消息。");
  };
  const clear = () => {
    if (messages.length && window.confirm("清空这段对话？")) {
      controller.current?.abort();
      setMessages([]);
      setFailure("");
      setLoading(false);
    }
  };
  return (
    <section className="screen chat-screen">
      <PageHeader
        eyebrow="A LITTLE GUIDANCE"
        title="今晚，想喝什么"
        description="从你的酒柜出发，聊聊风味、比例与灵感。"
        action={
          <div className="header-actions">
            <button
              className="icon-button"
              onClick={clear}
              aria-label="清空对话"
              disabled={!messages.length}
            >
              <Trash2 size={18} />
            </button>
            <button
              className="button outline"
              aria-label="对话设置"
              disabled={loading}
              onClick={() => setShowSettings(true)}
            >
              <Settings2 size={17} />
              <span>对话设置</span>
            </button>
          </div>
        }
      />
      <div className={`connection-state ${tested ? "online" : ""}`}>
        <span />
        {settings.apiKey
          ? tested
            ? "连接测试成功"
            : "API 已配置 · 尚未验证"
          : "离线推荐"}
        <span className="connection-detail">
          {settings.apiKey ? settings.model : "使用本地配方库，无需密钥"}
        </span>
      </div>
      <div className="chat-body" ref={bodyRef}>
        {!messages.length && (
          <div className="chat-welcome">
            <span className="bot-mark" aria-hidden="true">
              调<small>barkeep</small>
            </span>
            <span className="small-label">YOUR PERSONAL BARTENDER</span>
            <h2>从一点好奇开始。</h2>
            <p>告诉我手边有什么，或今天想要什么味道。</p>
            <div className="prompt-grid">
              {[
                "用我的酒柜能调什么？",
                "推荐一杯无酒精酸甜饮品",
                "来一杯清爽的金酒鸡尾酒",
                "不要金酒，推荐浓烈的经典",
              ].map((text, index) => (
                <button key={text} onClick={() => send(text)}>
                  <i>{romanNumeral(index + 1)}.</i>
                  {text}
                  <span aria-hidden="true">→</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((message, index) => (
          <div key={index} className={`message ${message.role}`}>
            {message.role === "assistant" && (
              <span className="avatar" aria-hidden="true">
                调
              </span>
            )}
            <div className="message-content">
              {message.role === "assistant" ? (
                <div className="message-text markdown">
                  <Markdown text={message.content} />
                </div>
              ) : (
                <div className="message-text">{message.content}</div>
              )}
              {message.recipeIds && (
                <div className="chat-recipes">
                  {message.recipeIds.map((id) => {
                    const recipe = recipes.find((item) => item.id === id);
                    if (!recipe) return null;
                    const missing = missingFor(recipe, pantry);
                    return (
                      <RecipeRow
                        key={id}
                        recipe={recipe}
                        onClick={() => onSelect(recipe)}
                        aside={
                          pantry.length ? (
                            <span
                              className={missing.length ? "missing" : "ready"}
                            >
                              {missing.length
                                ? `缺 ${missing.join("、")}`
                                : "可调"}
                            </span>
                          ) : (
                            <ChevronRight size={16} />
                          )
                        }
                      />
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ))}
        {loading && (
          <div className="message assistant">
            <span className="avatar" aria-hidden="true">
              调
            </span>
            <div className="message-text thinking">
              <LoaderCircle className="spin" size={17} />
              正在寻找这杯的灵感…
              {elapsed >= 5 && (
                <span className="thinking-time">已等待 {elapsed} 秒</span>
              )}
            </div>
          </div>
        )}
        {failure && (
          <div className="chat-error" role="alert">
            <p>{failure}</p>
            <button
              className="text-button"
              onClick={() => request(lastRequest.current)}
              disabled={loading || !lastRequest.current.length}
            >
              <RotateCcw size={15} />
              重试
            </button>
          </div>
        )}
      </div>
      <form
        className="chat-input"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <textarea
          rows={1}
          aria-label="给调酒师的消息"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="问配方、风味，或说说你的原料…"
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              send();
            }
          }}
        />
        {loading ? (
          <button type="button" onClick={cancel} aria-label="停止生成">
            <X size={19} />
          </button>
        ) : (
          <button disabled={!input.trim()} aria-label="发送消息">
            <Send size={19} />
          </button>
        )}
      </form>
      <p className="chat-caption">
        {settings.apiKey
          ? "一次一杯，按需探索。"
          : "离线模式会按条件推荐本地配方；设置 API 后可进行自由对话。"}
      </p>
      {showSettings && (
        <ApiSettingsSheet
          initial={settings}
          onClose={() => setShowSettings(false)}
          onSave={(value, wasTested) => {
            const unchanged =
              value.endpoint === settings.endpoint &&
              value.apiKey === settings.apiKey &&
              value.model === settings.model;
            const lastTest = wasTested
              ? {
                  ok: true,
                  detail: "连接测试成功",
                  testedAt: new Date().toISOString(),
                }
              : unchanged
                ? settings.lastTest
                : undefined;
            const next: ApiSettings = {
              endpoint: value.endpoint,
              apiKey: value.apiKey,
              model: value.model,
              ...(lastTest ? { lastTest } : {}),
            };
            const result = storage.saveApi(next);
            if (!result.ok) {
              notify(result.error || "设置保存失败");
              return;
            }
            setSettings(next);
            setTested(!!lastTest?.ok);
            setShowSettings(false);
            notify("对话设置已保存");
          }}
        />
      )}
    </section>
  );
}
function Profile({
  recipes,
  customRecipes,
  notebook,
  pantry,
  onSelect,
  onCreate,
  onImported,
  notify,
  library,
  catalog,
  onCatalog,
}: {
  recipes: Recipe[];
  customRecipes: Recipe[];
  notebook: Notebook;
  pantry: string[];
  onSelect: (recipe: Recipe) => void;
  onCreate: () => void;
  onImported: () => void;
  notify: (message: string) => void;
  library: Recipe[];
  catalog: Catalog | null;
  onCatalog: (catalog: Catalog) => boolean;
}) {
  const [view, setView] = useState<"收藏" | "我的配方" | "最近调制">("收藏");
  const [exporting, setExporting] = useState(false);
  const exportInProgress = useRef(false);
  const [visible, setVisible] = useState(10);
  const fileRef = useRef<HTMLInputElement>(null);
  const favorites = recipes.filter((recipe) =>
    notebook.favorites.includes(recipe.id),
  );
  const exportBackup = async () => {
    if (exportInProgress.current) return;
    exportInProgress.current = true;
    setExporting(true);
    try {
      notify(await exportBackupFile(storage.exportBackup()));
    } catch (error) {
      notify(error instanceof Error ? error.message : "导出失败，请重试");
    } finally {
      exportInProgress.current = false;
      setExporting(false);
    }
  };
  const importBackup = async (file: File) => {
    if (file.size > 5 * 1024 * 1024) {
      notify("文件超过 5 MB，请选择手册导出的备份");
      return;
    }
    if (
      !window.confirm(
        "导入会替换当前个人配方、酒柜与笔记。确认已导出当前备份后继续？",
      )
    )
      return;
    try {
      const result = storage.importBackup(await file.text());
      if (result.ok) onImported();
      else notify(result.error || "备份格式无效，当前数据未改变");
    } catch {
      notify("无法读取文件，当前数据未改变");
    }
  };
  const recover = () => {
    if (
      !window.confirm(
        "撤销最近一次修改，回到那次保存前的数据？当前数据会被替换，请先导出备份。",
      )
    )
      return;
    const result = storage.recoverBackup();
    if (result.ok) onImported();
    else notify(result.error || "快照恢复失败");
  };
  const importUndo = storage.getImportUndo();
  const undoImport = () => {
    if (
      !window.confirm(
        `撤销上次导入，回到 ${importUndo ? new Date(importUndo).toLocaleString("zh-CN", { month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" }) : ""} 导入前的数据？导入之后做的修改会被替换。`,
      )
    )
      return;
    const result = storage.undoImport();
    if (result.ok) onImported();
    else notify(result.error || "撤销导入失败");
  };
  useEffect(() => setVisible(10), [view]);
  const displayed = view === "收藏" ? favorites : customRecipes;
  return (
    <section className="screen">
      <PageHeader
        eyebrow="YOUR PERSONAL NOTEBOOK"
        title="每杯，都有你的故事"
        description="留下喜欢的配方，记录调整，慢慢找到自己的口味。"
        action={
          <button className="button outline" onClick={onCreate}>
            <Plus size={18} />
            新建配方
          </button>
        }
      />
      <div className="profile-summary">
        {/* a square seal, read right column first: 调酒 / 手册 */}
        <div className="profile-monogram" aria-hidden="true">
          <span>手</span>
          <span>调</span>
          <span>册</span>
          <span>酒</span>
        </div>
        <div className="profile-intro">
          <span className="small-label">A NOTEBOOK OF YOUR OWN</span>
          <h2>我的调酒旅程</h2>
          <p>好的配方是起点，你的偏好才是答案。</p>
        </div>
        <div className="profile-stats">
          <div>
            <strong>{favorites.length}</strong>
            <span>收藏配方</span>
          </div>
          <div>
            <strong>{customRecipes.length}</strong>
            <span>个人配方</span>
          </div>
          <div>
            <strong>{notebook.recent.length}</strong>
            <span>调制记录</span>
          </div>
        </div>
      </div>
      <div className="filter-row">
        {(["收藏", "我的配方", "最近调制"] as const).map((item) => (
          <button
            key={item}
            className={view === item ? "active" : ""}
            aria-pressed={view === item}
            onClick={() => setView(item)}
          >
            {item}
          </button>
        ))}
      </div>
      <SectionHeading
        title={view}
        count={`${view === "最近调制" ? notebook.recent.length : displayed.length}`}
      />
      <div className="recipe-list panel">
        {view === "最近调制"
          ? notebook.recent.slice(0, visible).map((entry, index) => {
              const recipe = recipes.find((item) => item.id === entry.recipeId);
              return recipe ? (
                <RecipeRow
                  key={`${entry.date}-${index}`}
                  recipe={recipe}
                  onClick={() => onSelect(recipe)}
                  aside={
                    <span className="recent-date">
                      {formatDate(entry.date)}
                    </span>
                  }
                />
              ) : (
                <div className="deleted-recipe" key={`${entry.date}-${index}`}>
                  <span>配方已删除</span>
                  <small>{formatDate(entry.date)}</small>
                </div>
              );
            })
          : displayed.slice(0, visible).map((recipe) => (
              <RecipeRow
                key={recipe.id}
                recipe={recipe}
                onClick={() => onSelect(recipe)}
                aside={
                  notebook.notes[recipe.id]?.rating ? (
                    <span className="rating-badge">
                      <Star size={14} fill="currentColor" />
                      {notebook.notes[recipe.id].rating}
                    </span>
                  ) : undefined
                }
              />
            ))}
        {(view === "最近调制"
          ? !notebook.recent.length
          : !displayed.length) && (
          <Empty
            icon={
              view === "收藏" ? Heart : view === "最近调制" ? Clock3 : BookOpen
            }
            title={
              view === "收藏"
                ? "让喜欢的配方留在这里"
                : view === "最近调制"
                  ? "第一杯，就从今天开始"
                  : "写下你的第一份配方"
            }
            text={
              view === "收藏"
                ? "在配方卡片或详情里点击爱心，随时找回心头好。"
                : view === "最近调制"
                  ? "打开配方进入制作模式，完成后会自动记录。"
                  : "复制经典后微调，或者创建一杯自己的作品。"
            }
          />
        )}
      </div>
      {visible <
        (view === "最近调制" ? notebook.recent.length : displayed.length) && (
        <button
          className="text-button load-more"
          onClick={() => setVisible((value) => value + 10)}
        >
          查看更多 <ChevronDown size={16} />
        </button>
      )}
      <div className="backup-panel">
        <div>
          <span className="small-label">KEEP YOUR STORIES SAFE</span>
          <h2>给手册留一份备份</h2>
          <p>
            个人配方、{pantry.length} 种原料、收藏与笔记保存在这台设备。
            <br />
            换设备前，先导出一份；备份不包含 API 密钥。
          </p>
        </div>
        <div className="backup-actions">
          <button
            className="button outline"
            disabled={exporting}
            aria-busy={exporting}
            onClick={() => void exportBackup()}
          >
            {exporting ? (
              <LoaderCircle className="spin" size={17} />
            ) : (
              <ArrowDownToLine size={17} />
            )}
            导出备份
          </button>
          <button
            className="button outline"
            onClick={() => fileRef.current?.click()}
          >
            <ArrowUpFromLine size={17} />
            导入备份
          </button>
          {importUndo && (
            <button className="text-button" onClick={undoImport}>
              <RotateCcw size={16} />
              撤销上次导入
            </button>
          )}
          {storage.getRecoveryAvailable() && (
            <button className="text-button" onClick={recover}>
              <RotateCcw size={16} />
              撤销最近一次修改
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            aria-label="选择备份文件"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void importBackup(file);
              event.target.value = "";
            }}
          />
        </div>
      </div>
      <UpdatePanel library={library} catalog={catalog} onCatalog={onCatalog} />
      <PageFooter />
    </section>
  );
}
type UpdateLine = { tone: "ok" | "news" | "error"; text: string };
const reasonText = (reason: unknown) =>
  reason instanceof Error ? reason.message : String(reason);
/** Checks the online recipe list and the latest release. A newer list is applied
 *  at once (personal recipes are untouched); a new app links to its installer. */
function UpdatePanel({
  library,
  catalog,
  onCatalog,
}: {
  library: Recipe[];
  catalog: Catalog | null;
  onCatalog: (catalog: Catalog) => boolean;
}) {
  const [checking, setChecking] = useState(false);
  const [recipeLine, setRecipeLine] = useState<UpdateLine | null>(null);
  const [appLine, setAppLine] = useState<UpdateLine | null>(null);
  const [release, setRelease] = useState<Release | null>(null);
  const revision = catalog?.revision ?? CATALOG_REVISION;
  const updatedAt = catalog?.updatedAt ?? CATALOG_UPDATED;
  const check = async () => {
    if (checking) return;
    setChecking(true);
    const [remote, latest] = await Promise.allSettled([
      fetchCatalog(),
      fetchLatestRelease(desktopBridge() ? "exe" : "apk"),
    ]);
    if (remote.status === "rejected") {
      setRecipeLine({ tone: "error", text: reasonText(remote.reason) });
    } else if (remote.value.revision <= revision) {
      setRecipeLine({
        tone: "ok",
        text: `已是最新：第 ${revision} 版，共 ${library.length} 款`,
      });
    } else {
      const { added, revised } = catalogChanges(
        library,
        mergeCatalog(builtInRecipes, remote.value),
      );
      const counts = [
        added ? `新增 ${added} 款` : "",
        revised ? `修订 ${revised} 款` : "",
      ].filter(Boolean);
      setRecipeLine(
        onCatalog(remote.value)
          ? {
              tone: "news",
              text: `已更新到第 ${remote.value.revision} 版：${counts.join("，") || "内容有调整"}`,
            }
          : { tone: "error", text: "新酒单保存失败，请检查设备存储空间" },
      );
    }
    if (latest.status === "rejected") {
      setRelease(null);
      setAppLine({ tone: "error", text: reasonText(latest.reason) });
    } else if (compareVersions(latest.value.version, APP_VERSION) > 0) {
      setRelease(latest.value);
      setAppLine({ tone: "news", text: `发现新版本 ${latest.value.version}` });
    } else {
      setRelease(null);
      setAppLine({ tone: "ok", text: `已是最新版本 ${APP_VERSION}` });
    }
    setChecking(false);
  };
  return (
    <div className="backup-panel update-panel">
      <div>
        <span className="small-label">FRESH FROM THE PRESS</span>
        <h2>酒单与软件更新</h2>
        <p>
          软件 {APP_VERSION} · 酒单第 {revision} 版（{updatedAt}），共{" "}
          {library.length} 款。
          <br />
          新配方从线上酒单直接获取，不用重装；新版软件需下载安装包覆盖安装。
        </p>
        <ul className="update-results" aria-live="polite">
          {recipeLine && (
            <li className={recipeLine.tone}>
              <b>酒单</b>
              <span>{recipeLine.text}</span>
            </li>
          )}
          {appLine && (
            <li className={appLine.tone}>
              <b>软件</b>
              <span>{appLine.text}</span>
              {release && (
                <span className="update-links">
                  {release.installerUrl && (
                    <a
                      href={release.installerUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <ArrowDownToLine size={15} />
                      下载安装包
                    </a>
                  )}
                  <a href={release.url} target="_blank" rel="noreferrer">
                    <ExternalLink size={15} />
                    更新说明
                  </a>
                </span>
              )}
            </li>
          )}
        </ul>
      </div>
      <div className="backup-actions">
        <button
          className="button outline"
          disabled={checking}
          aria-busy={checking}
          onClick={() => void check()}
        >
          {checking ? (
            <LoaderCircle className="spin" size={17} />
          ) : (
            <RefreshCw size={17} />
          )}
          {checking ? "正在检查" : "检查更新"}
        </button>
      </div>
    </div>
  );
}
function Dialog({
  children,
  label,
  onClose,
  className = "",
}: {
  children: ReactNode;
  label: string;
  onClose: () => void;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const panel = ref.current;
    const focusable = () =>
      [
        ...(panel?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), textarea, select, a[href], [tabindex="0"]',
        ) || []),
      ].filter((element) => element.getClientRects().length > 0);
    focusable()[0]?.focus();
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
      }
      if (event.key === "Tab") {
        const elements = focusable();
        const first = elements[0];
        const last = elements[elements.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("keydown", handleKey);
      previous?.focus();
    };
  }, []);
  return (
    <div
      className="overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        className={`sheet ${className}`}
        role="dialog"
        aria-modal="true"
        aria-label={label}
      >
        {children}
      </div>
    </div>
  );
}
function RecipeDetail({
  recipe,
  pantry,
  favorite,
  note,
  onFavorite,
  onSaveNote,
  onComplete,
  isSaved,
  isLibrary,
  onClose,
  onEdit,
  onCopy,
  onDelete,
}: {
  recipe: Recipe;
  pantry: string[];
  favorite: boolean;
  note: Note;
  onFavorite: () => void;
  onSaveNote: (value: Note) => boolean;
  onComplete: () => boolean;
  isSaved: boolean;
  /** Whether the recipe is in the library, so deleting a saved copy restores it. */
  isLibrary: boolean;
  onClose: () => void;
  onEdit: () => void;
  onCopy: () => void;
  onDelete: () => void;
}) {
  const [scale, setScale] = useState(1);
  const [making, setMaking] = useState(false);
  const [completed, setCompleted] = useState<number[]>([]);
  const [seconds, setSeconds] = useState(0);
  const [running, setRunning] = useState(false);
  const [draftNote, setDraftNote] = useState(note);
  const [didFinish, setDidFinish] = useState(false);
  const [volumeUnit, setVolumeUnit] = useState(storage.getVolumeUnit);
  const chooseUnit = (unit: "ml" | "oz") => {
    setVolumeUnit(unit);
    storage.saveVolumeUnit(unit);
  };
  const missing = missingFor(recipe, pantry);
  const noteDirty = JSON.stringify(note) !== JSON.stringify(draftNote);
  const allowLeave = () =>
    !noteDirty || window.confirm("口味笔记还没有保存，确定放弃修改？");
  const close = () => {
    if (allowLeave()) onClose();
  };
  useEffect(() => {
    if (!running) return;
    const started = Date.now() - seconds * 1000;
    const timer = window.setInterval(
      () => setSeconds(Math.floor((Date.now() - started) / 1000)),
      250,
    );
    return () => window.clearInterval(timer);
  }, [running]);
  useEffect(() => {
    if (!making || !("wakeLock" in navigator)) return;
    let release: (() => void) | undefined;
    let ended = false;
    const acquire = async () => {
      try {
        const wake = await (
          navigator as Navigator & {
            wakeLock: {
              request: (
                type: string,
              ) => Promise<{ release: () => Promise<void> }>;
            };
          }
        ).wakeLock.request("screen");
        if (ended) await wake.release();
        else
          release = () => {
            void wake.release();
          };
      } catch {
        /* Optional on this device. */
      }
    };
    void acquire();
    const visibility = () => {
      if (document.visibilityState === "visible") void acquire();
    };
    document.addEventListener("visibilitychange", visibility);
    return () => {
      ended = true;
      release?.();
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [making]);
  const time = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  return (
    <Dialog
      label={`${recipe.name}配方`}
      className="detail-sheet"
      onClose={close}
    >
      <div className="detail-hero">
        <div className="sheet-actions">
          <button className="sheet-back" onClick={close} aria-label="返回配方库">
            <ArrowLeft size={17} />
            <span>返回</span>
          </button>
          <span className="card-slug" aria-hidden="true">
            recipe card
          </span>
          <div>
            <button
              onClick={onFavorite}
              aria-label={favorite ? "取消收藏" : "收藏配方"}
              aria-pressed={favorite}
            >
              <Heart size={19} fill={favorite ? "currentColor" : "none"} />
            </button>
            <button
              onClick={() => {
                if (allowLeave()) onEdit();
              }}
              aria-label="编辑配方"
            >
              <Edit3 size={19} />
            </button>
          </div>
        </div>
        <span className="detail-cat">
          — {recipe.era} · {recipe.base || "原创"} —
        </span>
        <CocktailVisual recipe={recipe} large />
        <div className="detail-title">
          <h1 className="misprint" data-text={recipe.name}>
            {recipe.name}
          </h1>
          <p className="english-name">{recipe.englishName}</p>
        </div>
      </div>
      <div className="detail-content">
        <div className="profile-row dark">
          {recipe.profile.map((item) => (
            <span key={item}>{item}</span>
          ))}
          <span>{strengthLabel(recipe.strength)}</span>
        </div>
        <p className="description">{recipe.description}</p>
        <div className="facts">
          <div>
            <small>
              <i>glass</i>杯型
            </small>
            <strong>{recipe.glass || "按喜好选择"}</strong>
          </div>
          <div>
            <small>
              <i>method</i>技法
            </small>
            <strong>{recipe.method}</strong>
          </div>
          <div>
            <small>
              <i>garnish</i>装饰
            </small>
            <strong>{recipe.garnish || "无需装饰"}</strong>
          </div>
        </div>
        <button
          className={`button primary make-button ${making ? "making" : ""}`}
          onClick={() => {
            setMaking((value) => !value);
            if (making) setRunning(false);
          }}
        >
          {making ? <BookOpen size={18} /> : <Play size={18} />}
          {making ? "返回阅读模式" : "开始调制"}
          <span>
            {making
              ? `${completed.length} / ${recipe.steps.length} 步`
              : "一步一步，慢慢来"}
          </span>
        </button>
        {making && (
          <div className="making-panel">
            <div className="making-title">
              <Timer size={19} />
              <strong>调制计时</strong>
              <span>{time}</span>
              <button
                className="icon-button"
                onClick={() => setRunning((value) => !value)}
                aria-label={running ? "暂停计时" : "开始计时"}
              >
                {running ? <Pause size={17} /> : <Play size={17} />}
              </button>
              <button
                className="icon-button"
                onClick={() => {
                  setRunning(false);
                  setSeconds(0);
                }}
                aria-label="重置计时"
              >
                <RotateCcw size={16} />
              </button>
            </div>
            <div className="progress-track">
              <span
                style={{
                  width: `${recipe.steps.length ? (completed.length / recipe.steps.length) * 100 : 0}%`,
                }}
              />
            </div>
            <p>完成一步就勾选；支持的设备会保持屏幕常亮。</p>
          </div>
        )}
        <SectionHeading title="所需材料">
          <div className="ingredient-tools">
          <div className="unit-toggle" role="group" aria-label="份量单位">
            {(["ml", "oz"] as const).map((unit) => (
              <button
                key={unit}
                aria-pressed={volumeUnit === unit}
                className={volumeUnit === unit ? "active" : ""}
                onClick={() => chooseUnit(unit)}
              >
                {unit}
              </button>
            ))}
          </div>
          <div className="scale-control">
            <button
              onClick={() => setScale((value) => Math.max(0.5, value - 0.5))}
              aria-label="减少份量"
              disabled={scale <= 0.5}
            >
              <Minus size={14} />
            </button>
            <span>{scale} 杯</span>
            <button
              onClick={() => setScale((value) => Math.min(12, value + 0.5))}
              aria-label="增加份量"
              disabled={scale >= 12}
            >
              <Plus size={14} />
            </button>
          </div>
          </div>
        </SectionHeading>
        <div className="ingredient-list">
          {recipe.ingredients.map((item, index) => (
            <div key={index}>
              <span>
                {item.name}
                {item.optional && <small>可选</small>}
                {pantry.length > 0 && !item.optional && (
                  <span
                    className={
                      missing.some(
                        (name) =>
                          normalizeIngredient(name) ===
                          normalizeIngredient(item.name),
                      )
                        ? "ingredient-missing"
                        : "ingredient-owned"
                    }
                  >
                    {missing.some(
                      (name) =>
                        normalizeIngredient(name) ===
                        normalizeIngredient(item.name),
                    ) ? (
                      "未备"
                    ) : (
                      <Check size={12} />
                    )}
                  </span>
                )}
              </span>
              <strong>
                {item.unit === "适量" ? (
                  "适量"
                ) : volumeUnit === "oz" && item.unit === "ml" ? (
                  <>
                    {formatOunces(item.amount * scale)} <small>oz</small>
                  </>
                ) : (
                  <>
                    {Number((item.amount * scale).toFixed(4))}{" "}
                    <small>{item.unit}</small>
                  </>
                )}
              </strong>
            </div>
          ))}
        </div>
        <SectionHeading
          title="调制步骤"
          count={making ? "点击勾选" : `${recipe.steps.length} 步`}
        />
        <ol className={`steps ${making ? "interactive" : ""}`}>
          {recipe.steps.map((step, index) => (
            <li
              key={index}
              className={completed.includes(index) && making ? "done" : ""}
            >
              {making ? (
                <button
                  className="step-toggle"
                  onClick={() =>
                    setCompleted((value) =>
                      value.includes(index)
                        ? value.filter((item) => item !== index)
                        : [...value, index],
                    )
                  }
                  aria-label={`${completed.includes(index) ? "取消完成" : "完成"}步骤 ${index + 1}`}
                  aria-pressed={completed.includes(index)}
                >
                  <span>
                    {completed.includes(index) ? (
                      <Check size={15} />
                    ) : (
                      `${romanNumeral(index + 1)}.`
                    )}
                  </span>
                  <p>{step}</p>
                </button>
              ) : (
                <>
                  <span>{romanNumeral(index + 1)}.</span>
                  <p>{step}</p>
                </>
              )}
            </li>
          ))}
        </ol>
        {making && (
          <button
            className="button primary finish-button"
            disabled={completed.length < recipe.steps.length || didFinish}
            onClick={() => {
              if (onComplete()) {
                setRunning(false);
                setDidFinish(true);
              }
            }}
          >
            <CheckCheck size={18} />
            {didFinish
              ? "这一杯已记入手册"
              : completed.length < recipe.steps.length
                ? "完成全部步骤后记录这杯"
                : "完成，记入我的手册"}
          </button>
        )}
        <div className="note-editor">
          <SectionHeading title="这杯的味道" />
          <div className="note-rating" role="group" aria-label="配方评分">
            {[1, 2, 3, 4, 5].map((rating) => (
              <button
                key={rating}
                onClick={() =>
                  setDraftNote((value) => ({
                    ...value,
                    rating: value.rating === rating ? 0 : rating,
                  }))
                }
                aria-label={`${rating}星`}
                aria-pressed={draftNote.rating === rating}
              >
                <Star
                  size={23}
                  fill={rating <= draftNote.rating ? "currentColor" : "none"}
                />
              </button>
            ))}
            <small>
              {draftNote.rating ? `${draftNote.rating} / 5` : "你的评分"}
            </small>
          </div>
          <textarea
            aria-label="个人口味笔记"
            rows={3}
            value={draftNote.text}
            onChange={(event) =>
              setDraftNote((value) => ({ ...value, text: event.target.value }))
            }
            placeholder="偏酸还是偏甜？下次会怎么调整？"
            maxLength={4000}
          />
          <button
            className="text-button"
            disabled={!noteDirty}
            onClick={() => onSaveNote(draftNote)}
          >
            <Check size={16} />
            保存笔记
          </button>
        </div>
        <div className="recipe-source">
          <BookOpen size={15} />
          <span>
            {recipe.sourceUrl ? (
              <a href={recipe.sourceUrl} target="_blank" rel="noreferrer">
                {recipe.sourceLabel || "查看配方来源"}
                <ExternalLink size={12} />
              </a>
            ) : (
              recipe.sourceLabel ||
              (recipe.isCustom ? "个人配方" : "手册收录配方")
            )}
          </span>
        </div>
        <div className="detail-buttons">
          <button
            className="button outline"
            onClick={() => {
              if (allowLeave()) onCopy();
            }}
          >
            <Copy size={17} />
            复制为我的版本
          </button>
          <button
            className="button outline"
            onClick={() => {
              if (allowLeave()) onEdit();
            }}
          >
            <Edit3 size={17} />
            调整配方
          </button>
        </div>
        {isSaved && (
          <button className="delete-button" onClick={onDelete}>
            <Trash2 size={15} />
            {isLibrary
              ? "撤销我的修改，恢复原配方"
              : "删除个人配方"}
          </button>
        )}
      </div>
    </Dialog>
  );
}
const blankIngredient = (): Ingredient => ({
  name: "",
  amount: 30,
  unit: "ml",
  optional: false,
});
function RecipeEditor({
  initial,
  onClose,
  onSave,
}: {
  initial?: Recipe;
  onClose: () => void;
  onSave: (recipe: Recipe) => void;
}) {
  const [recipe, setRecipe] = useState<Recipe>(() =>
    initial
      ? {
          ...initial,
          profile: [...initial.profile],
          ingredients: initial.ingredients.map((item) => ({ ...item })),
          steps: [...initial.steps],
          isCustom: true,
        }
      : {
          id: `custom-${crypto.randomUUID()}`,
          name: "",
          englishName: "",
          era: "特调",
          base: "",
          profile: [],
          description: "",
          ingredients: [blankIngredient()],
          steps: [""],
          glass: "",
          method: "摇和",
          garnish: "",
          strength: 2,
          color: "#bd7655",
          isCustom: true,
          sourceLabel: "个人配方",
        },
  );
  const [profileText, setProfileText] = useState(recipe.profile.join("、"));
  const [error, setError] = useState("");
  const original = useRef(JSON.stringify({ recipe, profileText }));
  const dirty = JSON.stringify({ recipe, profileText }) !== original.current;
  const close = () => {
    if (!dirty || window.confirm("配方还没有保存，确定放弃修改？")) onClose();
  };
  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      if (dirty) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);
  const update = <K extends keyof Recipe>(key: K, value: Recipe[K]) =>
    setRecipe((current) => ({ ...current, [key]: value }));
  const updateIngredient = <K extends keyof Ingredient>(
    index: number,
    key: K,
    value: Ingredient[K],
  ) =>
    update(
      "ingredients",
      recipe.ingredients.map((item, currentIndex) =>
        currentIndex === index ? { ...item, [key]: value } : item,
      ),
    );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const ingredients = recipe.ingredients.filter((item) => item.name.trim());
    const steps = recipe.steps.map((item) => item.trim()).filter(Boolean);
    if (!recipe.name.trim() || !ingredients.length || !steps.length) {
      setError("请填写配方名称、至少一种原料和一个调制步骤。");
      return;
    }
    if (
      ingredients.some(
        (item) =>
          !Number.isFinite(item.amount) ||
          item.amount <= 0 ||
          !item.unit.trim(),
      )
    ) {
      setError("每种原料都需要大于 0 的份量，以及单位。");
      return;
    }
    if (
      (recipe.era === "无酒精" || recipe.strength === 0) &&
      (recipe.strength !== 0 ||
        ingredients.some((item) => isAlcoholicIngredient(item.name)))
    ) {
      setError(
        "无酒精配方需选择无酒精强度，并移除含酒精原料；若使用无酒精替代品，请在原料名称中注明。",
      );
      return;
    }
    if (recipe.sourceUrl && !/^https?:\/\//.test(recipe.sourceUrl)) {
      setError("来源链接需要以 https:// 或 http:// 开头。");
      return;
    }
    onSave({
      ...recipe,
      sourceUrl: recipe.sourceUrl?.trim() || undefined,
      name: recipe.name.trim(),
      base: recipe.base.trim() || (recipe.strength === 0 ? "无酒精" : "自定义"),
      method: recipe.method.trim() || "按步骤调制",
      profile: [
        ...new Set(
          profileText
            .split(/[、,，/]/)
            .map((item) => item.trim())
            .filter(Boolean),
        ),
      ],
      ingredients: ingredients.map((item) => ({
        ...item,
        name: item.name.trim(),
        unit: item.unit.trim(),
      })),
      steps,
      isCustom: true,
      sourceLabel:
        initial && !initial.isCustom
          ? `个人改编 · ${(initial.sourceLabel || "内置配方").replace("（已核对）", "")}`
          : recipe.sourceLabel || "个人配方",
    });
  };
  return (
    <Dialog
      label={initial ? "编辑配方" : "新建配方"}
      className="editor-sheet"
      onClose={close}
    >
      <form onSubmit={submit}>
        <header className="editor-header">
          <button
            type="button"
            className="icon-button"
            onClick={close}
            aria-label="关闭配方编辑"
          >
            <X size={20} />
          </button>
          <div>
            <span className="small-label">WRITE YOUR OWN</span>
            <h2>{initial ? "调整这一杯" : "写下你的新配方"}</h2>
          </div>
          <button className="button primary" type="submit">
            保存
          </button>
        </header>
        <div className="editor-content">
          <p className="editor-lead">
            从喜欢的比例开始。你做的每一次微调，都值得留下来。
          </p>
          <Field label="配方名称" required>
            <input
              value={recipe.name}
              onChange={(event) => update("name", event.target.value)}
              placeholder="例如：午夜花园"
              maxLength={100}
            />
          </Field>
          <Field label="英文名称">
            <input
              value={recipe.englishName}
              onChange={(event) => update("englishName", event.target.value)}
              placeholder="可选"
            />
          </Field>
          <div className="field-grid">
            <Field label="分类">
              <select
                value={recipe.era}
                onChange={(event) => {
                  const era = event.target.value as Recipe["era"];
                  setRecipe((current) => ({
                    ...current,
                    era,
                    strength: era === "无酒精" ? 0 : current.strength,
                  }));
                }}
              >
                {["经典", "现代", "无酒精", "特调"].map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </Field>
            <Field label="基酒">
              <input
                value={recipe.base}
                onChange={(event) => update("base", event.target.value)}
                placeholder="金酒 / 无酒精"
              />
            </Field>
          </div>
          <Field label="风味标签">
            <input
              value={profileText}
              onChange={(event) => setProfileText(event.target.value)}
              placeholder="酸甜、花香、清爽（用逗号分开）"
            />
          </Field>
          <Field label="风味与介绍">
            <textarea
              rows={3}
              value={recipe.description}
              onChange={(event) => update("description", event.target.value)}
              placeholder="描述香气、口感，以及这杯的灵感。"
            />
          </Field>
          <SectionHeading title="材料与份量">
            <button
              type="button"
              className="text-button"
              onClick={() =>
                update("ingredients", [
                  ...recipe.ingredients,
                  blankIngredient(),
                ])
              }
            >
              <Plus size={16} />
              添加材料
            </button>
          </SectionHeading>
          <div className="ingredient-editor">
            {recipe.ingredients.map((item, index) => (
              <div key={index}>
                <div className="ingredient-input-row">
                  <input
                    aria-label={`材料 ${index + 1} 名称`}
                    value={item.name}
                    onChange={(event) =>
                      updateIngredient(index, "name", event.target.value)
                    }
                    placeholder="原料名称"
                  />
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    aria-label={`材料 ${index + 1} 份量`}
                    disabled={item.unit === "适量"}
                    value={item.amount}
                    onChange={(event) =>
                      updateIngredient(
                        index,
                        "amount",
                        Number(event.target.value),
                      )
                    }
                  />
                  <input
                    aria-label={`材料 ${index + 1} 单位`}
                    value={item.unit}
                    onChange={(event) =>
                      updateIngredient(index, "unit", event.target.value)
                    }
                    placeholder="ml"
                  />
                  <button
                    type="button"
                    aria-label={`删除材料 ${index + 1}`}
                    onClick={() =>
                      update(
                        "ingredients",
                        recipe.ingredients.filter(
                          (_, currentIndex) => currentIndex !== index,
                        ),
                      )
                    }
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
                <label className="optional-checkbox">
                  <input
                    type="checkbox"
                    checked={!!item.optional}
                    onChange={(event) =>
                      updateIngredient(index, "optional", event.target.checked)
                    }
                  />
                  可选材料 / 装饰
                </label>
              </div>
            ))}
          </div>
          <div className="field-grid">
            <Field label="杯型">
              <input
                value={recipe.glass}
                onChange={(event) => update("glass", event.target.value)}
                placeholder="古典杯"
              />
            </Field>
            <Field label="调制技法">
              <input
                value={recipe.method}
                onChange={(event) => update("method", event.target.value)}
                placeholder="摇和"
              />
            </Field>
          </div>
          <Field label="装饰">
            <input
              value={recipe.garnish}
              onChange={(event) => update("garnish", event.target.value)}
              placeholder="例如：柠檬皮"
            />
          </Field>
          <div className="field-grid">
            <Field label="酒精强度">
              <select
                value={recipe.strength}
                onChange={(event) =>
                  update(
                    "strength",
                    Number(event.target.value) as Recipe["strength"],
                  )
                }
              >
                {[0, 1, 2, 3].map((item) => (
                  <option key={item} value={item}>
                    {strengthLabel(item as Recipe["strength"])}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="酒液颜色">
              <input
                type="color"
                value={recipe.color}
                onChange={(event) => update("color", event.target.value)}
              />
            </Field>
          </div>
          <SectionHeading title="调制步骤">
            <button
              type="button"
              className="text-button"
              onClick={() => update("steps", [...recipe.steps, ""])}
            >
              <Plus size={16} />
              添加步骤
            </button>
          </SectionHeading>
          <div className="step-editor">
            {recipe.steps.map((step, index) => (
              <div key={index}>
                <span>{index + 1}</span>
                <textarea
                  aria-label={`调制步骤 ${index + 1}`}
                  rows={2}
                  value={step}
                  onChange={(event) =>
                    update(
                      "steps",
                      recipe.steps.map((item, currentIndex) =>
                        currentIndex === index ? event.target.value : item,
                      ),
                    )
                  }
                  placeholder="描述这一步的做法"
                />
                <button
                  type="button"
                  aria-label={`删除步骤 ${index + 1}`}
                  onClick={() =>
                    update(
                      "steps",
                      recipe.steps.filter(
                        (_, currentIndex) => currentIndex !== index,
                      ),
                    )
                  }
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>
          <div className="field-grid source-fields">
            <Field label="配方来源">
              <input
                value={recipe.sourceLabel || ""}
                onChange={(event) => update("sourceLabel", event.target.value)}
                placeholder="个人配方 / 参考书目"
              />
            </Field>
            <Field label="来源链接">
              <input
                value={recipe.sourceUrl || ""}
                onChange={(event) => update("sourceUrl", event.target.value)}
                placeholder="https://…（可选）"
              />
            </Field>
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button className="button primary editor-submit" type="submit">
            <Check size={18} />
            保存到我的手册
          </button>
        </div>
      </form>
    </Dialog>
  );
}
function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: ReactNode;
}) {
  const control = isValidElement<{ "aria-label"?: string }>(children)
    ? cloneElement(children, { "aria-label": label })
    : children;
  return (
    <label className="field">
      <span>
        {label}
        {required && <b> *</b>}
      </span>
      {control}
    </label>
  );
}
const PROVIDERS = [
  {
    name: "OpenAI",
    endpoint: "https://api.openai.com/v1/chat/completions",
    model: "gpt-4o-mini",
  },
  {
    name: "DeepSeek",
    endpoint: "https://api.deepseek.com/v1/chat/completions",
    model: "deepseek-chat",
  },
  {
    name: "Moonshot Kimi",
    endpoint: "https://api.moonshot.cn/v1/chat/completions",
    model: "moonshot-v1-8k",
  },
  {
    name: "智谱 GLM",
    endpoint: "https://open.bigmodel.cn/api/paas/v4/chat/completions",
    model: "glm-4-flash",
  },
  {
    name: "通义千问",
    endpoint:
      "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions",
    model: "qwen-plus",
  },
  {
    name: "SiliconFlow",
    endpoint: "https://api.siliconflow.cn/v1/chat/completions",
    model: "deepseek-ai/DeepSeek-V3",
  },
  { name: "自定义", endpoint: "", model: "" },
];
function ApiSettingsSheet({
  initial,
  onClose,
  onSave,
}: {
  initial: ApiSettings;
  onClose: () => void;
  onSave: (settings: ApiSettings, tested: boolean) => void;
}) {
  const [value, setValue] = useState(initial);
  const [provider, setProvider] = useState(
    PROVIDERS.find((item) => item.endpoint === initial.endpoint)?.name ||
      "自定义",
  );
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const testController = useRef<AbortController | null>(null);
  const dirty = JSON.stringify(value) !== JSON.stringify(initial);
  const close = () => {
    if (testing) testController.current?.abort();
    if (!dirty || window.confirm("API 设置还没有保存，确定关闭？")) onClose();
  };
  useEffect(() => () => testController.current?.abort(), []);
  const update = (next: ApiSettings) => {
    setValue(next);
    setTestResult(null);
  };
  const applyProvider = (name: string) => {
    const next = PROVIDERS.find((item) => item.name === name);
    if (!next) return;
    setProvider(name);
    update({ endpoint: next.endpoint, model: next.model, apiKey: "" });
  };
  const updateEndpoint = (endpoint: string) => {
    let domainChanged = false;
    try {
      domainChanged =
        new URL(endpoint).origin !== new URL(value.endpoint).origin;
    } catch {
      domainChanged = endpoint !== value.endpoint;
    }
    setProvider("自定义");
    update({ ...value, endpoint, apiKey: domainChanged ? "" : value.apiKey });
  };
  const runTest = async () => {
    setTesting(true);
    setTestResult(null);
    const requestController = new AbortController();
    testController.current = requestController;
    try {
      const result = await testConnection(value, requestController.signal);
      if (!requestController.signal.aborted) setTestResult(result);
    } catch (error) {
      if (!requestController.signal.aborted)
        setTestResult({
          ok: false,
          detail: error instanceof Error ? error.message : "连接测试失败",
        });
    } finally {
      setTesting(false);
    }
  };
  return (
    <Dialog label="对话 API 设置" className="api-sheet" onClose={close}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSave(
            {
              ...value,
              endpoint: value.endpoint.trim(),
              apiKey: value.apiKey.trim(),
              model: value.model.trim(),
            },
            !!testResult?.ok,
          );
        }}
      >
        <header className="editor-header">
          <button
            type="button"
            className="icon-button"
            onClick={close}
            aria-label="关闭对话设置"
          >
            <X size={20} />
          </button>
          <div>
            <span className="small-label">CONNECT YOUR BARTENDER</span>
            <h2>对话设置</h2>
          </div>
          <KeyRound size={21} />
        </header>
        <div className="editor-content">
          <p className="editor-lead">
            连接 OpenAI 兼容接口，开启自由对话。没有密钥也可以使用离线配方推荐。
          </p>
          <Field label="提供商">
            <select
              value={provider}
              onChange={(event) => applyProvider(event.target.value)}
              disabled={testing}
            >
              {PROVIDERS.map((item) => (
                <option key={item.name}>{item.name}</option>
              ))}
            </select>
          </Field>
          <Field label="接口地址">
            <input
              type="url"
              required
              value={value.endpoint}
              onChange={(event) => updateEndpoint(event.target.value)}
              placeholder="https://…/chat/completions"
              disabled={testing}
            />
          </Field>
          <Field label="模型名称">
            <input
              required
              value={value.model}
              onChange={(event) =>
                update({ ...value, model: event.target.value })
              }
              placeholder="填写服务商提供的模型名称"
              disabled={testing}
            />
          </Field>
          <Field label="API 密钥">
            <input
              type="password"
              autoComplete="off"
              value={value.apiKey}
              onChange={(event) =>
                update({ ...value, apiKey: event.target.value })
              }
              placeholder="留空使用离线推荐"
              disabled={testing}
            />
          </Field>
          <p className="settings-note">
            切换提供商或接口域名时会清空密钥，请填写对应平台的密钥。密钥保存在本机，导出备份时不会包含。
          </p>
          <button
            type="button"
            className="button outline test-button"
            disabled={
              testing ||
              !value.apiKey.trim() ||
              !value.endpoint.trim() ||
              !value.model.trim()
            }
            onClick={runTest}
          >
            {testing ? (
              <LoaderCircle className="spin" size={17} />
            ) : (
              <FlaskConical size={17} />
            )}
            {testing ? "正在测试连接…" : "测试连接"}
          </button>
          {testResult && (
            <div
              className={`test-result ${testResult.ok ? "ok" : "fail"}`}
              role="status"
            >
              {testResult.detail}
            </div>
          )}
          <button
            type="submit"
            className="button primary editor-submit"
            disabled={testing}
          >
            保存设置
          </button>
        </div>
      </form>
    </Dialog>
  );
}
function Empty({
  icon: Icon,
  title,
  text,
  action,
}: {
  icon: typeof Search;
  title: string;
  text: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <span>
        <Icon size={27} />
      </span>
      <h3>{title}</h3>
      <p>{text}</p>
      {action}
    </div>
  );
}
export default App;
