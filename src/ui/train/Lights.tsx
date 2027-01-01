import { useRef, useState, useSyncExternalStore } from 'react';
import { PracticePlayer } from '../components/PracticePlayer';
import { ALL_LIGHTS, LIGHT_UNITS, lightsPassed, lightStars, nextLight, type LightExercise, type LightOutcome, type LightStars } from '../../training/lights';
import { useApp } from '../state';
import { BeatPlay, DrillPlay } from './LightPlay';
import { tr } from '../../i18n';

const starText = (n: number) => `${'★'.repeat(n)}${'☆'.repeat(3 - n)}`;

/** Sul telefono l'elenco delle tappe sta sopra la lezione: si porta a vista ciò che serve adesso. */
const bring = (el: HTMLElement | null) => {
  if (window.matchMedia('(max-width: 800px)').matches) el?.scrollIntoView({ block: 'start' });
};

/** Percorso con le luci: otto tappe in cui la striscia aiuta sempre meno. */
export function Lights() {
  const { profile, library, leds, ledClient, hears, updateTraining, completeDaily, recordAttempt, navigate } = useApp();
  const strip = useSyncExternalStore(ledClient.subscribe, ledClient.getState);
  const progress = profile?.training?.lights;
  const [id, setId] = useState(() => (nextLight(progress) ?? ALL_LIGHTS[0]).id);
  /** Numero della prova in corso; null finché non si preme «Inizia». */
  const [run, setRun] = useState<number | null>(null);
  const [result, setResult] = useState<{ stars: LightStars; outcome: LightOutcome; lean: number | null } | null>(null);
  const helps = useRef(0);
  const lesson = useRef<HTMLDivElement | null>(null);
  const heading = useRef<HTMLHeadingElement | null>(null);

  if (!profile) return null;
  const unit = LIGHT_UNITS.find((u) => u.exercises.some((e) => e.id === id)) ?? LIGHT_UNITS[0];
  const exercise = unit.exercises.find((e) => e.id === id) ?? unit.exercises[0];
  const after = ALL_LIGHTS[ALL_LIGHTS.findIndex((e) => e.id === exercise.id) + 1];
  const unitDone = (u: (typeof LIGHT_UNITS)[number]) => u.exercises.every((e) => (progress?.[e.id] ?? 0) >= 2);

  const open = (e: LightExercise) => {
    setId(e.id);
    setRun(null);
    setResult(null);
    bring(lesson.current);
  };
  const start = () => {
    helps.current = 0;
    setResult(null);
    setRun(Date.now());
    bring(heading.current);
  };
  const finish = (outcome: LightOutcome, lean: number | null = null, keepOpen = false) => {
    const stars = lightStars(outcome);
    setResult({ stars, outcome, lean });
    if (!keepOpen) setRun(null);
    void updateTraining({ lights: { ...profile.training?.lights, [exercise.id]: Math.max(progress?.[exercise.id] ?? 0, stars) } });
    if (stars >= 2) completeDaily('lights');
  };

  const piece = exercise.kind === 'piece' ? library.find((p) => p.id === exercise.pieceId) : undefined;
  const sure = exercise.kind === 'beat' ? tr('{0} note a tempo su {1}', result?.outcome.alone ?? 0, result?.outcome.asked ?? 0) : exercise.kind === 'drill' && exercise.mode === 'on' ? tr('{0} al primo colpo su {1}', result?.outcome.alone ?? 0, result?.outcome.asked ?? 0) : tr('{0} senza aiuto su {1}', result?.outcome.alone ?? 0, result?.outcome.asked ?? 0);

  return (
    <div className="learn">
      <nav aria-label={tr('Tappe')} className="learn-path">
        <p className="small muted">{tr('Riusciti: {0} su {1}', lightsPassed(progress), ALL_LIGHTS.length)}</p>
        {LIGHT_UNITS.map((u, i) => (
          <details key={`${u.id}${u.id === unit.id ? '+' : ''}`} open={u.id === unit.id}>
            <summary>
              {i + 1}. {u.title}
              {unitDone(u) && <span className="learn-ok"> ✓</span>}
            </summary>
            <ul>
              {u.exercises.map((e) => {
                const s = progress?.[e.id] ?? 0;
                return (
                  <li key={e.id}>
                    <button type="button" aria-current={e.id === exercise.id ? 'step' : undefined} onClick={() => open(e)}>
                      <span className="light-name">{e.title}</span>
                      {s > 0 && <span role="img" aria-label={tr('{0} stelle su 3', s)}>{starText(s)}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </details>
        ))}
      </nav>

      <div className="stack light-lesson" ref={lesson}>
        {leds.enabled && strip.status === 'error' ? (
          <div className="banner warn">
            <p>{tr('La striscia LED non risponde: le luci si vedono sullo schermo, sopra i tasti.')}</p>
          </div>
        ) : !leds.enabled ? (
          <div className="banner info">
            <p>{tr('Le luci si vedono qui, sopra i tasti. Con la striscia LED montata sulla tastiera si accendono sopra i tasti veri.')}</p>
            <button type="button" className="btn small" onClick={() => navigate({ name: 'settings' })}>{tr('Collega la striscia')}</button>
          </div>
        ) : null}

        <section aria-labelledby="light-unit">
          <h2 id="light-unit">{unit.title}</h2>
          <p>{unit.text}</p>
          <p className="light-role">
            <b>{tr('Che cosa fa la luce')}</b> {unit.light}
          </p>
        </section>

        <section aria-labelledby="light-ex">
          <h3 id="light-ex" ref={heading}>{exercise.title}</h3>
          <p>{exercise.goal}</p>

          {result && (
            <div className={`banner ${result.stars >= 2 ? 'ok' : 'info'}`} role="status">
              <p>
                <span className="light-stars" role="img" aria-label={tr('{0} stelle su 3', result.stars)}>{starText(result.stars)}</span> {sure}.{' '}
                {result.lean !== null && Math.abs(result.lean) > 50 && (result.lean < 0 ? tr('Tendi ad anticipare: aspetta che le luci si tocchino.') : tr('Tendi ad arrivare tardi: muovi il dito mentre le luci si avvicinano.'))}{' '}
                {result.stars === 1 && tr('Rifallo: la prossima tappa dà per scontato questo.')}
              </p>
              <div className="row">
                {after && result.stars >= 2 && (
                  <button type="button" className="btn primary" onClick={() => open(after)}>{tr('Avanti: {0}', after.title)}</button>
                )}
                {exercise.kind !== 'piece' && (
                  <button type="button" className={`btn${result.stars === 1 ? ' primary' : ''}`} onClick={start}>{tr('Rifai')}</button>
                )}
                {!after && result.stars >= 2 && (
                  <button type="button" className="btn primary" onClick={() => navigate({ name: 'library' })}>{tr('Scegli un altro brano')}</button>
                )}
              </div>
              {!after && result.stars >= 2 && <p>{tr('Hai suonato senza luci: è il traguardo di tutto il percorso.')}</p>}
            </div>
          )}

          {exercise.kind === 'piece' ? (
            piece ? (
              <PracticePlayer
                key={exercise.id}
                score={piece.score}
                title={piece.title}
                pieceId={piece.id}
                lockMode
                initial={{ mode: 'wait', view: 'both', hands: exercise.hands, aid: exercise.lights === 'none' ? 3 : 2, lights: exercise.lights }}
                onLightHelp={() => helps.current++}
                onResult={(r) => {
                  void recordAttempt('training', `lights:${exercise.id}`, `${piece.title}: ${exercise.title}`, r);
                  const helped = helps.current;
                  helps.current = 0;
                  if (!r.completed || r.loop !== null || r.expectedNotes === 0 || r.hands !== exercise.hands) return;
                  finish({ asked: r.expectedNotes, alone: Math.max(0, r.expectedNotes - r.wrongNotes - helped) }, null, true);
                }}
              />
            ) : (
              <p>{tr('Brano non trovato')}</p>
            )
          ) : run === null ? (
            !result && (
              <button type="button" className="btn primary" onClick={start}>{tr('Inizia')}</button>
            )
          ) : exercise.kind === 'beat' ? (
            <BeatPlay key={run} exercise={exercise} onDone={(o, lean) => finish(o, lean)} />
          ) : (
            <DrillPlay key={run} exercise={exercise} onDone={(o) => finish(o)} />
          )}
          {!hears && run !== null && <p className="small muted">{tr('Senza tastiera collegata puoi toccare i tasti sullo schermo, ma le dita imparano solo su quelli veri.')}</p>}
        </section>
      </div>
    </div>
  );
}

/** Invito al percorso, nella pagina delle lezioni. */
export function LightsCard() {
  const { profile, leds, navigate } = useApp();
  const progress = profile?.training?.lights;
  const next = nextLight(progress);
  const done = lightsPassed(progress);
  return (
    <section className="card" aria-labelledby="lights-card">
      <div className="spread">
        <h2 id="lights-card">{tr('Percorso con le luci')}</h2>
        {done > 0 && <span className="badge info">{tr('{0} di {1}', done, ALL_LIGHTS.length)}</span>}
      </div>
      <p>
        {leds.enabled
          ? tr('Lezioni con la striscia LED: prima la luce ti indica il tasto, poi arriva sempre più tardi, alla fine suoni senza.')
          : tr('Lezioni con le luci sopra i tasti, sulla striscia LED o sullo schermo: prima indicano il tasto, poi arrivano sempre più tardi, alla fine suoni senza.')}
      </p>
      <button type="button" className="btn" onClick={() => navigate({ name: 'train', tab: 'lights' })}>
        {done === 0 ? tr('Apri il percorso') : next ? tr('Continua: {0}', next.title) : tr('Ripassa')}
      </button>
    </section>
  );
}
