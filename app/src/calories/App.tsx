import { useCallback, useEffect, useMemo, useState } from 'react';
import AddFood, { type AddFoodStart } from './components/AddFood';
import { CaloriesCard, EnergyCard, GapsCard, MealCard, MyFoodsCard, NutrientsCard, WeekCard } from './components/Cards';
import Settings from './components/Settings';
import { isoDate, prettyDate, shiftDate } from './lib/dates';
import { readHealthFromUrl } from './lib/health';
import { burnFor, totalFor } from './lib/nutrients';
import { useTracker } from './lib/store';
import { dayNote } from './lib/suggest';
import { MEALS, type FoodCandidate, type HealthDay, type Meal } from './lib/types';

function mealForNow(): Meal {
  const h = new Date().getHours();
  if (h < 11) return 'breakfast';
  if (h < 15) return 'lunch';
  if (h >= 17 && h < 22) return 'dinner';
  return 'snacks';
}

interface Toast {
  text: string;
  undo?: () => void;
}

export default function App() {
  const tracker = useTracker();
  const { view, actions, sync } = tracker;
  const [date, setDate] = useState(isoDate);
  const [sheet, setSheet] = useState<AddFoodStart | null>(null);
  const [settings, setSettings] = useState<null | 'goals' | 'health' | 'sync'>(null);
  const [toast, setToast] = useState<Toast | null>(null);

  const say = useCallback((t: Toast) => {
    setToast(t);
    window.setTimeout(() => setToast((cur) => (cur === t ? null : cur)), 4000);
  }, []);

  // Apple Health numbers arriving from the Shortcut
  useEffect(() => {
    const take = () => {
      const day = readHealthFromUrl();
      if (!day) return;
      actions.setHealth(day);
      setDate(day.date);
      say({ text: `Apple Health updated · ${[day.resting && `${day.resting} resting`, day.active && `${day.active} active`].filter(Boolean).join(', ')} kcal` });
    };
    take();
    window.addEventListener('hashchange', take);
    return () => window.removeEventListener('hashchange', take);
  }, [actions, say]);

  const dayEntries = useMemo(() => view.entries.filter((e) => e.date === date).sort((a, b) => a.createdAt - b.createdAt), [view.entries, date]);
  const eaten = useMemo(() => totalFor(dayEntries), [dayEntries]);
  const targets = view.settings.targets;
  const healthDay = view.health.find((h) => h.date === date);
  const burn = burnFor(healthDay, view.settings.profile);
  const burnOf = useCallback((d?: HealthDay) => burnFor(d, view.settings.profile), [view.settings.profile]);
  const pretty = prettyDate(date);
  const isToday = date === isoDate();

  const pick = (c: FoodCandidate) => setSheet({ mode: 'portion', meal: isToday ? mealForNow() : 'snacks', candidate: c });

  return (
    <div className="page">
      <header className="top">
        <div className="brand">
          <span className="brand__mark">N</span>
          <span className="brand__name">Nourish</span>
        </div>
        <div className="top__actions">
          <button className={`sync sync--${sync.status}`} onClick={() => (sync.status === 'off' || sync.status === 'error' ? setSettings('sync') : void tracker.syncNow())} title={sync.message}>
            <i />
            {sync.status === 'off' ? 'This device' : sync.status === 'error' ? 'Sync issue' : sync.status === 'synced' ? 'Saved to GitHub' : 'Syncing'}
          </button>
          <button className="icon-btn" onClick={() => setSettings('goals')} aria-label="Settings">
            ⚙︎
          </button>
        </div>
      </header>

      <section className="masthead">
        <button className="icon-btn icon-btn--lg" onClick={() => setDate(shiftDate(date, -1))} aria-label="Previous day">
          ‹
        </button>
        <div className="masthead__title">
          <div className="kicker">{pretty.relative ?? pretty.weekday}</div>
          <h1>{pretty.relative ? `${pretty.weekday}, ${pretty.long.replace(/,? \d{4}$/, '')}` : pretty.long}</h1>
          {!isToday && (
            <button className="link" onClick={() => setDate(isoDate())}>
              Back to today
            </button>
          )}
        </div>
        <button className="icon-btn icon-btn--lg" onClick={() => setDate(shiftDate(date, 1))} aria-label="Next day">
          ›
        </button>
      </section>

      <main className="board">
        <CaloriesCard eaten={eaten} targets={targets} burn={burn} note={dayNote(eaten, targets)} />
        <MealCard meal="breakfast" entries={dayEntries.filter((e) => e.meal === 'breakfast')} onAdd={() => setSheet({ mode: 'search', meal: 'breakfast' })} onEdit={(e) => setSheet({ mode: 'edit', entry: e })} />
        <EnergyCard
          eaten={eaten.kcal}
          burn={burn}
          day={healthDay}
          onHelp={() => setSettings('health')}
          onSave={(resting, active) => actions.setHealth({ date, resting, active, steps: healthDay?.steps, source: 'manual' })}
        />
        {MEALS.filter((m) => m !== 'breakfast').map((m) => (
          <MealCard key={m} meal={m} entries={dayEntries.filter((e) => e.meal === m)} onAdd={() => setSheet({ mode: 'search', meal: m })} onEdit={(e) => setSheet({ mode: 'edit', entry: e })} />
        ))}
        <GapsCard eaten={eaten} targets={targets} foods={view.foods} onPick={pick} />
        <NutrientsCard eaten={eaten} targets={targets} />
        <MyFoodsCard
          foods={view.foods}
          onPick={pick}
          onToggleFav={(f) => actions.updateFood(f.id, { favorite: !f.favorite })}
          onForget={(f) => {
            actions.forgetFood(f.id);
            say({ text: `Forgot ${f.name}`, undo: () => actions.updateFood(f.id, { deleted: false }) });
          }}
        />
        <WeekCard date={date} entries={view.entries} health={view.health} target={targets.kcal} burnOf={burnOf} onPick={setDate} />
      </main>

      <button className="fab" onClick={() => setSheet({ mode: 'search', meal: isToday ? mealForNow() : 'snacks' })} aria-label="Add food">
        +
      </button>

      {sheet && (
        <AddFood
          tracker={tracker}
          date={date}
          start={sheet}
          onClose={() => setSheet(null)}
          onDone={(text) => {
            const editing = sheet.mode === 'edit' ? sheet.entry : undefined;
            setSheet(null);
            say({ text, undo: editing && text === 'Entry removed' ? () => actions.restoreEntry(editing.id) : undefined });
          }}
        />
      )}
      {settings && <Settings tracker={tracker} initialTab={settings} onClose={() => setSettings(null)} />}

      {toast && (
        <div className="toast" role="status">
          {toast.text}
          {toast.undo && (
            <button
              onClick={() => {
                toast.undo?.();
                setToast(null);
              }}
            >
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}
