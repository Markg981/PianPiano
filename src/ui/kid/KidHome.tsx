import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { agePlan } from '../../course/ages';
import { EMPTY_COURSE, JOURNEYS, nextStage, stageStatuses, totalStars, withStars, type CourseState, type Stage, type Stars as StarCount } from '../../course/journey';
import { awardStickers, kidFacts, kidStickers, type Sticker } from '../../course/rewards';
import { localDay } from '../../training/daily';
import { useApp } from '../state';
import { Album } from './Album';
import { Celebration } from './Celebration';
import { GrownupGate, Grownups } from './Grownups';
import { JourneyMap } from './JourneyMap';
import { KidGames, type Game } from './KidGames';
import { KidStage } from './KidStage';
import { Nomo } from './Nomo';
import { Bubble } from './parts';
import { hush, setVoice, setVoiceStyle, speak } from './voice';
import './kid.css';
import { plural, tr } from '../../i18n';

type Screen =
  | { name: 'map' }
  | { name: 'stage'; id: string; run: number }
  | { name: 'album' }
  | { name: 'games'; game: Game | null }
  | { name: 'gate' }
  | { name: 'grownups' }
  | { name: 'rest' };

interface Party {
  stage: Stage;
  stars: StarCount;
  fresh: Sticker[];
}

/**
 * Il viaggio dei bambini: una mappa di tappe brevi, Nomo che parla, stelle e figurine.
 * Tutto ciò che si vince resta nel profilo; l'app completa è a un passo, dietro «Per i grandi».
 */
export function KidHome() {
  const { profile, lessonProgress, synth, manager, micManager, micSettings, hears, updateProfile, updateTraining } = useApp();
  const [screen, setScreen] = useState<Screen>({ name: 'map' });
  const [party, setParty] = useState<Party | null>(null);
  const [since, setSince] = useState(() => Date.now());
  const [singing, setSinging] = useState<number | null>(null);
  const [nudge, setNudge] = useState(0);
  const timers = useRef<number[]>([]);

  const journey = JOURNEYS[profile ? agePlan(profile).journey : 'little'];
  const state: CourseState = profile?.course ?? EMPTY_COURSE;
  const lessonsDone = useMemo(() => new Set(lessonProgress.filter((p) => p.status === 'completed').map((p) => p.lessonId)), [lessonProgress]);
  const statuses = useMemo(() => stageStatuses(journey, state, lessonsDone), [journey, state, lessonsDone]);
  const next = nextStage(journey, state, lessonsDone);
  const album = useMemo(() => kidStickers(journey), [journey]);
  const days = profile?.training?.days ?? [];
  const facts = useMemo(() => kidFacts(journey, state, lessonsDone, days), [journey, state, lessonsDone, days]);
  const stars = totalStars(journey, state, lessonsDone);
  const voiceOn = profile?.prefs.voice !== false;

  useEffect(() => setVoice(voiceOn), [voiceOn]);
  const voiceName = profile?.prefs.voiceName ?? null;
  const voiceRate = profile?.prefs.voiceRate;
  useEffect(() => setVoiceStyle(voiceName, voiceRate), [voiceName, voiceRate]);
  useEffect(
    () => () => {
      setVoice(true);
      hush();
      timers.current.forEach((t) => window.clearTimeout(t));
    },
    [],
  );

  const go = useCallback(
    (s: Screen) => {
      timers.current.forEach((t) => window.clearTimeout(t));
      timers.current = [];
      synth.stopPreview();
      setSinging(null);
      setScreen(s);
      window.scrollTo(0, 0);
    },
    [synth],
  );

  /** Salva stelle e figurine e fa partire la festa. */
  const finish = async (stage: Stage, won: StarCount, extra: Partial<CourseState> = {}) => {
    if (!profile) return;
    const withResult = withStars({ ...state, ...extra }, stage.id, won);
    const doneLessons = new Set(lessonsDone);
    if (stage.activity.kind === 'lesson') doneLessons.add(stage.activity.lessonId);
    const today = localDay(Date.now());
    const awarded = awardStickers(journey, withResult, kidFacts(journey, withResult, doneLessons, [today, ...days]), Date.now());
    synth.ensure();
    synth.fanfare(won);
    setParty({ stage, stars: won, fresh: awarded.fresh });
    await updateProfile({ course: awarded.state });
    await updateTraining({});
  };

  /** Un concerto fuori dal viaggio vale per la figurina, non per le stelle. */
  const concertDone = async (stage: Stage | null) => {
    const concerts = (state.concerts ?? 0) + 1;
    if (stage) return finish(stage, 3, { concerts });
    const withConcert = { ...state, concerts };
    const awarded = awardStickers(journey, withConcert, kidFacts(journey, withConcert, lessonsDone, [localDay(Date.now()), ...days]), Date.now());
    await updateProfile({ course: awarded.state });
    await updateTraining({});
    go({ name: awarded.fresh.length ? 'album' : 'map' });
  };

  const sing = () => {
    if (singing !== null) return go({ name: 'map' });
    const done = journey.stages.map((_, i) => i).filter((i) => statuses[i] === 'done');
    synth.ensure();
    if (!synth.playNotes(done.map((i, k) => ({ midi: journey.melody[i], startSec: k * 0.36, durSec: 0.34 })), () => setSinging(null))) return;
    done.forEach((i, k) => timers.current.push(window.setTimeout(() => setSinging(i), 80 + k * 360)));
  };

  if (!profile) return null;
  const tired = Date.now() - since > profile.minutesPerSession * 60_000;
  const open = (stage: Stage) => go({ name: 'stage', id: stage.id, run: Date.now() });
  const stage = screen.name === 'stage' ? journey.stages.find((s) => s.id === screen.id) : undefined;
  const doneCount = facts.done;
  // «Per i grandi» ha già il suo titolo; le altre schermate lo hanno qui, anche solo per i lettori di schermo.
  const heading = { map: tr('Il viaggio di {0}', profile.name), stage: null, album: tr('Le tue figurine'), games: tr('Giochi'), gate: null, grownups: null, rest: tr('Una pausa') }[screen.name];
  const hello =
    nudge > 0
      ? tr('Questa tappa è ancora chiusa. Prima fai quella dove sono io!')
      : !next
        ? tr('Hai finito il viaggio, {0}! Rifai le tappe che vuoi, o fai un concerto.', profile.name)
        : doneCount === 0
          ? tr('Ciao {0}! Io sono Nomo. Partiamo per il viaggio della musica!', profile.name)
          : tr('Ciao {0}! Prossima tappa: {1}{2}', profile.name, next.title, /[.!?]$/.test(next.title) ? '' : '.');

  return (
    <div className="kid">
      <header className="kid-top">
        {screen.name === 'map' ? (
          <span className="kid-who">
            <Nomo size={34} />
            {profile.name}
          </span>
        ) : (
          <button type="button" className="kid-tab" onClick={() => go(screen.name === 'games' && screen.game ? { name: 'games', game: null } : { name: 'map' })}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path d="M14 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {screen.name === 'games' && screen.game ? tr('Giochi') : tr('Mappa')}
          </button>
        )}
        <span className="kid-count" role="img" aria-label={plural(stars, tr('stella'), tr('stelle'))}>
          ★ {stars}
        </span>
        {stage ? <h1 className="kid-title">{stage.title}</h1> : heading && <h1 className="visually-hidden">{heading}</h1>}
        {screen.name === 'map' && (
          <nav aria-label={tr('Sezioni')}>
            <button type="button" className="kid-tab" onClick={() => go({ name: 'album' })}>{tr('Figurine {0}/{1}', Object.keys(state.stickers).length, album.length)}</button>
            <button type="button" className="kid-tab" onClick={() => go({ name: 'games', game: null })}>
              {tr('Giochi')}
            </button>
            <button type="button" className="kid-tab quiet" onClick={() => go({ name: 'gate' })}>
              {tr('Per i grandi')}
            </button>
          </nav>
        )}
      </header>

      <main>
        {screen.name === 'map' && (
          <>
            {!hears && (
              <p className="kid-offline" role="status">
                <span>{micSettings.enabled ? tr('Il microfono è spento: per ora si gioca toccando i tasti sullo schermo.') : tr('La tastiera non è collegata: per ora si gioca toccando i tasti sullo schermo.')}</span>
                <button type="button" className="kid-tab" onClick={() => void (micSettings.enabled ? micManager.start() : manager.connect())}>
                  {micSettings.enabled ? tr('Accendi il microfono') : tr('Collega la tastiera')}
                </button>
              </p>
            )}
            <Bubble text={hello} mood={next ? 'idle' : 'happy'}>
              {next && (
                <button type="button" className="kid-go" onClick={() => open(next)}>
                  {tr('Gioca')}
                </button>
              )}
              {!next && (
                <button type="button" className="kid-go" onClick={() => go({ name: 'games', game: 'concert' })}>
                  {tr('Fai un concerto')}
                </button>
              )}
              {doneCount >= 3 && (
                <button type="button" className="kid-again" onClick={sing} aria-pressed={singing !== null}>
                  {singing !== null ? tr('Ferma') : tr('Ascolta la tua canzone')}
                </button>
              )}
            </Bubble>
            <JourneyMap
              journey={journey}
              statuses={statuses}
              state={state}
              singing={singing}
              onOpen={open}
              onLocked={() => {
                setNudge((n) => n + 1);
                speak(tr('Questa tappa è ancora chiusa. Prima fai quella dove sono io!'));
              }}
            />
          </>
        )}
        {stage && screen.name === 'stage' && (
          <KidStage
            key={`${stage.id}:${screen.run}`}
            stage={stage}
            journey={journey}
            state={state}
            lessonsDone={lessonsDone}
            onDone={(won) => void finish(stage, won)}
            onConcert={() => void concertDone(stage)}
          />
        )}
        {screen.name === 'album' && <Album journey={journey} state={state} />}
        {screen.name === 'games' && (
          <KidGames
            game={screen.game}
            journey={journey}
            state={state}
            lessonsDone={lessonsDone}
            onPick={(game) => go({ name: 'games', game })}
            onPlayed={() => void updateTraining({})}
            onConcert={() => void concertDone(null)}
          />
        )}
        {screen.name === 'gate' && <GrownupGate onOpen={() => go({ name: 'grownups' })} onCancel={() => go({ name: 'map' })} />}
        {screen.name === 'grownups' && <Grownups journey={journey} facts={facts} next={next} stickers={Object.keys(state.stickers).length} stickersTotal={album.length} />}
        {screen.name === 'rest' && (
          <div className="kid-game kid-rest">
            <Bubble text={tr('Per oggi abbiamo suonato tanto. Ci vediamo domani!')} mood="sleep" />
            <button
              type="button"
              className="kid-tab"
              onClick={() => {
                setSince(Date.now());
                go({ name: 'map' });
              }}
            >
              {tr('Ancora un pochino')}
            </button>
          </div>
        )}
      </main>

      {party && (
        <Celebration
          stars={party.stars}
          fresh={party.fresh.map((sticker) => ({ sticker, index: album.findIndex((s) => s.id === sticker.id) }))}
          nextLabel={tired ? tr('Fine per oggi') : next ? tr('Avanti') : tr('Alla mappa')}
          onNext={() => {
            setParty(null);
            setNudge(0);
            go(tired ? { name: 'rest' } : next ? { name: 'stage', id: next.id, run: Date.now() } : { name: 'map' });
          }}
          onAgain={() => {
            const again = party.stage;
            setParty(null);
            go({ name: 'stage', id: again.id, run: Date.now() });
          }}
          onMap={() => {
            setParty(null);
            setNudge(0);
            go({ name: 'map' });
          }}
        />
      )}
    </div>
  );
}
