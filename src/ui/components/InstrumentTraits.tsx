import { useMemo, useState } from 'react';
import { LESSONS } from '../../content/lessons';
import { ACTION_DEFAULTS, lessonFit, traitsOf } from '../../instruments/fit';
import { instrumentRange, type InstrumentProfile, type KeyAction } from '../../instruments/profile';
import { checkRange, keyCount, type KeyRange } from '../../music/range';
import { useApp } from '../state';
import { tr } from '../../i18n';

export const ACTION_LABELS: Record<KeyAction, string> = {
  mini: tr('Tasti piccoli (mini)'),
  light: tr('Tasti leggeri, misura normale'),
  semi: tr('Tasti semipesati'),
  weighted: tr('Pianoforte digitale, tasti pesati'),
  acoustic: tr('Pianoforte acustico'),
  organ: tr('Organo, o suono sempre uguale'),
};
const ACTIONS = Object.keys(ACTION_LABELS) as KeyAction[];

export interface TraitChoice {
  action?: KeyAction;
  touch?: boolean;
  pedal?: boolean;
}

/** Tipo di tasti, tocco e pedale. Scegliere il tipo propone gli altri due, che restano correggibili. */
export function TraitFields({ id, value, onChange }: { id: string; value: TraitChoice; onChange: (v: TraitChoice) => void }) {
  return (
    <>
      <div className="field">
        <label htmlFor={`${id}-action`}>{tr('Tipo di tasti')}</label>
        <select
          id={`${id}-action`}
          value={value.action ?? ''}
          onChange={(e) => {
            const action = (e.target.value || undefined) as KeyAction | undefined;
            onChange(action ? { action, ...ACTION_DEFAULTS[action] } : {});
          }}
        >
          <option value="">{tr('Non lo so')}</option>
          {ACTIONS.map((a) => (
            <option key={a} value={a}>{ACTION_LABELS[a]}</option>
          ))}
        </select>
      </div>
      {value.action && value.action !== 'acoustic' && (
        <label className="check">
          <input type="checkbox" checked={value.touch ?? false} onChange={(e) => onChange({ ...value, touch: e.target.checked })} />
          {tr('Suona più forte se premo con più forza')}
        </label>
      )}
      {value.action && (
        <label className="check">
          <input type="checkbox" checked={value.pedal ?? false} onChange={(e) => onChange({ ...value, pedal: e.target.checked })} />
          {tr('Ho il pedale di risonanza')}
        </label>
      )}
    </>
  );
}

/** Quante lezioni e quanti brani si suonano su una certa estensione, e come. */
export function useCoverage(range: KeyRange) {
  const { library } = useApp();
  return useMemo(() => {
    const count = { whole: 0, octave: 0, hands: 0, fold: 0, screen: 0 };
    const fits = new Map(LESSONS.map((l) => [l.id, lessonFit(l, range)]));
    fits.forEach((f) => count[f.kind]++);
    return { fits, count, lessons: LESSONS.length, pieces: library.filter((p) => checkRange(p.score, range).fits).length, library: library.length };
  }, [range, library]);
}

/** «Le lezioni sulla tua tastiera»: che cosa si suona com'è scritto, che cosa si adatta, e il tipo di tasti. */
export function InstrumentTraits({ instrument }: { instrument: InstrumentProfile }) {
  const { saveInstrument } = useApp();
  const range = useMemo(() => instrumentRange(instrument), [instrument]);
  const c = useCoverage(range);
  const t = traitsOf(instrument, range);
  /** Scelta appena fatta: si vede subito, senza aspettare il salvataggio. */
  const [value, setValue] = useState<TraitChoice>(() => ({ action: instrument.action, touch: t.touch, pedal: t.pedal }));
  const small = c.count.whole < c.lessons;
  return (
    <section className="card" aria-labelledby="ins-traits">
      <h2 id="ins-traits">{tr('Le lezioni su «{0}»', instrument.name)}</h2>
      <ul className="fit-list">
        <li>{small ? tr('Lezioni da suonare come sono scritte: {0} su {1}.', c.count.whole, c.lessons) : tr('Tutte le {0} lezioni si suonano come sono scritte.', c.lessons)}</li>
        {c.count.octave > 0 && <li>{tr('Lezioni da suonare in un’altra ottava, con lo stesso spartito: {0}.', c.count.octave)}</li>}
        {c.count.hands > 0 && <li>{tr('Lezioni da fare una mano alla volta: {0}.', c.count.hands)}</li>}
        {c.count.fold > 0 && <li>{tr('Lezioni con qualche nota da suonare nell’ottava più vicina che hai: {0}.', c.count.fold)}</li>}
        {c.count.screen > 0 && <li>{tr('Lezioni con note che la tastiera non ha: {0}.', c.count.screen)}</li>}
        <li>{c.pieces === c.library ? tr('Tutti i {0} brani della libreria rientrano nei tuoi tasti.', c.library) : tr('Brani della libreria che rientrano nei tuoi tasti: {0} su {1}. Gli altri si adattano: in un’altra ottava o, quando esiste, in una versione trasposta.', c.pieces, c.library)}</li>
      </ul>
      {small && <p>{tr('Per cominciare {0} tasti bastano. Se pensi di cambiare strumento, con 61 tasti si suona tutto il corso e tutta la libreria.', keyCount(range))}</p>}
      <div className="stack trait-fields">
        <TraitFields
          id="ins"
          value={value}
          onChange={(v) => {
            setValue(v);
            void saveInstrument({ ...instrument, action: v.action, touch: v.touch, pedal: v.pedal, traitsAt: Date.now() }, false);
          }}
        />
      </div>
      <p className="small muted">{tr('Il tipo cambia i consigli delle lezioni: postura, legato, piano e forte, pedale. Non cambia le note.')}</p>
    </section>
  );
}
