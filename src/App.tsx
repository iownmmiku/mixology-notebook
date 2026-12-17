import { useEffect, useMemo, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import { builtInRecipes } from "./data/recipes";
import { CATALOG_REVISION } from "./data/catalogInfo";
import { version as APP_VERSION } from "../package.json";
import {
  catalogChanges,
  compareVersions,
  fetchCatalog,
  fetchLatestRelease,
  mergeCatalog,
  updateCheckDue,
  type Release,
} from "./updates";
import { desktopBridge } from "./desktop";
import { storage } from "./storage";
import { useAndroidBack } from "./useAndroidBack";
import type { Catalog, Recipe } from "./types";
import { Notebook, ToastAction, Notify, romanNumeral } from "./ui/shared";
import { RecipeLibrary } from "./screens/RecipeLibrary";
import { Pantry } from "./screens/Pantry";
import { Bartender } from "./screens/Bartender";
import { Profile } from "./screens/Profile";
import { RecipeDetail } from "./screens/RecipeDetail";
import { RecipeEditor } from "./screens/RecipeEditor";
import { THEME_COPY, useTheme } from "./theme";

type Tab = "recipes" | "pantry" | "chat" | "profile";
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
function App() {
  const [tab, setTab] = useState<Tab>("recipes");
  useAndroidBack(tab, () => setTab("recipes"));
  const copy = THEME_COPY[useTheme()];
  const [customRecipes, setCustomRecipes] = useState<Recipe[]>(
    storage.getRecipes,
  );
  const [pantry, setPantry] = useState<string[]>(storage.getPantry);
  const [notebook, setNotebook] = useState<Notebook>(storage.getNotebook);
  const [chatQuestion, setChatQuestion] = useState("");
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
  const [foundRelease, setFoundRelease] = useState<Release | null>(null);
  // Once a day, a few seconds after launch, quietly look for a newer recipe
  // list (applied at once) and a newer app (announced). Failures stay silent
  // and are retried on the next launch.
  useEffect(() => {
    if (!updateCheckDue(storage.getLastUpdateCheck(), Date.now())) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const [remote, latest] = await Promise.allSettled([
        fetchCatalog(),
        fetchLatestRelease(desktopBridge() ? "exe" : "apk"),
      ]);
      if (cancelled) return;
      if (remote.status === "fulfilled" || latest.status === "fulfilled")
        storage.saveLastUpdateCheck(Date.now());
      // Read the current list again: a manual check may have run meanwhile.
      const current = storage.getCatalog(CATALOG_REVISION);
      let recipesNews = "";
      if (
        remote.status === "fulfilled" &&
        remote.value.revision > (current?.revision ?? CATALOG_REVISION) &&
        storage.saveCatalog(remote.value).ok
      ) {
        const { added } = catalogChanges(
          mergeCatalog(builtInRecipes, current),
          mergeCatalog(builtInRecipes, remote.value),
        );
        setCatalog(remote.value);
        recipesNews = `酒单已更新到第 ${remote.value.revision} 版${added ? `，新增 ${added} 款` : ""}`;
      }
      if (
        latest.status === "fulfilled" &&
        compareVersions(latest.value.version, APP_VERSION) > 0
      ) {
        setFoundRelease(latest.value);
        notify(
          [`发现新版本 ${latest.value.version}`, recipesNews].filter(Boolean).join("；"),
          {
            label: "查看",
            run: () => {
              setTab("profile");
              // After the tab switch has scrolled the page to the top.
              window.setTimeout(
                () =>
                  mainRef.current
                    ?.querySelector(".update-panel")
                    ?.scrollIntoView({ block: "center" }),
                50,
              );
            },
          },
        );
      } else if (recipesNews) {
        notify(recipesNews);
      }
    }, 3000);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);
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
      return false;
    }
    setPantry(value);
    return true;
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
          <small className="brand-sub">{copy.brandSub}</small>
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
            {copy.motto[0]}
            <br />
            {copy.motto[1]}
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
          <Pantry favorites={notebook.favorites}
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
            onSelect={(recipe, question) => { setChatQuestion(question); setSelected(recipe); }}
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
            foundRelease={foundRelease}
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
        <RecipeDetail question={tab === "chat" ? chatQuestion : ""}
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
export default App;
