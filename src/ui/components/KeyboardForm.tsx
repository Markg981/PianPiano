import { useState } from 'react';
import { BRANDS, choiceFromName, choiceRange, COMMON_KEYS, MAX_KEYS, MIN_KEYS, validKeys, type KeyboardChoice } from '../../instruments/choice';
import { midiLabel, midiName } from '../../music/pitch';
import { TraitFields } from './InstrumentTraits';
import { tr } from '../../i18n';

const WHITE = [0, 2, 4, 5, 7, 9, 11];

/** Una tastiera qualsiasi, di qualunque marca: nome, quanti tasti, da dove parte, di che tipo sono. */
export function KeyboardForm({ id, value, naming, onChange }: { id: string; value: KeyboardChoice; naming: 'it' | 'en'; onChange: (v: KeyboardChoice) => void }) {
  /** Quello che si sta scrivendo può non essere ancora un numero valido. */
  const [typed, setTyped] = useState<string | null>(null);
  const shown = typed ?? String(value.keys);
  const ok = validKeys(Number(shown));
  const range = choiceRange(value);
  const keys = (n: number) => onChange({ ...value, keys: n });
  return (
    <>
      <div className="field">
        <label htmlFor={`${id}-name`}>{tr('Marca e modello (facoltativo)')}</label>
        <input
          id={`${id}-name`}
          type="text"
          list={`${id}-brands`}
          maxLength={40}
          autoComplete="off"
          value={value.name}
          onChange={(e) => {
            setTyped(null);
            onChange(choiceFromName(e.target.value, value));
          }}
        />
        <datalist id={`${id}-brands`}>{BRANDS.map((b) => <option key={b} value={b} />)}</datalist>
      </div>
      <div className="field">
        <label htmlFor={`${id}-keys`}>{tr('Numero di tasti, bianchi e neri')}</label>
        <input
          id={`${id}-keys`}
          className="inline"
          type="number"
          inputMode="numeric"
          min={MIN_KEYS}
          max={MAX_KEYS}
          value={shown}
          aria-invalid={!ok}
          aria-describedby={`${id}-range`}
          onChange={(e) => {
            setTyped(e.target.value);
            if (validKeys(Number(e.target.value))) keys(Number(e.target.value));
          }}
          onBlur={() => setTyped(null)}
        />
        <div className="row key-sizes" role="group" aria-label={tr('Formati più comuni')}>
          {COMMON_KEYS.map((n) => (
            <button
              key={n}
              type="button"
              className="btn small"
              aria-pressed={value.keys === n}
              onClick={() => {
                setTyped(null);
                keys(n);
              }}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <label htmlFor={`${id}-first`}>{tr('Primo tasto a sinistra')}</label>
        <select id={`${id}-first`} value={value.first ?? ''} onChange={(e) => onChange({ ...value, first: e.target.value === '' ? null : Number(e.target.value) })}>
          <option value="">{tr('Il più comune per {0} tasti ({1})', value.keys, midiName(choiceRange({ ...value, first: null }).lowest, naming))}</option>
          {WHITE.map((pc) => <option key={pc} value={pc}>{midiName(60 + pc, naming)}</option>)}
        </select>
      </div>
      <div className="stack">
        <TraitFields id={id} value={{ action: value.action, touch: value.touch, pedal: value.pedal }} onChange={(t) => onChange({ name: value.name, keys: value.keys, first: value.first, ...t })} />
      </div>
      <p id={`${id}-range`} className="small muted" role="status">
        {ok
          ? tr('{0} tasti, da {1} a {2}. Per averne la certezza, quando la colleghi usa «Misura l’estensione».', value.keys, midiLabel(range.lowest, naming), midiLabel(range.highest, naming))
          : tr('Scrivi un numero da {0} a {1}.', MIN_KEYS, MAX_KEYS)}
      </p>
    </>
  );
}
