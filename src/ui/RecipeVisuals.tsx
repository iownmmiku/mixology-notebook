import { type CSSProperties, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import type { Recipe } from "../types";
import { strengthLabel } from "./shared";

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
/** Theme colours, so the drawings follow the chosen look. */
const SPOT = { stroke: "var(--red)" };
const PAPER = { stroke: "var(--paper)" };
/** A citrus peel twist: a red band with a hairline left unprinted. */
const twist = (d: string) => (
  <g className="garnish">
    <path d={d} style={SPOT} strokeWidth="5.5" fill="none" strokeLinecap="round" />
    <path d={d} style={PAPER} strokeWidth="1.3" fill="none" strokeLinecap="round" />
  </g>
);
/** A citrus wheel: halftone flesh, solid rind, hairline segments. */
const wheel = (cx: number, cy: number, r: number) => (
  <g className="garnish">
    <circle cx={cx} cy={cy} r={r} fill="url(#dots-red)" style={SPOT} strokeWidth="2.4" />
    <circle cx={cx} cy={cy} r={r * 0.72} fill="none" style={SPOT} strokeWidth="1" />
    <path
      d={`M${cx} ${cy - r * 0.72}v${r * 1.44}M${cx - r * 0.72} ${cy}h${r * 1.44}`}
      style={SPOT}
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
export function CocktailVisual({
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
export function RecipeRow({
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
