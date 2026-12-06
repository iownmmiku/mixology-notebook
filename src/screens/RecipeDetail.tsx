import { useEffect, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  Check,
  CheckCheck,
  Copy,
  Edit3,
  ExternalLink,
  Heart,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Star,
  Timer,
  Trash2,
} from "lucide-react";
import { missingFor, normalizeIngredient } from "../domain";
import { storage } from "../storage";
import type { Recipe } from "../types";
import { Note, Dialog, strengthLabel, SectionHeading, romanNumeral } from "../ui/shared";
import { CocktailVisual } from "../ui/RecipeVisuals";

/** 1 oz ≈ 30 ml, as in the recipe sources; jigger-friendly quarter ounces. */
const formatOunces = (ml: number) => {
  const ounces = ml / 30;
  return String(
    ounces >= 0.25 ? Math.round(ounces * 4) / 4 : Math.round(ounces * 100) / 100,
  );
};
export function RecipeDetail({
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
