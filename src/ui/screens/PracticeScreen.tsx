import { useMemo, useRef, useState } from 'react';
import { suggestNext } from '../../adaptive/rules';
import type { Suggestion } from '../../adaptive/rules';
import type { LibraryPiece } from '../../content/packs';
import type { AttemptResult } from '../../engine/types';
import { hasSequenceIssues } from '../../music/model';
import type { Hand, HandSource } from '../../music/model';
import { keyName, midiLabel } from '../../music/pitch';
import { checkRange } from '../../music/range';
import { transposeLabel, transposeScore, withHandAssignment } from '../../music/transpose';
import type { PieceProgress } from '../../storage/types';
import { PracticePlayer } from '../components/PracticePlayer';
import type { PlayerInitial } from '../components/PracticePlayer';
import { levelLabel, tone } from '../labels';
import { useApp } from '../state';

const HAND_SOURCE_TEXT: Record<HandSource, string> = {
  explicit: 'indicata dal brano',
  staff: 'dedotta dall’ordine dei pentagrammi',
  clef: 'dedotta dalla chiave',
  user: 'scelta da te',
  unknown: 'non determinabile dal file',
};

interface Props {
  pieceId: string;
  preset?: Suggestion['action'];
}

export function PracticeScreen({ pieceId, preset }: Props) {
  const { library, navigate } = useApp();
  const piece = library.find((p) => p.id === pieceId);
  if (!piece) {
    return (
      <div className="stack">
        <h1>Brano non trovato</h1>
        <p className="muted">Il brano potrebbe essere stato eliminato o appartenere a un altro profilo.</p>
        <button type="button" className="btn" onClick={() => navigate({ name: 'library' })}>
          Torna alla libreria
        </button>
      </div>
    );
  }
  return <PracticeBody key={piece.id} piece={piece} preset={preset} />;
}

function PracticeBody({ piece, preset }: { piece: LibraryPiece; preset?: Suggestion['action'] }) {
  const { profile, pieceProgress, attempts, instrument, range, recordAttempt, savePieceProgress, updateProfile, navigate } =
    useApp();

  const progress = pieceProgress.find((p) => p.pieceId === piece.id) ?? null;
  const progressRef = useRef<PieceProgress | null>(progress);
  progressRef.current = progress ?? progressRef.current;

  const [sequenceConfirmed, setSequenceConfirmed] = useState(false);
  // Le impostazioni di partenza si leggono una sola volta: i salvataggi successivi non devono riavviare il lettore.
  const [initial] = useState<PlayerInitial>(() => ({
    mode: preset?.mode ?? progress?.lastMode ?? 'wait',
    view: preset?.view,
    hands: preset?.hands ?? progress?.lastHands ?? undefined,
    bpm: preset?.bpm ?? progress?.lastBpm ?? undefined,
    loop: preset?.loop ?? null,
  }));

  const instrumentKey = instrument?.id ?? 'default';
  const transposition = progress?.transpositions[instrumentKey] ?? 0;
  const handOverrides = progress?.handOverrides ?? null;
  const overridesKey = JSON.stringify(handOverrides);

  const baseScore = useMemo(
    () => (handOverrides ? withHandAssignment(piece.score, handOverrides) : piece.score),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [piece.score, overridesKey],
  );
  /** Unica versione del brano usata da spartito, tasti, anteprima e valutazione. */
  const score = useMemo(() => transposeScore(baseScore, transposition), [baseScore, transposition]);

  const check = useMemo(() => checkRange(score, range), [score, range]);
  const fitsRight = useMemo(() => checkRange(score, range, 'R').fits, [score, range]);
  const fitsLeft = useMemo(() => checkRange(score, range, 'L').fits, [score, range]);

  if (!profile) return null;
  const naming = profile.naming;
  const t = tone(profile.ageBand);
  const favorite = profile.favorites.includes(piece.id);

  const currentProgress = (): PieceProgress =>
    progressRef.current ?? {
      profileId: profile.id,
      pieceId: piece.id,
      attempts: 0,
      completedWait: false,
      completedTimed: false,
      bestCorrectRatio: null,
      lastBpm: null,
      lastHands: null,
      lastMode: null,
      lastView: null,
      transpositions: {},
      handOverrides: null,
      lastPlayedAt: Date.now(),
    };

  const save = (patch: Partial<PieceProgress>) => {
    const next: PieceProgress = { ...currentProgress(), ...patch };
    progressRef.current = next;
    void savePieceProgress(next);
  };

  const setTransposition = (semitones: number) => {
    const transpositions = { ...currentProgress().transpositions };
    if (semitones === 0) delete transpositions[instrumentKey];
    else transpositions[instrumentKey] = semitones;
    save({ transpositions });
  };

  const setHand = (staff: number, hand: Hand) => {
    const map: Record<number, Hand> = {};
    for (const s of score.staves) if (s.hand === 'R' || s.hand === 'L') map[s.staff] = s.hand;
    map[staff] = hand;
    save({ handOverrides: map });
  };

  const onResult = (r: AttemptResult) => {
    void recordAttempt('piece', piece.id, piece.title, r);
    const base = currentProgress();
    const whole = r.completed && r.loop === null && (r.hands === 'both' || !piece.twoHands);
    const ratio = r.expectedNotes > 0 ? r.correctNotes / r.expectedNotes : null;
    const best =
      r.mode === 'timed' && whole && ratio !== null
        ? Math.max(base.bestCorrectRatio ?? 0, ratio)
        : base.bestCorrectRatio;
    save({
      attempts: base.attempts + 1,
      completedWait: base.completedWait || (r.mode === 'wait' && whole),
      completedTimed: base.completedTimed || (r.mode === 'timed' && whole),
      bestCorrectRatio: best,
      lastBpm: r.bpm,
      lastHands: r.hands,
      lastMode: r.mode,
      lastView: r.view,
      lastPlayedAt: Date.now(),
    });
  };

  const suggestionsFor = (r: AttemptResult): Suggestion[] => {
    const earlier = attempts
      .filter((a) => a.targetKind === 'piece' && a.targetId === piece.id)
      .map((a) => a.result)
      .filter((x) => x !== r);
    return suggestNext([r, ...earlier], { twoHands: piece.twoHands, targetBpm: score.tempoBpm });
  };

  const sequenceIssues = score.issues.filter((i) => i.severity === 'sequence');
  const otherIssues = score.issues.filter((i) => i.severity !== 'sequence');
  const needsConfirmation = hasSequenceIssues(score) && !sequenceConfirmed;
  const handsCorrectable = score.staves.some((s) => s.handSource !== 'explicit');
  const rangeText = `da ${midiLabel(range.lowest, naming)} a ${midiLabel(range.highest, naming)}`;

  return (
    <div className="stack">
      <div className="spread">
        <div>
          <h1>{piece.title}</h1>
          <p className="small muted">{piece.author}</p>
        </div>
        <div className="row">
          <button
            type="button"
            className="fav"
            aria-pressed={favorite}
            onClick={() =>
              void updateProfile({
                favorites: favorite ? profile.favorites.filter((f) => f !== piece.id) : [...profile.favorites, piece.id],
              })
            }
          >
            {favorite ? '★ Preferito' : '☆ Preferito'}
          </button>
          <button type="button" className="btn ghost" onClick={() => navigate({ name: 'library' })}>
            Libreria
          </button>
        </div>
      </div>

      <div className="row">
        <span className="chip">{levelLabel(piece.level)}</span>
        <span className="chip">{piece.twoHands ? 'Due mani' : 'Una mano'}</span>
        <span className="chip">
          {score.measures.length} battute · ♩ = {score.tempoBpm}
        </span>
        {score.key.reliable && <span className="chip">Tonalità: {keyName(score.key, naming)}</span>}
        {piece.format === 'midi' && <span className="chip">MIDI · solo tastiera guidata</span>}
        {check.fits ? (
          <span className="badge ok">✓ Suonabile sul tuo strumento</span>
        ) : (
          <span className="badge warn">! Richiede tasti fuori estensione</span>
        )}
      </div>

      {transposition !== 0 && (
        <div className="banner info" role="status">
          <p>
            <b>Versione trasposta: {transposeLabel(transposition)}.</b> Spartito, tasti illuminati, anteprima e
            valutazione usano tutti questa stessa versione
            {instrument ? `, scelta per «${instrument.name}»` : ''}.
          </p>
          <button type="button" className="btn" onClick={() => setTransposition(0)}>
            Torna alla versione originale
          </button>
        </div>
      )}

      {!check.fits && (
        <div className="banner warn" role="status">
          <p>
            <b>Questo brano richiede tasti fuori dall’estensione del tuo strumento.</b>{' '}
            {check.pieceLow !== null && check.pieceHigh !== null
              ? `Il brano va da ${midiLabel(check.pieceLow, naming)} a ${midiLabel(check.pieceHigh, naming)}; `
              : ''}
            lo strumento configurato va {rangeText}. Note fuori estensione: {check.outOfRangeNotes}.
          </p>
          {check.suggestion !== null ? (
            <>
              <p>
                Una trasposizione ({transposeLabel(transposition + check.suggestion)}) lo farebbe rientrare tutto. Non la
                applichiamo da soli: se accetti, spartito, tasti, anteprima e valutazione useranno la versione trasposta.
              </p>
              <button
                type="button"
                className="btn primary"
                onClick={() => setTransposition(transposition + (check.suggestion ?? 0))}
              >
                Applica la trasposizione
              </button>
            </>
          ) : (
            <p>
              Nessuna trasposizione lo fa rientrare per intero.{' '}
              {piece.twoHands && (fitsRight || fitsLeft)
                ? `La sola mano ${fitsRight ? 'destra' : 'sinistra'} rientra nell’estensione: puoi esercitarti a mani separate.`
                : 'Puoi esercitarti in loop sulle battute che rientrano, oppure usare la tastiera virtuale.'}
            </p>
          )}
        </div>
      )}

      {handsCorrectable && (
        <details>
          <summary>Mani: controlla l’assegnazione</summary>
          <p className="small">
            Il file non dichiara quale mano suona ogni pentagramma: l’app ha fatto un’ipotesi, che puoi correggere. Serve
            per esercitarti a mani separate.
          </p>
          {score.staves.map((s) => (
            <label className="field" key={`${s.partIndex}-${s.staff}`}>
              <span>
                Pentagramma {s.staff} ({HAND_SOURCE_TEXT[s.handSource]})
              </span>
              <select
                className="inline"
                value={s.hand ?? ''}
                onChange={(e) => setHand(s.staff, e.target.value as Hand)}
              >
                {s.hand !== 'R' && s.hand !== 'L' && (
                  <option value="" disabled>
                    Scegli la mano
                  </option>
                )}
                <option value="R">Mano destra</option>
                <option value="L">Mano sinistra</option>
              </select>
            </label>
          ))}
        </details>
      )}

      {otherIssues.length > 0 && (
        <details>
          <summary>Note su questo file ({otherIssues.length})</summary>
          <ul className="small">
            {otherIssues.map((issue) => (
              <li key={issue.code}>{issue.message}</li>
            ))}
          </ul>
        </details>
      )}

      {needsConfirmation ? (
        <section className="banner warn" aria-labelledby="seq-title">
          <h2 id="seq-title">Prima di iniziare: l’ordine di esecuzione</h2>
          <p>
            Questo file contiene indicazioni che cambiano l’ordine in cui si suonano le battute e che l’app non segue
            ancora:
          </p>
          <ul>
            {sequenceIssues.map((issue) => (
              <li key={issue.code}>{issue.message}</li>
            ))}
          </ul>
          <p>
            Se continui, ti eserciterai sulle battute <b>nell’ordine in cui sono scritte, una volta sola</b>. Il
            risultato non corrisponderà all’esecuzione completa del brano.
          </p>
          <div className="row">
            <button type="button" className="btn primary" onClick={() => setSequenceConfirmed(true)}>
              Ho capito, esercitati sulle battute scritte
            </button>
            <button type="button" className="btn ghost" onClick={() => navigate({ name: 'library' })}>
              Torna alla libreria
            </button>
          </div>
        </section>
      ) : (
        <PracticePlayer
          score={score}
          title={piece.title}
          initial={initial}
          allowScore={piece.format !== 'midi'}
          persistPrefs
          suggestionsFor={suggestionsFor}
          onResult={onResult}
          footer={<p className="small muted">{t.noPenalty}</p>}
        />
      )}

      <details>
        <summary>Fonte e licenza</summary>
        <p className="small">
          <b>Fonte:</b> {piece.source}
        </p>
        <p className="small">
          <b>Licenza:</b> {piece.license}
        </p>
        <p className="small">
          <b>Arrangiamento:</b> {piece.arrangement}
        </p>
      </details>
    </div>
  );
}
