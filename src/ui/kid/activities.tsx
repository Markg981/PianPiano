import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { previewEvents } from '../../audio/synth';
import type { LibraryPiece } from '../../content/packs';
import { foldToKidRange, type FindRound, type KidLabels } from '../../course/journey';
import { midiName } from '../../music/pitch';
import { buildSteps } from '../../music/timeline';
import { RhythmGame } from '../train/RhythmGame';
import { useApp } from '../state';
import { useMicAccept } from '../useMicHints';
import { KID_HIGH, KID_LOW, KidKeyboard, NOTE_COLORS } from './KidKeyboard';
import { Bubble, ClefShape, useNoteOn } from './parts';
import { localeInfo, tr } from '../../i18n';

/** Esito di un gioco: quante volte si è sbagliato su quante richieste. */
export interface Outcome {
  misses: number;
  rounds: number;
}
type Done = (outcome: Outcome) => void;

const CHEERS = [tr('Sì!'), tr('Giusto!'), tr('Bravo!'), tr('Proprio lui!'), tr('Esatto!')];
const KID_KEYS = Array.from({ length: KID_HIGH - KID_LOW + 1 }, (_, i) => KID_LOW + i);
const pc = (midi: number) => ((midi % 12) + 12) % 12;
const any = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

function accepts(round: FindRound, midi: number): boolean {
  if (round.zone === 'low') return midi <= 64;
  if (round.zone === 'high') return midi >= 67;
  return (round.pcs ?? []).includes(pc(midi));
}

/** Chiama `fn` una volta dopo `ms`, se `when` è vero; si annulla da solo. */
function useAfter(when: boolean, ms: number, fn: () => void): void {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!when) return;
    const id = window.setTimeout(() => ref.current(), ms);
    return () => window.clearTimeout(id);
  }, [when, ms]);
}

/* ---- suona come vuoi ---- */

export function FreeActivity({ presses, say, onDone }: { presses: number; say: string; onDone: Done }) {
  const [n, setN] = useState(0);
  useNoteOn(() => setN((x) => Math.min(presses, x + 1)));
  useAfter(n >= presses, 700, () => onDone({ misses: 0, rounds: presses }));
  return (
    <div className="kid-game">
      <Bubble small text={n >= presses ? tr('Che bella musica!') : say} mood={n > 0 ? 'happy' : 'idle'} />
      <div className="kid-balls" role="img" aria-label={tr('{0} tasti su {1}', n, presses)}>
        {Array.from({ length: presses }, (_, i) => (
          <i key={i} className={i < n ? 'on' : undefined} style={{ background: Object.values(NOTE_COLORS)[i % 7] }} />
        ))}
      </div>
      <KidKeyboard lit={[]} />
    </div>
  );
}

/* ---- trova il tasto ---- */

export function FindActivity({ rounds, intro, labels, onDone }: { rounds: FindRound[]; intro?: string; labels?: KidLabels; onDone: Done }) {
  const [i, setI] = useState(0);
  const [local, setLocal] = useState(0);
  const [ok, setOk] = useState(false);
  const [wrong, setWrong] = useState<number | null>(null);
  const misses = useRef(0);
  const round = rounds[i];
  // Dal microfono: se la richiesta è una nota precisa, la si aspetta (in qualunque ottava).
  useMicAccept(!ok && !round.zone ? (m) => accepts(round, m) : null);

  useNoteOn((midi) => {
    if (ok) return;
    if (accepts(round, midi)) {
      setWrong(null);
      setOk(true);
      return;
    }
    misses.current++;
    setLocal((n) => n + 1);
    setWrong(midi >= KID_LOW && midi <= KID_HIGH ? midi : KID_LOW + pc(midi));
  });
  useAfter(ok, 1100, () => {
    if (i + 1 >= rounds.length) return onDone({ misses: misses.current, rounds: rounds.length });
    setI(i + 1);
    setLocal(0);
    setOk(false);
  });
  useAfter(wrong !== null, 500, () => setWrong(null));

  const hint = useMemo(() => (local >= 2 && !ok ? KID_KEYS.filter((m) => accepts(round, m)) : []), [local, ok, round]);
  const text = ok
    ? CHEERS[i % CHEERS.length]
    : local >= 2
      ? tr('{0} Guarda i tasti accesi.', round.say)
      : local === 1
        ? tr('Non è questo. {0}', round.say)
        : i === 0 && intro
          ? `${intro} ${round.say}`
          : round.say;
  return (
    <div className="kid-game">
      <Bubble small text={text} mood={ok ? 'happy' : local > 0 ? 'think' : 'idle'} />
      <Steps total={rounds.length} done={i + (ok ? 1 : 0)} />
      <KidKeyboard lit={hint} labels={labels} wrong={wrong} />
    </div>
  );
}

export function Steps({ total, done }: { total: number; done: number }) {
  return (
    <div className="kid-steps" role="img" aria-label={tr('{0} di {1}', done, total)}>
      {Array.from({ length: total }, (_, k) => (
        <i key={k} className={k < done ? 'on' : undefined} />
      ))}
    </div>
  );
}

/** Richieste «Trova il Re!» scelte a caso, senza ripetere due volte di fila la stessa nota. */
export function NamesActivity({ pool, rounds, intro, labels, onDone }: { pool: number[]; rounds: number; intro: string; labels?: KidLabels; onDone: Done }) {
  const { profile } = useApp();
  const naming = profile?.naming ?? localeInfo().naming;
  const [list] = useState(() => {
    const out: FindRound[] = [];
    let last = -1;
    for (let k = 0; k < rounds; k++) {
      // Le prime richieste passano da tutte le note, poi si mescola.
      let note = k < pool.length ? pool[k] : any(pool);
      while (note === last && pool.length > 1) note = any(pool);
      last = note;
      out.push({ say: tr('Trova il {0}!', midiName(60 + note, naming)), pcs: [note] });
    }
    return out;
  });
  return <FindActivity rounds={list} intro={intro} labels={labels} onDone={onDone} />;
}

/* ---- ascolta e ripeti ---- */

function phrase(pool: number[], size: number): number[] {
  const out: number[] = [];
  while (out.length < size) {
    const next = any(pool);
    if (pool.length > 1 && next === out[out.length - 1]) continue;
    out.push(next);
  }
  return out;
}

export function EchoActivity({ pool, length, wins, say, onDone }: { pool: number[]; length: [number, number]; wins: number; say: string; onDone: Done }) {
  const { synth } = useApp();
  const [notes, setNotes] = useState(() => phrase(pool, length[0]));
  const [turn, setTurn] = useState<'listen' | 'play' | 'won'>('listen');
  const [again, setAgain] = useState(0);
  const [at, setAt] = useState(0);
  const [lit, setLit] = useState<number[]>([]);
  const [won, setWon] = useState(0);
  const [text, setText] = useState(say);
  const [wrong, setWrong] = useState<number | null>(null);
  const misses = useRef(0);

  // Nomo suona: ogni nota accende il suo tasto.
  useEffect(() => {
    if (turn !== 'listen') return;
    const timers: number[] = [];
    synth.ensure();
    const start = again === 0 && won === 0 ? 2600 : 1500;
    notes.forEach((m, i) => {
      timers.push(window.setTimeout(() => { setLit([m]); synth.noteOn(m, 85); }, start + i * 800));
      timers.push(window.setTimeout(() => { setLit([]); synth.noteOff(m); }, start + 550 + i * 800));
    });
    timers.push(window.setTimeout(() => { setAt(0); setTurn('play'); setText(tr('Ora tocca a te!')); }, start + notes.length * 800));
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      notes.forEach((m) => synth.noteOff(m));
      setLit([]);
    };
  }, [turn, notes, again, won, synth]);

  useMicAccept(turn === 'play' && at < notes.length ? (m) => foldToKidRange(m) === notes[at] : null);
  useNoteOn((midi) => {
    if (turn !== 'play') return;
    if (foldToKidRange(midi) !== notes[at]) {
      misses.current++;
      setWrong(foldToKidRange(midi));
      setText(tr('Quasi! Riascoltiamo.'));
      setAgain((n) => n + 1);
      setTurn('listen');
      return;
    }
    if (at + 1 < notes.length) return setAt(at + 1);
    setAt(notes.length);
    setWon(won + 1);
    setText(CHEERS[won % CHEERS.length]);
    setTurn('won');
  });
  useAfter(wrong !== null, 500, () => setWrong(null));
  useAfter(turn === 'won', 1300, () => {
    if (won >= wins) return onDone({ misses: misses.current, rounds: wins });
    setNotes(phrase(pool, Math.min(length[1], length[0] + won)));
    setText(tr('Ascolta e guarda.'));
    setTurn('listen');
  });

  return (
    <div className="kid-game">
      <Bubble small text={text} mood={turn === 'won' ? 'happy' : turn === 'listen' ? 'think' : 'idle'} />
      <div className="kid-balls" aria-hidden="true">
        {notes.map((m, i) => (
          <i key={i} className={i < at ? 'on' : undefined} style={{ background: NOTE_COLORS[pc(m)] ?? '#6f676b' }} />
        ))}
      </div>
      <Steps total={wins} done={won} />
      <KidKeyboard lit={lit} wrong={wrong} />
    </div>
  );
}

/* ---- sale o scende ---- */

function Arrow({ up }: { up: boolean }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" focusable="false" style={up ? undefined : { transform: 'scaleY(-1)' }}>
      <path d="M8 38L36 12M36 12H19M36 12V29" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function UpDownActivity({ gaps, rounds, say, onDone }: { gaps: number[]; rounds: number; say: string; onDone: Done }) {
  const { synth } = useApp();
  const [i, setI] = useState(0);
  const [state, setState] = useState<'ask' | 'right' | 'wrong'>('ask');
  const [plays, setPlays] = useState(0);
  const misses = useRef(0);
  const pair = useMemo(() => {
    const gap = gaps[Math.min(i, gaps.length - 1)];
    const up = Math.random() < 0.5;
    const low = KID_LOW + Math.floor(Math.random() * (KID_HIGH - KID_LOW - gap + 1));
    return up ? [low, low + gap] : [low + gap, low];
  }, [i, gaps]);
  const up = pair[1] > pair[0];

  useEffect(() => {
    const id = window.setTimeout(
      () => {
        synth.ensure();
        synth.playNotes([
          { midi: pair[0], startSec: 0, durSec: 0.7 },
          { midi: pair[1], startSec: 0.9, durSec: 0.9 },
        ]);
      },
      i === 0 && plays === 0 ? 3000 : 900,
    );
    return () => window.clearTimeout(id);
  }, [pair, plays, i, synth]);
  useEffect(() => () => synth.stopPreview(), [synth]);

  const answer = (saysUp: boolean) => {
    if (state !== 'ask') return;
    if (saysUp === up) return setState('right');
    misses.current++;
    setState('wrong');
    setPlays((n) => n + 1);
  };
  useAfter(state !== 'ask', state === 'right' ? 1200 : 3200, () => {
    if (i + 1 >= rounds) return onDone({ misses: misses.current, rounds });
    setI(i + 1);
    setState('ask');
  });

  const text = state === 'right' ? (up ? tr('Sì, sale!') : tr('Sì, scende!')) : state === 'wrong' ? (up ? tr('Riascolta: sale.') : tr('Riascolta: scende.')) : i === 0 ? say : tr('E adesso: sale o scende?');
  return (
    <div className="kid-game">
      <Bubble small text={text} mood={state === 'right' ? 'happy' : 'think'}>
        <button type="button" className="kid-again" onClick={() => setPlays((n) => n + 1)}>
          {tr('Riascolta')}
        </button>
      </Bubble>
      <Steps total={rounds} done={i + (state === 'ask' ? 0 : 1)} />
      <div className="kid-choice">
        <button type="button" className={state !== 'ask' && up ? 'answer' : undefined} disabled={state !== 'ask'} onClick={() => answer(true)}>
          <Arrow up />
          {tr('Sale')}
        </button>
        <button type="button" className={state !== 'ask' && !up ? 'answer' : undefined} disabled={state !== 'ask'} onClick={() => answer(false)}>
          <Arrow up={false} />
          {tr('Scende')}
        </button>
      </div>
    </div>
  );
}

/* ---- ritmo ---- */

export function RhythmActivity({ level, wins, say, onDone }: { level: number; wins: number; say: string; onDone: Done }) {
  const [won, setWon] = useState(0);
  const [text, setText] = useState(say);
  const misses = useRef(0);
  const outcome = useCallback((ok: boolean) => {
    if (!ok) {
      misses.current++;
      setText(tr('Riproviamo: ascolta bene.'));
      return;
    }
    setText(tr('Che ritmo!'));
    setWon((n) => n + 1);
  }, []);
  useAfter(won >= wins, 1300, () => onDone({ misses: misses.current, rounds: wins }));
  return (
    <div className="kid-game">
      <Bubble small text={text} mood={won >= wins ? 'happy' : 'idle'} />
      <Steps total={wins} done={won} />
      <RhythmGame kid level={level} onOutcome={outcome} />
    </div>
  );
}

/* ---- i numeri delle dita ---- */

const FINGER_NAMES = [tr('pollice'), tr('indice'), tr('medio'), tr('anulare'), tr('mignolo')];
// Frasi intere, una per dito: l'articolo cambia da una lingua all'altra («le pouce», «l'index»…).
const FINGER_YES = [
  tr('Sì! Il pollice è il numero 1.'),
  tr('Sì! L’indice è il numero 2.'),
  tr('Sì! Il medio è il numero 3.'),
  tr('Sì! L’anulare è il numero 4.'),
  tr('Sì! Il mignolo è il numero 5.'),
];
/** Mano destra vista dall'alto: ogni dito ruota attorno alla sua base. La sinistra è lo specchio. */
const FINGER_SHAPES: Array<{ x: number; y: number; w: number; h: number; r: number }> = [
  { x: 78, y: 138, w: 38, h: 100, r: -54 },
  { x: 92, y: 44, w: 34, h: 128, r: -5 },
  { x: 131, y: 26, w: 34, h: 146, r: 0 },
  { x: 170, y: 40, w: 34, h: 132, r: 5 },
  { x: 207, y: 76, w: 30, h: 100, r: 12 },
];
/** Dove scrivere il numero: sul polpastrello, sempre dritto. */
function fingertip(f: (typeof FINGER_SHAPES)[number], left: boolean): [number, number] {
  const a = (f.r * Math.PI) / 180;
  const d = f.h - 26;
  const x = f.x + f.w / 2 + d * Math.sin(a);
  return [left ? 300 - x : x, f.y + f.h - d * Math.cos(a) + 8];
}

export function FingersActivity({ rounds, onDone }: { rounds: number; onDone: Done }) {
  const [list] = useState(() => {
    const out: Array<{ finger: number; left: boolean }> = [{ finger: 1, left: false }];
    while (out.length < rounds) {
      const finger = 1 + Math.floor(Math.random() * 5);
      if (finger !== out[out.length - 1].finger) out.push({ finger, left: out.length >= Math.ceil(rounds / 2) });
    }
    return out;
  });
  const [i, setI] = useState(0);
  const [ok, setOk] = useState(false);
  const [local, setLocal] = useState(0);
  const [bad, setBad] = useState<number | null>(null);
  const misses = useRef(0);
  const { finger, left } = list[i];
  // I numeri restano scritti finché serve impararli; poi si va a memoria.
  const numbered = i < 2 || local >= 2 || ok;

  const tap = (f: number) => {
    if (ok) return;
    if (f === finger) return setOk(true);
    misses.current++;
    setLocal((n) => n + 1);
    setBad(f);
  };
  useAfter(bad !== null, 500, () => setBad(null));
  useAfter(ok, 1200, () => {
    if (i + 1 >= rounds) return onDone({ misses: misses.current, rounds });
    setI(i + 1);
    setOk(false);
    setLocal(0);
  });

  const text = ok
    ? FINGER_YES[finger - 1]
    : i === 0
      ? tr('Ogni dito ha un numero. Il pollice è il numero uno: toccalo!')
      : local >= 2
        ? left ? tr('Mano sinistra. Tocca il dito numero {0}: guarda i numeri.', finger) : tr('Mano destra. Tocca il dito numero {0}: guarda i numeri.', finger)
        : left ? tr('Mano sinistra. Tocca il dito numero {0}.', finger) : tr('Mano destra. Tocca il dito numero {0}.', finger);
  return (
    <div className="kid-game">
      <Bubble small text={text} mood={ok ? 'happy' : 'idle'} />
      <Steps total={rounds} done={i + (ok ? 1 : 0)} />
      <svg className="kid-hand" viewBox="-30 0 360 290" role="group" aria-label={left ? tr('Mano sinistra') : tr('Mano destra')}>
        <g transform={left ? 'translate(300 0) scale(-1 1)' : undefined}>
          {FINGER_SHAPES.map((f, k) => {
            const n = k + 1;
            return (
              <g
                key={n}
                role="button"
                tabIndex={0}
                aria-label={numbered ? tr('Dito {0}, {1}', n, FINGER_NAMES[k]) : FINGER_NAMES[k]}
                className={`finger${ok && n === finger ? ' right' : ''}${bad === n ? ' bad' : ''}`}
                transform={`rotate(${f.r} ${f.x + f.w / 2} ${f.y + f.h})`}
                onClick={() => tap(n)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' && e.key !== ' ') return;
                  e.preventDefault();
                  tap(n);
                }}
              >
                <rect x={f.x} y={f.y} width={f.w} height={f.h} rx={f.w / 2} />
              </g>
            );
          })}
          {/* Il palmo sta sopra: le dita ne escono come da un guanto. */}
          <rect x="84" y="150" width="152" height="124" rx="52" className="palm" />
        </g>
        {numbered &&
          FINGER_SHAPES.map((f, k) => {
            const [x, y] = fingertip(f, left);
            return (
              <text key={k} x={x} y={y} textAnchor="middle" aria-hidden="true">
                {k + 1}
              </text>
            );
          })}
      </svg>
    </div>
  );
}

/* ---- note sul rigo ---- */

/** Gradini sul rigo a partire dal Mi della prima linea (Do centrale = −2). */
function staffStep(midi: number): number {
  const order = [0, 2, 4, 5, 7, 9, 11];
  return Math.floor(midi / 12) * 7 + order.indexOf(pc(midi)) - (5 * 7 + 2);
}

export function StaffNote({ midi, named }: { midi: number; named: boolean }) {
  const { profile } = useApp();
  const y = 122 - staffStep(midi) * 8;
  const color = named ? (NOTE_COLORS[pc(midi)] ?? '#211d20') : '#211d20';
  return (
    <svg className="kid-staff" viewBox="0 0 300 176" role="img" aria-label={named ? tr('Nota {0} sul rigo', midiName(midi, profile?.naming ?? localeInfo().naming)) : tr('Una nota sul rigo')}>
      <rect width="300" height="176" rx="14" fill="#fbfaf6" />
      <path d="M18 58h264M18 74h264M18 90h264M18 106h264M18 122h264" stroke="#211d20" strokeWidth="1.6" />
      <g transform="translate(26 23.3) scale(1.3333)" color="#211d20">
        <ClefShape />
      </g>
      {y >= 138 && <path d="M150 138h44" stroke="#211d20" strokeWidth="1.6" />}
      <ellipse cx="172" cy={y} rx="11.5" ry="8.5" fill={color} transform={`rotate(-20 172 ${y})`} />
      <path d={`M182.5 ${y - 2}V${y - 50}`} stroke={color} strokeWidth="2.6" strokeLinecap="round" />
      {named && (
        <text x="236" y={y + 7} fontSize="22" fontWeight="700" fill={color}>
          {midiName(midi, profile?.naming ?? localeInfo().naming)}
        </text>
      )}
    </svg>
  );
}

export function ReadActivity({ pool, rounds, named, say, onDone }: { pool: number[]; rounds: number; named: number; say: string; onDone: Done }) {
  const { profile } = useApp();
  const naming = profile?.naming ?? localeInfo().naming;
  const [list] = useState(() => {
    const out: number[] = [];
    for (let k = 0; k < rounds; k++) {
      let note = k < Math.min(named, pool.length) ? pool[k] : any(pool);
      while (note === out[out.length - 1] && pool.length > 1) note = any(pool);
      out.push(note);
    }
    return out;
  });
  const [i, setI] = useState(0);
  const [ok, setOk] = useState(false);
  const [local, setLocal] = useState(0);
  const [wrong, setWrong] = useState<number | null>(null);
  const misses = useRef(0);
  const target = list[i];
  useMicAccept(ok ? null : (m) => pc(m) === pc(target));

  useNoteOn((midi) => {
    if (ok) return;
    if (pc(midi) === pc(target)) return setOk(true);
    misses.current++;
    setLocal((n) => n + 1);
    setWrong(foldToKidRange(midi));
  });
  useAfter(wrong !== null, 500, () => setWrong(null));
  useAfter(ok, 1200, () => {
    if (i + 1 >= rounds) return onDone({ misses: misses.current, rounds });
    setI(i + 1);
    setOk(false);
    setLocal(0);
  });

  const name = midiName(target, naming);
  const text = ok ? tr('Sì, è il {0}!', name) : local >= 2 ? tr('È il {0}: guarda il tasto acceso.', name) : local === 1 ? tr('Non è questa. Guarda bene dove sta la nota.') : i === 0 ? say : tr('Che nota è? Suonala!');
  return (
    <div className="kid-game">
      <Bubble small text={text} mood={ok ? 'happy' : local > 0 ? 'think' : 'idle'} />
      <Steps total={rounds} done={i + (ok ? 1 : 0)} />
      <StaffNote midi={target} named={i < named || ok || local >= 2} />
      <KidKeyboard lit={local >= 2 && !ok ? [target] : []} wrong={wrong} />
    </div>
  );
}

/* ---- canzoni con i tasti che si accendono ---- */

export interface Tune {
  title: string;
  /** Un tasto alla volta, dentro gli otto tasti. */
  notes: number[];
  /** Come suona davvero, per «Ascolta». */
  listen: Array<{ midi: number; startSec: number; durSec: number }>;
}

export function tuneOfPiece(piece: LibraryPiece): Tune {
  const hands = piece.twoHands ? 'R' : 'both';
  const steps = buildSteps(piece.score, hands).filter((s) => !s.isRest);
  // Con le pause tra una frase e l'altra un bambino perde il filo: si ascolta poco più svelto.
  return { title: piece.title, notes: steps.map((s) => foldToKidRange(s.midis[s.midis.length - 1])), listen: previewEvents(piece.score, piece.score.tempoBpm, hands) };
}

export function tuneOfNotes(title: string, notes: number[]): Tune {
  return { title, notes, listen: notes.map((midi, i) => ({ midi, startSec: i * 0.42, durSec: 0.4 })) };
}

export function SongActivity({ tune, say, stage, onDone }: { tune: Tune; say: string; stage?: boolean; onDone: Done }) {
  const { synth, profile } = useApp();
  const naming = profile?.naming ?? localeInfo().naming;
  const { notes } = tune;
  const [at, setAt] = useState(0);
  const [heard, setHeard] = useState<number | null>(null);
  const [listening, setListening] = useState(false);
  const [wrong, setWrong] = useState<number | null>(null);
  const misses = useRef(0);
  const timers = useRef<number[]>([]);
  const done = at >= notes.length;

  const stop = useCallback(() => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    synth.stopPreview();
    setHeard(null);
    setListening(false);
  }, [synth]);
  useEffect(() => stop, [stop]);

  const listen = () => {
    if (listening) return stop();
    synth.ensure();
    if (!synth.playNotes(tune.listen, stop)) return;
    setListening(true);
    // I tasti si accendono insieme alle note, così si impara anche guardando.
    for (const e of tune.listen) timers.current.push(window.setTimeout(() => setHeard(foldToKidRange(e.midi)), 80 + e.startSec * 1000));
  };

  useMicAccept(!done && !listening ? (m) => foldToKidRange(m) === notes[at] : null);
  useNoteOn((midi) => {
    if (done || listening) return;
    if (foldToKidRange(midi) === notes[at]) return setAt(at + 1);
    misses.current++;
    setWrong(foldToKidRange(midi));
  });
  useAfter(wrong !== null, 500, () => setWrong(null));
  useAfter(done, 900, () => onDone({ misses: misses.current, rounds: notes.length }));

  const text = done ? tr('Hai suonato tutta la canzone!') : listening ? tr('Ascolta e guarda i tasti.') : at === 0 ? tr('{0} Premi il tasto acceso.', say) : tr('Avanti così: premi il tasto acceso.');
  return (
    <div className={`kid-game${stage ? ' on-stage' : ''}`}>
      <Bubble small text={text} mood={done ? 'happy' : 'idle'}>
        {!done && at === 0 && (
          <button type="button" className="kid-again" onClick={listen} aria-pressed={listening}>
            {listening ? tr('Ferma') : tr('Ascoltala prima')}
          </button>
        )}
      </Bubble>
      <div className="kid-lane" aria-hidden="true">
        {notes.slice(at, at + 9).map((m, i) => (
          <i key={at + i} style={{ background: NOTE_COLORS[pc(m)] ?? '#3a3336' }}>
            {NOTE_COLORS[pc(m)] ? midiName(m, naming) : '♯'}
          </i>
        ))}
      </div>
      <div className="kid-road" role="progressbar" aria-label={tr('Quanto manca alla fine')} aria-valuemin={0} aria-valuemax={notes.length} aria-valuenow={at}>
        <i style={{ width: `${(at / Math.max(1, notes.length)) * 100}%` }} />
      </div>
      <KidKeyboard lit={listening ? (heard === null ? [] : [heard]) : done ? [] : [notes[at]]} wrong={wrong} />
    </div>
  );
}
