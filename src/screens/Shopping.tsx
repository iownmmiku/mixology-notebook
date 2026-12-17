import { useMemo, useState } from 'react';
import { normalizeIngredient, satisfies, type pantryMatches } from '../domain';
import { shoppingPlans } from '../shopping';
import type { Recipe } from '../types';
import { type Notify, SectionHeading } from '../ui/shared';

const key = 'mixology-shopping-v1';
function readList(): string[] {
  try {
    const data = JSON.parse(localStorage.getItem(key) || '[]');
    if (Array.isArray(data) && data.every(item => typeof item === 'string')) return data;
  } catch { /* Storage may be unavailable. */ }
  return [];
}

export function Shopping({ matches, pantry, favorites, setPantry, onSelect, notify }: {
  matches: ReturnType<typeof pantryMatches>; pantry: string[]; favorites: string[];
  setPantry: (items: string[]) => boolean; onSelect: (recipe: Recipe) => void; notify: Notify;
}) {
  const [size, setSize] = useState(1);
  const [list, setList] = useState(readList);
  const [input, setInput] = useState('');
  const [checked, setChecked] = useState<string[]>([]);
  const plans = useMemo(() => shoppingPlans(matches, size, favorites), [matches, size, favorites]);
  const pending = list.filter(name => !pantry.some(item => satisfies(normalizeIngredient(item), normalizeIngredient(name))));
  const bought = pending.filter(item => checked.includes(item));
  function save(items: string[]) {
    try {
      localStorage.setItem(key, JSON.stringify(items));
      setList(items);
      setChecked(old => old.filter(item => items.includes(item)));
      return true;
    } catch { notify('购物清单保存失败，请检查存储空间'); return false; }
  }
  function add(items: string[]) {
    const next = [...pending];
    for (const name of items) {
      if (![...pantry,...next].some(item => satisfies(normalizeIngredient(item), normalizeIngredient(name)))) next.push(name);
    }
    if (next.length === pending.length) return notify('酒柜或清单里已有这些原料');
    if (save(next)) { setInput(''); notify('已加入购物清单'); }
  }
  return <section className="market panel">
    <SectionHeading title="购物清单" count={pending.length + ' 种待购'} />
    <form className="market-line" onSubmit={e => { e.preventDefault(); add([input.trim()]); }}>
      <input aria-label="待购原料" placeholder="还想买什么？" value={input} maxLength={80} onChange={e => setInput(e.target.value)} />
      <button disabled={!input.trim()}>加入清单</button>
    </form>
    {pending.map(name => <div className="market-line" key={name}>
      <label><input type="checkbox" checked={checked.includes(name)} onChange={e => setChecked(e.target.checked ? [...checked,name] : checked.filter(n => n !== name))} /> {name}</label>
      <button aria-label={'移出清单' + name} onClick={() => save(pending.filter(n => n !== name))}>移除</button>
    </div>)}
    {!!pending.length && <button className="button primary" disabled={!bought.length} onClick={() => {
      if (setPantry([...pantry,...bought])) save(pending.filter(n => !bought.includes(n)));
    }}>已购入柜（{bought.length}）</button>}
    <div className="market-tabs">{[1,2,3].map(n => <button key={n} aria-pressed={size === n} onClick={() => setSize(n)}>最多买 {n} 种</button>)}</div>
    <small>按现有酒柜计算，优先解锁收藏。展开查看酒单。</small>
    {!plans.length && <p>暂无可解锁的组合，试试增加购买种数。</p>}
    {plans.map(plan => <details key={JSON.stringify(plan.items)}>
      <summary>{plan.items.join(' ＋ ')} <b>新增 {plan.drinks.length} 款{plan.stars ? ' · 收藏 ' + plan.stars : ''}</b></summary>
      <div className="market-drinks">{plan.drinks.map(r => <button key={r.id} onClick={() => onSelect(r)}>{favorites.includes(r.id) ? '♥ ' : ''}{r.name}</button>)}</div>
      <button className="button outline" onClick={() => add(plan.items)}>加入购物清单</button>
    </details>)}
  </section>;
}
