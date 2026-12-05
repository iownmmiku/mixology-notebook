import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, Plus, Trash2, X } from "lucide-react";
import { isAlcoholicIngredient } from "../domain";
import type { Ingredient, Recipe } from "../types";
import { Dialog, Field, SectionHeading, strengthLabel } from "../ui/shared";

const blankIngredient = (): Ingredient => ({
  name: "",
  amount: 30,
  unit: "ml",
  optional: false,
});
export function RecipeEditor({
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
