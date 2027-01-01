import { useEffect, useState } from 'react';
import { calibrate, DYNAMICS, DYNAMICS_NOTES, judge, strength, targetBand, type DynamicsKind } from '../../training/dynamics';
import { traitsOf } from '../../instruments/fit';
import { useApp } from '../state';
import { tr } from '../../i18n';

const CALIBRATION = 5;

export function Dynamics() {
  const { profile, instrument, range, updateTraining, hub, midi, mic, navigate } = useApp();
  const touch = profile?.training?.touch ?? null;
  const [calibrating, setCalibrating] = useState(false);
  const [notes, setNotes] = useState<number[]>([]);
  const [kind, setKind] = useState<DynamicsKind>('soft');
  const [flat, setFlat] = useState(false);
  const tuning = calibrating || !touch;
  const need = tuning ? CALIBRATION * 2 : DYNAMICS_NOTES;

  useEffect(() => {
    // Solo la tastiera vera: quella sullo schermo suona sempre con la stessa forza.
    return hub.onNote((e) => {
      if (e.type === 'noteOn' && e.source === 'midi') setNotes((n) => (n.length < need ? [...n, e.velocity] : n));
    });
  }, [hub, need]);

  useEffect(() => {
    if (notes.length < need) return;
    if (!tuning) return void updateTraining({});
    const t = calibrate(notes.slice(0, CALIBRATION), notes.slice(CALIBRATION));
    setNotes([]);
    setFlat(!t);
    if (t) {
      setCalibrating(false);
      void updateTraining({ touch: t });
    }
  }, [notes, need, tuning, updateTraining]);

  if (!traitsOf(instrument, range).touch) {
    return (
      <div className="banner info">
        <p>{tr('La tua tastiera suona sempre con la stessa forza: piano e forte non si possono esercitare qui. Se invece risponde al tocco, dillo nella schermata «Tastiera».')}</p>
        <button type="button" className="btn" onClick={() => navigate({ name: 'instrument' })}>{tr('Impostazioni della tastiera')}</button>
      </div>
    );
  }

  if (!midi.connected) {
    return (
      <div className="banner info">
        <p>
          {mic.listening
            ? tr('Per questo esercizio serve la tastiera collegata con il cavo: dal microfono la forza del tocco non si misura in modo affidabile.')
            : tr('Collega la tastiera: l’app legge quanto forte premi ogni tasto. Con i tasti sullo schermo non si può.')}
        </p>
        <button type="button" className="btn" onClick={() => navigate({ name: 'instrument' })}>
          {tr('Collega la tastiera')}
        </button>
      </div>
    );
  }

  if (tuning) {
    const soft = notes.length < CALIBRATION;
    return (
      <section className="player">
        <p className="player-status">{tr('Prima di iniziare: com’è il tuo tocco?')}</p>
        <p className="todo">{soft ? tr('Suona cinque note più piano che puoi') : tr('Ora cinque note forti, senza picchiare')}</p>
        <p>{tr('{0} di {1}', soft ? notes.length : notes.length - CALIBRATION, CALIBRATION)}</p>
        {flat && (
          <p className="feedback bad">
            {tr('Piano e forte risultano quasi uguali. Controlla che sulla tastiera sia attiva la risposta al tocco, poi riprova esagerando la differenza.')}
          </p>
        )}
      </section>
    );
  }

  const info = DYNAMICS.find((d) => d.kind === kind)!;
  const verdict = notes.length === DYNAMICS_NOTES ? judge(kind, notes, touch!) : null;
  // Scala del disegno: da poco sotto il tuo piano a poco sopra il tuo forte.
  const y = (s: number) => Math.max(0, Math.min(100, ((s + 0.4) / 1.8) * 100));
  return (
    <>
      <div className="seg" role="group" aria-label={tr('Esercizio')}>
        {DYNAMICS.map((d) => (
          <button
            key={d.kind}
            type="button"
            aria-pressed={d.kind === kind}
            onClick={() => {
              setKind(d.kind);
              setNotes([]);
            }}
          >
            {d.title}
          </button>
        ))}
      </div>
      <section className="player">
        <p className="todo">{info.text}</p>
        <p className="small muted">{tr('Suona note qualsiasi, senza fretta. La zona chiara indica la forza da raggiungere.')}</p>
        <div className="touch" role="img" aria-label={tr('Forza delle note suonate: {0} di {1}', notes.length, DYNAMICS_NOTES)}>
          {Array.from({ length: DYNAMICS_NOTES }, (_, i) => {
            const band = targetBand(kind, i);
            return (
              <div key={i} className="touch-col">
                {band && <i className="touch-band" style={{ bottom: `${y(band[0])}%`, height: `${y(band[1]) - y(band[0])}%` }} />}
                {notes[i] !== undefined && <i className="touch-note" style={{ height: `${Math.max(3, y(strength(notes[i], touch!)))}%` }} />}
              </div>
            );
          })}
        </div>
        <div className="feedback" role="status">
          {verdict ? `${verdict.ok ? '✓ ' : ''}${verdict.text}` : ''}
        </div>
        <div className="row">
          <button type="button" className={`btn${verdict ? ' primary' : ''}`} onClick={() => setNotes([])}>
            {tr('Ricomincia')}
          </button>
          <button
            type="button"
            className="btn ghost"
            onClick={() => {
              setNotes([]);
              setCalibrating(true);
            }}
          >
            {tr('Rimisura il mio tocco')}
          </button>
        </div>
      </section>
    </>
  );
}
