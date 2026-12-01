import { useState } from 'react';
import Ring from './Ring';
import { foodToCandidate } from '../lib/store';
import { lastNDays, shortWeekday } from '../lib/dates';
import { IS_LIMIT, LABEL, UNIT, fmt, macroSplit, type Burn } from '../lib/nutrients';
import { findGaps, suggest } from '../lib/suggest';
import type { Entry, Food, FoodCandidate, HealthDay, Meal, NutrientKey, Nutrients } from '../lib/types';

const MACRO_COLOR: Record<string, string> = {
  protein: 'var(--protein)',
  carbs: 'var(--carbs)',
  fat: 'var(--fat)',
  fiber: 'var(--fiber)',
  sugar: 'var(--sugar)',
  sodium: 'var(--sodium)',
};

/* ---------- hero: calories ---------- */

export function CaloriesCard({ eaten, targets, burn, note }: { eaten: Nutrients; targets: Nutrients; burn: Burn; note?: string }) {
  const left = targets.kcal - eaten.kcal;
  return (
    <article className="card card--hero">
      <div className="kicker">Calories</div>
      <div className="hero">
        <Ring value={eaten.kcal} max={targets.kcal} size={176} stroke={10} color="var(--ink)" label={`${Math.round(eaten.kcal)} of ${targets.kcal} kcal`}>
          <span className="display display--xl">{fmt(eaten.kcal, 'kcal')}</span>
          <span className="ring__sub">of {fmt(targets.kcal, 'kcal')}</span>
        </Ring>
        <div className="hero__side">
          <div className="stat">
            <span className="display">{fmt(Math.abs(left), 'kcal')}</span>
            <span className="stat__label">{left >= 0 ? 'kcal left' : 'kcal over'}</span>
          </div>
          {burn.total != null && (
            <div className="stat">
              <span className="display">{fmt(burn.total, 'kcal')}</span>
              <span className="stat__label">burned{burn.restingEstimated ? ' (est.)' : ''}</span>
            </div>
          )}
        </div>
      </div>
      <div className="macro-rings">
        {(['protein', 'carbs', 'fat'] as NutrientKey[]).map((k) => (
          <div className="macro-ring" key={k}>
            <Ring value={eaten[k]} max={targets[k]} size={64} stroke={5} color={MACRO_COLOR[k]} label={`${LABEL[k]} ${Math.round(eaten[k])} of ${targets[k]} g`}>
              <span className="macro-ring__val">{fmt(eaten[k], k)}</span>
            </Ring>
            <div className="macro-ring__label">
              {LABEL[k]}
              <small>/ {targets[k]} g</small>
            </div>
          </div>
        ))}
      </div>
      {note && <p className="note note--warn">{note}</p>}
    </article>
  );
}

/* ---------- energy balance (Apple Health) ---------- */

export function EnergyCard({
  eaten,
  burn,
  day,
  onSave,
  onHelp,
}: {
  eaten: number;
  burn: Burn;
  day?: HealthDay;
  onSave: (resting?: number, active?: number) => void;
  onHelp: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [r, setR] = useState('');
  const [a, setA] = useState('');
  const total = burn.total ?? 0;
  const net = eaten - total;
  const max = Math.max(eaten, total, 1);

  return (
    <article className="card card--sage">
      <div className="card__head">
        <div className="kicker">Energy balance</div>
        <button
          className="link"
          onClick={() => {
            setR(day?.resting != null ? String(day.resting) : '');
            setA(day?.active != null ? String(day.active) : '');
            setEditing(!editing);
          }}
        >
          {editing ? 'Cancel' : 'Edit'}
        </button>
      </div>

      {editing ? (
        <form
          className="energy-edit"
          onSubmit={(e) => {
            e.preventDefault();
            const p = (s: string) => (s.trim() === '' ? undefined : Math.max(0, Math.round(parseFloat(s) || 0)));
            onSave(p(r), p(a));
            setEditing(false);
          }}
        >
          <label className="field">
            <span>Resting <small>kcal</small></span>
            <input inputMode="numeric" value={r} onChange={(e) => setR(e.target.value)} autoFocus />
          </label>
          <label className="field">
            <span>Active <small>kcal</small></span>
            <input inputMode="numeric" value={a} onChange={(e) => setA(e.target.value)} />
          </label>
          <button className="btn btn--primary" type="submit">
            Save
          </button>
        </form>
      ) : burn.total == null ? (
        <div className="empty">
          <p>Connect Apple Health to compare what you eat with what you burn.</p>
          <button className="btn btn--ghost" onClick={onHelp}>
            Set up the Shortcut
          </button>
        </div>
      ) : (
        <>
          <div className="balance">
            <span className="display display--lg">
              {net > 0 ? '+' : net < 0 ? '−' : ''}
              {fmt(Math.abs(net), 'kcal')}
            </span>
            <span className="stat__label">{net > 0 ? 'surplus' : net < 0 ? 'deficit' : 'even'}</span>
          </div>
          <div className="bars">
            <div className="bar-row">
              <span>Eaten</span>
              <div className="bar">
                <i style={{ width: `${(eaten / max) * 100}%`, background: 'var(--ink)' }} />
              </div>
              <b>{fmt(eaten, 'kcal')}</b>
            </div>
            <div className="bar-row">
              <span>Burned</span>
              <div className="bar bar--stack">
                <i style={{ width: `${((burn.resting ?? 0) / max) * 100}%`, background: 'var(--resting)' }} title="Resting" />
                <i style={{ width: `${((burn.active ?? 0) / max) * 100}%`, background: 'var(--active)' }} title="Active" />
              </div>
              <b>{fmt(total, 'kcal')}</b>
            </div>
          </div>
          <div className="legend">
            <span>
              <i style={{ background: 'var(--resting)' }} /> Resting {burn.resting != null ? fmt(burn.resting, 'kcal') : '—'}
              {burn.restingEstimated ? ' est.' : ''}
            </span>
            <span>
              <i style={{ background: 'var(--active)' }} /> Active {burn.active != null ? fmt(burn.active, 'kcal') : '—'}
            </span>
            {day?.steps != null && <span>{day.steps.toLocaleString()} steps</span>}
          </div>
          <p className="fine">
            {day?.source === 'shortcut' ? `From Apple Health · ${new Date(day.updatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : day ? 'Entered by hand' : 'Estimated from your profile'}
          </p>
        </>
      )}
    </article>
  );
}

/* ---------- meals ---------- */

const MEAL_TONE: Record<Meal, string> = { breakfast: 'card--cream', lunch: '', dinner: 'card--blush', snacks: '' };

export function MealCard({ meal, entries, onAdd, onEdit }: { meal: Meal; entries: Entry[]; onAdd: () => void; onEdit: (e: Entry) => void }) {
  const kcal = entries.reduce((s, e) => s + e.nutrients.kcal, 0);
  const protein = entries.reduce((s, e) => s + e.nutrients.protein, 0);
  return (
    <article className={`card card--meal ${MEAL_TONE[meal]}`}>
      <div className="card__head">
        <h2 className="meal-title">{meal}</h2>
        {entries.length > 0 && (
          <span className="meal-total">
            {fmt(kcal, 'kcal')} kcal · {fmt(protein)} g protein
          </span>
        )}
      </div>
      {entries.length > 0 && (
        <ul className="entries">
          {entries.map((e) => (
            <li key={e.id}>
              <button className="entry" onClick={() => onEdit(e)}>
                <span className="entry__main">
                  <span className="entry__name">{e.name}</span>
                  <span className="entry__amt">{e.amountLabel}</span>
                </span>
                <span className="entry__kcal">{fmt(e.nutrients.kcal, 'kcal')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <button className="add-line" onClick={onAdd}>
        <span>+</span> Add {entries.length ? 'more' : 'food'}
      </button>
    </article>
  );
}

/* ---------- nutrient detail ---------- */

export function NutrientsCard({ eaten, targets }: { eaten: Nutrients; targets: Nutrients }) {
  const split = macroSplit(eaten);
  const keys: NutrientKey[] = ['protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium'];
  return (
    <article className="card">
      <div className="kicker">Nutrients</div>
      {eaten.kcal > 0 && (
        <>
          <div className="split" aria-label="Calories by macro">
            {(['protein', 'carbs', 'fat'] as const).map((k) => (
              <i key={k} style={{ flexGrow: split[k], background: MACRO_COLOR[k] }} />
            ))}
          </div>
          <div className="legend legend--split">
            {(['protein', 'carbs', 'fat'] as const).map((k) => (
              <span key={k}>
                <i style={{ background: MACRO_COLOR[k] }} />
                {LABEL[k]} {Math.round(split[k] * 100)}%
              </span>
            ))}
          </div>
        </>
      )}
      <ul className="nutrients">
        {keys.map((k) => {
          const p = targets[k] ? eaten[k] / targets[k] : 0;
          const over = IS_LIMIT[k] && p > 1;
          return (
            <li key={k} className={over ? 'is-over' : ''}>
              <div className="nutrients__row">
                <span>{LABEL[k]}</span>
                <span>
                  <b>{fmt(eaten[k], k)}</b> / {fmt(targets[k], k)} {UNIT[k]}
                  {IS_LIMIT[k] && <small> max</small>}
                </span>
              </div>
              <div className="bar bar--thin">
                <i style={{ width: `${Math.min(p, 1) * 100}%`, background: over ? 'var(--over)' : MACRO_COLOR[k] }} />
              </div>
            </li>
          );
        })}
      </ul>
    </article>
  );
}

/* ---------- fill the gaps ---------- */

export function GapsCard({ eaten, targets, foods, onPick }: { eaten: Nutrients; targets: Nutrients; foods: Food[]; onPick: (c: FoodCandidate) => void }) {
  const gaps = findGaps(eaten, targets);
  const ideas = suggest(eaten, targets, foods);
  return (
    <article className="card card--ink">
      <div className="kicker">Fill the gaps</div>
      {gaps.length === 0 ? (
        <p className="quote">Every goal is met today. Beautifully done.</p>
      ) : (
        <>
          <p className="quote">
            Still to go:{' '}
            {gaps.map((g, i) => (
              <span key={g.key}>
                {i > 0 && (i === gaps.length - 1 ? ' and ' : ', ')}
                <b>
                  {fmt(g.remaining, g.key)} {UNIT[g.key]}
                </b>{' '}
                {LABEL[g.key].toLowerCase()}
              </span>
            ))}
            .
          </p>
          {ideas.length > 0 && (
            <ul className="ideas">
              {ideas.map((s) => (
                <li key={s.food.key}>
                  <button className="idea" onClick={() => onPick(s.food)}>
                    <span className="idea__name">
                      {s.food.name}
                      {s.mine && <em> · yours</em>}
                    </span>
                    <span className="idea__why">
                      {s.food.servingLabel} — {s.reason}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </article>
  );
}

/* ---------- my foods ---------- */

export function MyFoodsCard({ foods, onPick, onToggleFav, onForget }: { foods: Food[]; onPick: (c: FoodCandidate) => void; onToggleFav: (f: Food) => void; onForget: (f: Food) => void }) {
  const [manage, setManage] = useState(false);
  const list = [...foods].sort((a, b) => Number(!!b.favorite) - Number(!!a.favorite) || b.uses - a.uses).slice(0, manage ? 60 : 14);
  return (
    <article className="card card--cream">
      <div className="card__head">
        <div className="kicker">My foods</div>
        {foods.length > 0 && (
          <button className="link" onClick={() => setManage(!manage)}>
            {manage ? 'Done' : 'Manage'}
          </button>
        )}
      </div>
      {foods.length === 0 ? (
        <p className="empty">Everything you log is remembered here for one-tap logging.</p>
      ) : manage ? (
        <ul className="manage">
          {list.map((f) => (
            <li key={f.id}>
              <button className={`star ${f.favorite ? 'on' : ''}`} onClick={() => onToggleFav(f)} aria-label={f.favorite ? 'Unfavourite' : 'Favourite'}>
                {f.favorite ? '★' : '☆'}
              </button>
              <span className="manage__name">
                {f.name}
                <small>
                  {f.servingLabel} · {fmt(f.perServing.kcal, 'kcal')} kcal · logged {f.uses}×
                </small>
              </span>
              <button className="link link--danger" onClick={() => onForget(f)}>
                Forget
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="pins">
          {list.map((f) => (
            <button key={f.id} className={`pin ${f.favorite ? 'pin--fav' : ''}`} onClick={() => onPick(foodToCandidate(f))}>
              {f.favorite && <span aria-hidden>★ </span>}
              {f.name}
              <small>{fmt(f.perServing.kcal, 'kcal')}</small>
            </button>
          ))}
        </div>
      )}
    </article>
  );
}

/* ---------- week ---------- */

export function WeekCard({
  date,
  entries,
  health,
  target,
  burnOf,
  onPick,
}: {
  date: string;
  entries: Entry[];
  health: HealthDay[];
  target: number;
  burnOf: (d?: HealthDay) => Burn;
  onPick: (d: string) => void;
}) {
  const days = lastNDays(date, 7).map((d) => {
    const eaten = entries.filter((e) => e.date === d).reduce((s, e) => s + e.nutrients.kcal, 0);
    const burned = burnOf(health.find((h) => h.date === d)).total;
    return { d, eaten, burned };
  });
  const max = Math.max(target * 1.2, ...days.map((x) => x.eaten), ...days.map((x) => x.burned ?? 0), 1);
  const logged = days.filter((x) => x.eaten > 0);
  const avg = logged.length ? logged.reduce((s, x) => s + x.eaten, 0) / logged.length : 0;

  return (
    <article className="card">
      <div className="card__head">
        <div className="kicker">Last 7 days</div>
        {avg > 0 && <span className="meal-total">avg {fmt(avg, 'kcal')} kcal</span>}
      </div>
      <div className="week">
        <div className="week__target" style={{ '--p': target / max } as React.CSSProperties} title={`Target ${target} kcal`} />
        {days.map((x) => (
          <button key={x.d} className={`week__day ${x.d === date ? 'on' : ''}`} onClick={() => onPick(x.d)} aria-label={`${x.d}: ${Math.round(x.eaten)} kcal eaten`}>
            <div className="week__col">
              <i className="week__bar" style={{ height: `${(x.eaten / max) * 100}%` }} />
              {x.burned != null && <i className="week__burn" style={{ bottom: `${(x.burned / max) * 100}%` }} />}
            </div>
            <span>{shortWeekday(x.d)}</span>
          </button>
        ))}
      </div>
      <div className="legend">
        <span>
          <i style={{ background: 'var(--ink)' }} /> Eaten
        </span>
        <span>
          <i className="legend__line" /> Target
        </span>
        <span>
          <i style={{ background: 'var(--active)', borderRadius: 99 }} /> Burned
        </span>
      </div>
    </article>
  );
}
