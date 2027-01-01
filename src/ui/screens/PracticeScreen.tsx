import { useMemo, useRef, useState } from 'react';
import { suggestNext } from '../../adaptive/rules';
import type { Suggestion } from '../../adaptive/rules';
import type { LibraryPiece } from '../../content/packs';
import type { AttemptResult } from '../../engine/types';
import { hasSequenceIssues } from '../../music/model';
import type { Hand, HandSource } from '../../music/model';
import { keyName, midiLabel } from '../../music/pitch';
import { slowBpm } from '../../training/study';
import { AIDS, nextAid } from '../../training/aids';
import { addMistakes } from '../../training/review';
import { adapted } from '../../instruments/fit';
import { FitNote } from '../components/FitPlayer';
import { checkRange } from '../../music/range';
import { transposeLabel, transposeScore, withHandAssignment } from '../../music/transpose';
import type { PieceProgress } from '../../storage/types';
import { PracticePlayer } from '../components/PracticePlayer';
import type { PlayerInitial } from '../components/PracticePlayer';
import { levelLabel, tone } from '../labels';
import { useApp } from '../state';
import { tr } from '../../i18n';
import { rich } from '../../i18n/rich';

const HAND_SOURCE_TEXT: Record<HandSource, string> = {
  explicit: tr('indicata dal brano'),
  staff: tr('dedotta dall’ordine dei pentagrammi'),
  clef: tr('dedotta dalla chiave'),
  user: tr('scelta da te'),
  unknown: tr('non determinabile dal file'),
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
        <h1>{tr('Brano non trovato')}</h1>
        <p className="muted">{tr('Il brano potrebbe essere stato eliminato o appartenere a un altro profilo.')}</p>
        <button type="button" className="btn" onClick={() => navigate({ name: 'library' })}>
          {tr('Torna alla libreria')}
        </button>
      </div>
    );
  }
  return <PracticeBody key={piece.id} piece={piece} preset={preset} />;
}

function PracticeBody({ piece, preset }: { piece: LibraryPiece; preset?: Suggestion['action'] }) {
  const { profile, pieceProgress, attempts, instrument, range, recordAttempt, savePieceProgress, updateProfile, completeDaily, navigate } =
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
    aid: preset?.aid,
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

  /** Suonarlo nelle ottave che ci sono, senza cambiare tonalità: lo sceglie l'allievo. */
  const [fold, setFold] = useState(false);
  const onKeys = useMemo(() => (fold ? adapted(score, range) : null), [fold, score, range]);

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
    if (!preset?.slow) completeDaily('fun', piece.id);
    else if (r.completed && r.bpm <= slowBpm(score) + 10) completeDaily('slow', piece.id);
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
      lastBpm: preset?.slow ? base.lastBpm : r.bpm,
      lastHands: r.hands,
      lastMode: r.mode,
      lastView: r.view,
      lastPlayedAt: Date.now(),
      // I passaggi sbagliati tornano nel ripasso dei prossimi giorni.
      reviews: addMistakes(base.reviews ?? [], r, Date.now()),
    });
  };

  const suggestionsFor = (r: AttemptResult): Suggestion[] => {
    const earlier = attempts
      .filter((a) => a.targetKind === 'piece' && a.targetId === piece.id)
      .map((a) => a.result)
      .filter((x) => x !== r);
    const list = suggestNext([r, ...earlier], { twoHands: piece.twoHands, targetBpm: score.tempoBpm });
    const aid = nextAid([r, ...earlier]);
    if (!aid || (aid.level > 1 && !score.notated && score.origin === 'midi')) return list;
    const easier = aid.level < (r.aid ?? 0);
    // Prima di togliere gli ultimi aiuti si passa ad «A tempo»; un passaggio debole viene prima di tutto.
    if (easier ? list[0]?.kind === 'loop' : r.mode === 'wait' && aid.level > 1 && list.length > 0) return list;
    return [
      { kind: 'aid', title: easier ? tr('Riprendi un aiuto: «{0}»', AIDS[aid.level].label) : tr('Prova con meno aiuti: «{0}»', AIDS[aid.level].label), reason: aid.reason, action: { aid: aid.level } },
      ...list,
    ];
  };

  const sequenceIssues = score.issues.filter((i) => i.severity === 'sequence');
  const otherIssues = score.issues.filter((i) => i.severity !== 'sequence');
  const needsConfirmation = hasSequenceIssues(score) && !sequenceConfirmed;
  const handsCorrectable = score.staves.some((s) => s.handSource !== 'explicit');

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
            {favorite ? tr('★ Preferito') : tr('☆ Preferito')}
          </button>
          <button type="button" className="btn" onClick={() => navigate({ name: 'learn', pieceId: piece.id })}>
            {tr('Impara a pezzi')}
          </button>
          <button type="button" className="btn" onClick={() => navigate({ name: 'train', tab: 'accompany', pieceId: piece.id })}>
            {tr('Accompagna')}
          </button>
          <button type="button" className="btn ghost" onClick={() => navigate({ name: 'library' })}>
            {tr('Libreria')}
          </button>
        </div>
      </div>

      <div className="row">
        <span className="chip">{levelLabel(piece.level)}</span>
        <span className="chip">{piece.twoHands ? tr('Due mani') : tr('Una mano')}</span>
        <span className="chip">{tr('{0} battute · ♩ = {1}', score.measures.length, score.tempoBpm)}</span>
        {score.key.reliable && <span className="chip">{tr('Tonalità: {0}', keyName(score.key, naming))}</span>}
        {piece.format !== 'musicxml' && (
          <span className="chip">{tr('{0} · spartito trascritto', piece.format === 'midi' ? tr('MIDI') : tr('Audio'))}</span>
        )}
        {check.fits ? (
          <span className="badge ok">{tr('✓ Suonabile sul tuo strumento')}</span>
        ) : (
          <span className="badge warn">{tr('! Richiede tasti fuori estensione')}</span>
        )}
      </div>

      {transposition !== 0 && (
        <div className="banner info" role="status">
          <p>
            <b>{tr('Versione trasposta: {0}.', transposeLabel(transposition))}</b>{' '}
            {instrument
              ? tr('Spartito, tasti illuminati, anteprima e valutazione usano tutti questa stessa versione, scelta per «{0}».', instrument.name)
              : tr('Spartito, tasti illuminati, anteprima e valutazione usano tutti questa stessa versione.')}
          </p>
          <button type="button" className="btn" onClick={() => setTransposition(0)}>
            {tr('Torna alla versione originale')}
          </button>
        </div>
      )}

      {onKeys && onKeys.fit.kind !== 'whole' && (
        <div className="spread">
          <FitNote fit={onKeys.fit} />
          <button type="button" className="btn small" onClick={() => setFold(false)}>{tr('Torna alla versione originale')}</button>
        </div>
      )}
      {!check.fits && !fold && (
        <div className="banner warn" role="status">
          <p>
            <b>{tr('Questo brano richiede tasti fuori dall’estensione del tuo strumento.')}</b>{' '}
            {check.pieceLow !== null && check.pieceHigh !== null
              ? tr('Il brano va da {0} a {1}; lo strumento configurato va da {2} a {3}.', midiLabel(check.pieceLow, naming), midiLabel(check.pieceHigh, naming), midiLabel(range.lowest, naming), midiLabel(range.highest, naming))
              : tr('Lo strumento configurato va da {0} a {1}.', midiLabel(range.lowest, naming), midiLabel(range.highest, naming))}{' '}
            {tr('Note fuori estensione: {0}.', check.outOfRangeNotes)}
          </p>
          {check.suggestion !== null ? (
            <>
              <p>{tr('Una trasposizione ({0}) lo farebbe rientrare tutto. Non la applichiamo da soli: se accetti, spartito, tasti, anteprima e valutazione useranno la versione trasposta.', transposeLabel(transposition + check.suggestion))}</p>
              <button
                type="button"
                className="btn primary"
                onClick={() => setTransposition(transposition + (check.suggestion ?? 0))}
              >
                {tr('Applica la trasposizione')}
              </button>
            </>
          ) : (
            <p>{tr('Nessuna trasposizione lo fa rientrare per intero. {0}', piece.twoHands && (fitsRight || fitsLeft)
                ? fitsRight
                  ? tr('La sola mano destra rientra nell’estensione: puoi esercitarti a mani separate.')
                  : tr('La sola mano sinistra rientra nell’estensione: puoi esercitarti a mani separate.')
                : tr('Puoi esercitarti in loop sulle battute che rientrano, oppure usare la tastiera virtuale.'))}</p>
          )}
          <p>{tr('Oppure tieni la tonalità e suona le note che mancano in un’altra ottava: lo spartito resta com’è scritto.')}</p>
          <button type="button" className="btn" onClick={() => setFold(true)}>{tr('Adatta ai miei tasti')}</button>
        </div>
      )}

      {handsCorrectable && (
        <details>
          <summary>{tr('Mani: controlla l’assegnazione')}</summary>
          <p className="small">
            {tr('Il file non dichiara quale mano suona ogni pentagramma: l’app ha fatto un’ipotesi, che puoi correggere. Serve per esercitarti a mani separate.')}
          </p>
          {score.staves.map((s) => (
            <label className="field" key={`${s.partIndex}-${s.staff}`}>
              <span>{tr('Pentagramma {0} ({1})', s.staff, HAND_SOURCE_TEXT[s.handSource])}</span>
              <select
                className="inline"
                value={s.hand ?? ''}
                onChange={(e) => setHand(s.staff, e.target.value as Hand)}
              >
                {s.hand !== 'R' && s.hand !== 'L' && (
                  <option value="" disabled>
                    {tr('Scegli la mano')}
                  </option>
                )}
                <option value="R">{tr('Mano destra')}</option>
                <option value="L">{tr('Mano sinistra')}</option>
              </select>
            </label>
          ))}
        </details>
      )}

      {otherIssues.length > 0 && (
        <details>
          <summary>{tr('Note su questo file ({0})', otherIssues.length)}</summary>
          <ul className="small">
            {otherIssues.map((issue) => (
              <li key={issue.code}>{issue.message}</li>
            ))}
          </ul>
        </details>
      )}

      {needsConfirmation ? (
        <section className="banner warn" aria-labelledby="seq-title">
          <h2 id="seq-title">{tr('Prima di iniziare: l’ordine di esecuzione')}</h2>
          <p>
            {tr('Questo file contiene indicazioni che cambiano l’ordine in cui si suonano le battute e che l’app non segue ancora:')}
          </p>
          <ul>
            {sequenceIssues.map((issue) => (
              <li key={issue.code}>{issue.message}</li>
            ))}
          </ul>
          <p>
            {rich('Se continui, ti eserciterai sulle battute {0}. Il risultato non corrisponderà all’esecuzione completa del brano.', <b>{tr('nell’ordine in cui sono scritte, una volta sola')}</b>)}
          </p>
          <div className="row">
            <button type="button" className="btn primary" onClick={() => setSequenceConfirmed(true)}>
              {tr('Ho capito, esercitati sulle battute scritte')}
            </button>
            <button type="button" className="btn ghost" onClick={() => navigate({ name: 'library' })}>
              {tr('Torna alla libreria')}
            </button>
          </div>
        </section>
      ) : (
        <PracticePlayer
          key={fold ? 'fold' : 'all'}
          score={onKeys?.play ?? score}
          written={onKeys?.written}
          title={piece.title}
          pieceId={piece.id}
          initial={initial}
          persistPrefs
          suggestionsFor={suggestionsFor}
          onResult={onResult}
          footer={<p className="small muted">{t.noPenalty}</p>}
        />
      )}

      <details>
        <summary>{tr('Fonte e licenza')}</summary>
        <p className="small">
          <b>{tr('Fonte:')}</b> {piece.source}
        </p>
        <p className="small">
          <b>{tr('Licenza:')}</b> {piece.license}
        </p>
        <p className="small">
          <b>{tr('Arrangiamento:')}</b> {piece.arrangement}
        </p>
      </details>
    </div>
  );
}
