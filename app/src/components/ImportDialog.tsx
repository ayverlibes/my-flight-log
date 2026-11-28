import { useEffect, useMemo, useRef, useState } from 'react';
import Papa from 'papaparse';
import type { AirportMap, CsvRow } from '../logbook/types';
import { CSV_COLUMNS } from '../logbook/types';
import { headerKey, loadAirportDb, normalizeRow, rowKey, toCsv } from '../logbook/data';
import { download } from '../logbook/download';
import { formatDate } from '../logbook/stats';
import './ImportDialog.scss';

type Tab = 'form' | 'csv' | 'imported';

interface ImportDialogProps {
  open: boolean;
  initialTab?: Tab;
  existingKeys: Set<string>;
  imported: CsvRow[];
  /** published flights deleted on this device */
  deleted: CsvRow[];
  allRows: CsvRow[];
  onClose: () => void;
  onAdd: (rows: CsvRow[], airports: AirportMap) => boolean;
  onRemove: (key: string) => void;
  onRestore: (key: string) => void;
  onDeleteAll: () => void;
  onUndoAll: () => void;
}

const EMPTY_FORM = {
  DATE: '', AIRLINE: '', FLIGHT: '', ORIGIN: '', DESTINATION: '', DEPART: '', ARRIVE: '',
  TIME: '', DELAY: '', DISTANCE: '', TAIL: '', TYPE: '', SEAT: '', CLASS: 'E', POSITION: '',
};

const TEMPLATE = `${CSV_COLUMNS.join(',')}
2026-11-20,UA,460,EWR,SFO,11:23AM,2:36PM,18M,6H13M,2559MI,N537UA,B752,35F|E|W
2026-11-27,DL,198,SFO,JFK,7:05AM,3:40PM,-5M,,,,A321,12C|P|A
`;

/** Airports used by a set of rows, picked out of the world list. */
const airportsFor = (rows: CsvRow[], db: AirportMap): AirportMap =>
  Object.fromEntries(rows.flatMap((r) => [r.ORIGIN, r.DESTINATION]).filter((c) => db[c]).map((c) => [c, db[c]]));

interface Preview {
  fileName: string;
  fresh: CsvRow[];
  duplicates: number;
  problems: { line: number; errors: string[] }[];
  unknownColumns: string[];
}

export default function ImportDialog(props: ImportDialogProps) {
  const { open, initialTab = 'form', existingKeys, imported, deleted, allRows, onClose, onAdd, onRemove, onRestore, onDeleteAll, onUndoAll } = props;
  const ref = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<Tab>(initialTab);
  const [db, setDb] = useState<AirportMap | null>(null);
  const [dbError, setDbError] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, string>>(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [dragging, setDragging] = useState(false);

  // open / close the native modal
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      setTab(initialTab);
      setNotice(null);
    } else if (!open && d.open) d.close();
  }, [open, initialTab]);

  // the worldwide airport list is only needed here, so load it on first open
  useEffect(() => {
    if (!open || db) return;
    loadAirportDb()
      .then(setDb)
      .catch((e: Error) => setDbError(e.message));
  }, [open, db]);

  const airportOptions = useMemo(
    () =>
      db
        ? Object.values(db)
            .sort((a, b) => a.iata.localeCompare(b.iata))
            .map((a) => <option key={a.iata} value={a.iata}>{`${a.city} · ${a.name}`}</option>)
        : null,
    [db],
  );

  const set = (k: keyof typeof EMPTY_FORM) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const airportHint = (code: string) => {
    const a = db?.[code.trim().toUpperCase()];
    return a ? `${a.city}, ${a.country}` : code.trim().length === 3 && db ? 'Unknown code' : '';
  };

  function submitForm(e: React.FormEvent) {
    e.preventDefault();
    if (!db) return;
    const { row, errors } = normalizeRow(form, db);
    if (!row) {
      setFormErrors(errors);
      return;
    }
    if (existingKeys.has(rowKey(row))) {
      setFormErrors(['This flight is already in the logbook (same date, flight number and route).']);
      return;
    }
    setFormErrors([]);
    if (!onAdd([row], airportsFor([row], db))) {
      setFormErrors(["Your browser didn't let the site save data (private browsing?). The flight is shown until you reload."]);
    }
    setNotice(`Added ${row.AIRLINE}${row.FLIGHT} ${row.ORIGIN} → ${row.DESTINATION} on ${formatDate(row.DATE)}.`);
    // keep the date and airline: handy for entering a trip leg by leg
    setForm({ ...EMPTY_FORM, DATE: row.DATE, AIRLINE: row.AIRLINE, ORIGIN: row.DESTINATION });
  }

  function readFile(file: File) {
    if (!db) return;
    setNotice(null);
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: 'greedy',
      complete: ({ data, meta }) => {
        const known = new Set(['DATE', 'AIRLINE', 'FLIGHT', 'ORIGIN', 'DESTINATION', 'DEPART', 'ARRIVE', 'DELAY', 'TIME',
          'DISTANCE', 'TAIL', 'TYPE', 'SEAT', 'CLASS', 'POSITION']);
        const seen = new Set(existingKeys);
        const p: Preview = { fileName: file.name, fresh: [], duplicates: 0, problems: [], unknownColumns: [] };
        p.unknownColumns = (meta.fields ?? []).filter((h) => h.trim() && !known.has(headerKey(h)));
        data.forEach((raw, i) => {
          const { row, errors } = normalizeRow(raw, db);
          if (!row) p.problems.push({ line: i + 2, errors });
          else if (seen.has(rowKey(row))) p.duplicates++;
          else {
            seen.add(rowKey(row));
            p.fresh.push(row);
          }
        });
        setPreview(p);
      },
      error: (err) => setPreview({ fileName: file.name, fresh: [], duplicates: 0, problems: [{ line: 0, errors: [err.message] }], unknownColumns: [] }),
    });
  }

  function confirmCsv() {
    if (!preview || !db || !preview.fresh.length) return;
    const ok = onAdd(preview.fresh, airportsFor(preview.fresh, db));
    setNotice(
      `Added ${preview.fresh.length} flight${preview.fresh.length === 1 ? '' : 's'} from ${preview.fileName}.` +
        (ok ? '' : " (Your browser didn't let the site save them; they'll disappear on reload.)"),
    );
    setPreview(null);
  }

  const importedSorted = [...imported].sort((a, b) => b.DATE.localeCompare(a.DATE));
  const deletedSorted = [...deleted].sort((a, b) => b.DATE.localeCompare(a.DATE));
  const changes = imported.length + deleted.length;

  return (
    <dialog ref={ref} className="import-dialog" onClose={onClose} onCancel={onClose} aria-labelledby="import-title">
      <header>
        <h2 id="import-title">Add flights</h2>
        <button className="x" onClick={onClose} aria-label="Close">✕</button>
      </header>

      <div className="tabs" role="tablist">
        {([['form', 'Add a flight'], ['csv', 'Upload CSV'], ['imported', `Changes (${changes})`]] as [Tab, string][]).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => (setTab(k), setNotice(null))}>
            {label}
          </button>
        ))}
      </div>

      {notice && <p className="notice" role="status">✓ {notice}</p>}
      {dbError && <p className="problem" role="alert">Couldn't load the airport list: {dbError}</p>}

      {tab === 'form' && (
        <form onSubmit={submitForm} className="flight-form" noValidate>
          <datalist id="airport-options">{airportOptions}</datalist>
          <div className="grid">
            <label className="c4">Date<input type="date" required value={form.DATE} onChange={set('DATE')} /></label>
            <label className="c4">Airline<input placeholder="UA" maxLength={3} value={form.AIRLINE} onChange={set('AIRLINE')} /></label>
            <label className="c4">Flight no.<input placeholder="460" value={form.FLIGHT} onChange={set('FLIGHT')} /></label>

            <label className="c6">From
              <input list="airport-options" placeholder="EWR" maxLength={3} value={form.ORIGIN} onChange={set('ORIGIN')} autoComplete="off" />
              <small>{airportHint(form.ORIGIN)}</small>
            </label>
            <label className="c6">To
              <input list="airport-options" placeholder="SFO" maxLength={3} value={form.DESTINATION} onChange={set('DESTINATION')} autoComplete="off" />
              <small>{airportHint(form.DESTINATION)}</small>
            </label>

            <label className="c4">Departs (local)<input type="time" value={to24(form.DEPART)} onChange={set('DEPART')} /></label>
            <label className="c4">Arrives (local)<input type="time" value={to24(form.ARRIVE)} onChange={set('ARRIVE')} /></label>
            <label className="c4">Duration<input placeholder="auto" value={form.TIME} onChange={set('TIME')} /><small>e.g. 6h 13m</small></label>

            <label className="c4">Delay (min)<input type="number" placeholder="0" value={form.DELAY} onChange={set('DELAY')} /><small>negative = early</small></label>
            <label className="c4">Distance (mi)<input type="number" placeholder="auto" value={form.DISTANCE} onChange={set('DISTANCE')} /></label>
            <label className="c4">Aircraft<input placeholder="B752" value={form.TYPE} onChange={set('TYPE')} /></label>

            <label className="c3">Tail number<input placeholder="N537UA" value={form.TAIL} onChange={set('TAIL')} /></label>
            <label className="c3">Seat<input placeholder="35F" value={form.SEAT} onChange={set('SEAT')} /></label>
            <label className="c3">Class
              <select value={form.CLASS} onChange={set('CLASS')}>
                <option value="E">Economy</option>
                <option value="E+">Economy+</option>
                <option value="P">Premium</option>
                <option value="F">First</option>
              </select>
            </label>
            <label className="c3">Position
              <select value={form.POSITION} onChange={set('POSITION')}>
                <option value="">—</option>
                <option value="W">Window</option>
                <option value="M">Middle</option>
                <option value="A">Aisle</option>
              </select>
            </label>
          </div>
          {formErrors.length > 0 && (
            <ul className="problem" role="alert">{formErrors.map((e) => <li key={e}>{e}</li>)}</ul>
          )}
          <footer>
            <span className="hint">Distance and duration are worked out if you leave them blank.</span>
            <button type="submit" className="primary" disabled={!db}>{db ? 'Add flight' : 'Loading airports…'}</button>
          </footer>
        </form>
      )}

      {tab === 'csv' && (
        <div className="csv-pane">
          {!preview ? (
            <>
              <label
                className={`drop ${dragging ? 'over' : ''}`}
                onDragOver={(e) => (e.preventDefault(), setDragging(true))}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  const file = e.dataTransfer.files[0];
                  if (file) readFile(file);
                }}
              >
                <input type="file" accept=".csv,text/csv" disabled={!db} onChange={(e) => e.target.files?.[0] && readFile(e.target.files[0])} />
                <span className="big">⤒</span>
                <b>{db ? 'Drop a CSV file here, or click to choose one' : 'Loading airports…'}</b>
                <span>Same columns as the logbook. Only DATE, AIRLINE, FLIGHT, ORIGIN and DESTINATION are required.</span>
              </label>
              <p className="hint">
                Column names are flexible (e.g. <code>From</code>/<code>To</code>, <code>Registration</code>, <code>Class</code>, <code>Seat position</code>), dates can be
                YYYY-MM-DD or M/D/YYYY, and times 12- or 24-hour. Flights already in the log are skipped.{' '}
                <button className="link" onClick={() => download('flight-log-template.csv', TEMPLATE)}>Download a template</button>
              </p>
            </>
          ) : (
            <div className="preview">
              <h3>{preview.fileName}</h3>
              <ul className="summary">
                <li className="good"><b>{preview.fresh.length}</b> new flight{preview.fresh.length === 1 ? '' : 's'}</li>
                <li><b>{preview.duplicates}</b> already in the log</li>
                <li className={preview.problems.length ? 'bad' : ''}><b>{preview.problems.length}</b> with problems</li>
              </ul>
              {preview.unknownColumns.length > 0 && (
                <p className="hint">Ignored columns: {preview.unknownColumns.join(', ')}</p>
              )}
              {preview.fresh.length > 0 && (
                <table>
                  <thead><tr><th>Date</th><th>Flight</th><th>Route</th><th>Duration</th><th>Distance</th></tr></thead>
                  <tbody>
                    {preview.fresh.slice(0, 8).map((r) => (
                      <tr key={rowKey(r)}>
                        <td>{r.DATE}</td><td>{r.AIRLINE}{r.FLIGHT}</td><td>{r.ORIGIN} → {r.DESTINATION}</td>
                        <td>{r.TIME.toLowerCase() || '—'}</td><td>{Number.parseInt(r.DISTANCE).toLocaleString('en-US')} mi</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {preview.fresh.length > 8 && <p className="hint">…and {preview.fresh.length - 8} more</p>}
              {preview.problems.length > 0 && (
                <details open={preview.fresh.length === 0}>
                  <summary>Rows that will be skipped</summary>
                  <ul className="problem">
                    {preview.problems.slice(0, 30).map((p) => (
                      <li key={p.line}>{p.line ? `Line ${p.line}: ` : ''}{p.errors.join('; ')}</li>
                    ))}
                  </ul>
                </details>
              )}
              <footer>
                <button onClick={() => setPreview(null)}>Choose another file</button>
                <button className="primary" onClick={confirmCsv} disabled={!preview.fresh.length}>
                  Add {preview.fresh.length} flight{preview.fresh.length === 1 ? '' : 's'}
                </button>
              </footer>
            </div>
          )}
        </div>
      )}

      {tab === 'imported' && (
        <div className="imported-pane">
          <p className="hint">
            Flights you add or delete are saved <b>on this device only</b>; other visitors still see the published logbook.
            To publish your changes, download the full logbook and replace <code>kml_utility/MyFlightLog.csv</code> in your repository.
          </p>

          <h3>Added ({imported.length})</h3>
          {importedSorted.length === 0 ? (
            <p className="empty-state">Nothing added on this device.</p>
          ) : (
            <ul className="imported-list">
              {importedSorted.map((r) => (
                <li key={rowKey(r)}>
                  <span className="mono">{r.DATE}</span>
                  <span className="mono">{r.AIRLINE}{r.FLIGHT}</span>
                  <span className="mono">{r.ORIGIN} → {r.DESTINATION}</span>
                  <button onClick={() => onRemove(rowKey(r))} aria-label={`Delete ${r.AIRLINE}${r.FLIGHT} on ${r.DATE}`}>Delete</button>
                </li>
              ))}
            </ul>
          )}

          <h3>Deleted ({deleted.length})</h3>
          {deletedSorted.length === 0 ? (
            <p className="empty-state">Nothing deleted. Open a flight on the globe or in the logbook to delete it.</p>
          ) : (
            <ul className="imported-list deleted">
              {deletedSorted.map((r) => (
                <li key={rowKey(r)}>
                  <span className="mono">{r.DATE}</span>
                  <span className="mono">{r.AIRLINE}{r.FLIGHT}</span>
                  <span className="mono">{r.ORIGIN} → {r.DESTINATION}</span>
                  <button className="restore" onClick={() => onRestore(rowKey(r))} aria-label={`Restore ${r.AIRLINE}${r.FLIGHT} on ${r.DATE}`}>Restore</button>
                </li>
              ))}
            </ul>
          )}

          <footer>
            <div className="left-actions">
              {allRows.length > 0 && (
                <button
                  className="danger"
                  onClick={() =>
                    window.confirm(
                      `Delete all ${allRows.length} flights from your logbook on this device?\n\n` +
                        'This starts an empty logbook here. Published flights can be brought back with “Undo all changes”; flights you added here are gone for good.',
                    ) && onDeleteAll()
                  }
                >
                  Delete all flights
                </button>
              )}
              {changes > 0 && (
                <button
                  onClick={() =>
                    window.confirm(
                      'Undo all changes on this device? Deleted flights come back and flights you added here are removed.',
                    ) && onUndoAll()
                  }
                >
                  Undo all changes
                </button>
              )}
            </div>
            <button className="primary" onClick={() => download('MyFlightLog.csv', toCsv(allRows))}>
              ⤓ Download full logbook ({allRows.length})
            </button>
          </footer>
        </div>
      )}
    </dialog>
  );
}

/** "2:05PM" → "14:05" for <input type="time">; passes 24h values through. */
function to24(v: string): string {
  const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(v);
  if (!m) return v;
  const h = (+m[1] % 12) + (m[3].toUpperCase() === 'PM' ? 12 : 0);
  return `${String(h).padStart(2, '0')}:${m[2]}`;
}
