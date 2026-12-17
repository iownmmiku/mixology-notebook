import { useEffect, useRef, useState } from "react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  BookOpen,
  ChevronDown,
  Clock3,
  ExternalLink,
  Heart,
  LoaderCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Star,
} from "lucide-react";
import { builtInRecipes } from "../data/recipes";
import { CATALOG_REVISION, CATALOG_UPDATED } from "../data/catalogInfo";
import { version as APP_VERSION } from "../../package.json";
import { desktopBridge } from "../desktop";
import {
  catalogChanges,
  compareVersions,
  fetchCatalog,
  fetchLatestRelease,
  mergeCatalog,
  type Release,
} from "../updates";
import { storage } from "../storage";
import { exportBackupFile } from "../backupExport";
import { THEMES, applyTheme, useTheme, type ThemeId } from "../theme";
import type { Catalog, Recipe } from "../types";
import { Notebook, PageHeader, SectionHeading, Empty, PageFooter } from "../ui/shared";
import { RecipeRow } from "../ui/RecipeVisuals";

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString("zh-CN", {
    month: "long",
    day: "numeric",
  });
export function Profile({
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
  foundRelease,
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
  /** A newer app found by the daily automatic check. */
  foundRelease: Release | null;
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
      <ThemePanel />
      <UpdatePanel
        library={library}
        catalog={catalog}
        onCatalog={onCatalog}
        found={foundRelease}
      />
      <PageFooter />
    </section>
  );
}
type UpdateLine = { tone: "ok" | "news" | "error"; text: string };
const reasonText = (reason: unknown) =>
  reason instanceof Error ? reason.message : String(reason);
/** Pick the look the notebook is printed in; it applies at once and is kept. */
function ThemePanel() {
  const theme = useTheme();
  const choose = (id: ThemeId) => applyTheme(id, { save: true });
  return (
    <div className="backup-panel theme-panel">
      <div>
        <span className="small-label">CHOOSE THE PRINT</span>
        <h2>手册外观</h2>
        <p>只换颜色与装饰，配方、酒柜和记录都不受影响。</p>
      </div>
      <div className="theme-options" role="radiogroup" aria-label="手册外观">
        {THEMES.map((option) => (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={theme === option.id}
            className={`theme-option ${theme === option.id ? "active" : ""}`}
            data-preview={option.id}
            onClick={() => choose(option.id)}
          >
            <span className="theme-swatch" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span className="theme-copy">
              <b>{option.name}</b>
              <em>{option.english}</em>
              <small>{option.note}</small>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
/** Checks the online recipe list and the latest release. A newer list is applied
 *  at once (personal recipes are untouched); a new app links to its installer. */
function UpdatePanel({
  library,
  catalog,
  onCatalog,
  found,
}: {
  library: Recipe[];
  catalog: Catalog | null;
  onCatalog: (catalog: Catalog) => boolean;
  found: Release | null;
}) {
  const [checking, setChecking] = useState(false);
  const [recipeLine, setRecipeLine] = useState<UpdateLine | null>(null);
  const [appLine, setAppLine] = useState<UpdateLine | null>(null);
  const [release, setRelease] = useState<Release | null>(null);
  useEffect(() => {
    if (!found) return;
    setRelease(found);
    setAppLine({ tone: "news", text: `发现新版本 ${found.version}` });
  }, [found]);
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
          新配方从线上酒单直接获取，不用重装；新版软件需下载安装包覆盖安装。每天第一次打开时会自动检查一次。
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
