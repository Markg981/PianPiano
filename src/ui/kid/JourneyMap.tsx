import { starsOf, type CourseState, type Journey, type Stage, type StageStatus } from '../../course/journey';
import { midiName } from '../../music/pitch';
import { useApp } from '../state';
import { NOTE_COLORS } from './KidKeyboard';
import { Nomo } from './Nomo';
import { Clef } from './parts';
import { localeInfo, plural, tr } from '../../i18n';

const ORDER = [0, 2, 4, 5, 7, 9, 11];
/** Gradini sul rigo dal Mi della prima linea. */
const stepOf = (midi: number) => Math.floor(midi / 12) * 7 + ORDER.indexOf(midi % 12) - 37;

interface Props {
  journey: Journey;
  statuses: StageStatus[];
  state: CourseState;
  /** Nota che sta suonando in «Ascolta la tua canzone». */
  singing: number | null;
  onOpen: (stage: Stage) => void;
  onLocked: () => void;
}

/**
 * La mappa è uno spartito: ogni tappa è una nota, ogni mondo un rigo. Le note fatte si
 * colorano e, tutte insieme, formano la canzone del viaggio.
 */
export function JourneyMap({ journey, statuses, state, singing, onOpen, onLocked }: Props) {
  const { profile } = useApp();
  const naming = profile?.naming ?? localeInfo().naming;
  return (
    <div className="kmap">
      {journey.worlds.map((world, w) => {
        const items = journey.stages.map((stage, index) => ({ stage, index })).filter((x) => x.stage.world === w);
        const done = items.every((x) => statuses[x.index] === 'done');
        return (
          <section key={world.title} className={`kmap-world${done ? ' done' : ''}`} aria-labelledby={`kmap-${w}`}>
            <h2 id={`kmap-${w}`}>
              <span className="kmap-num" aria-hidden="true">
                {w + 1}
              </span>
              {world.title}
              {done && <span className="kmap-done">{tr('completato')}</span>}
            </h2>
            <div className="kmap-staff">
              {[0, 1, 2, 3, 4].map((k) => (
                <i key={k} style={{ top: 56 + k * 16 }} />
              ))}
              <Clef className="kmap-clef" />
              {items.map(({ stage, index }, i) => {
                const midi = journey.melody[index];
                const step = stepOf(midi);
                const status = statuses[index];
                const left = `calc(58px + (100% - 70px) * ${(i + 0.5) / items.length})`;
                const stars = status === 'done' ? starsOf(stage, state) : 0;
                return (
                  <div key={stage.id} className="kmap-slot" style={{ left }}>
                    {status === 'open' && index === statuses.indexOf('open') && (
                      <span className="kmap-nomo" style={{ top: 120 - step * 8 - 76 }}>
                        <Nomo size={46} />
                      </span>
                    )}
                    {step <= -2 && <span className="kmap-ledger" style={{ top: 136 }} />}
                    <button
                      type="button"
                      className={`kmap-note ${status}${singing === index ? ' singing' : ''}`}
                      style={{ top: 120 - step * 8, '--note': NOTE_COLORS[midi % 12] } as React.CSSProperties}
                      aria-label={tr('{0}: {1}. Nota {2}', stage.title, status === 'done' ? tr('fatta, {0}', plural(stars, tr('stella'), tr('stelle'))) : status === 'open' ? tr('da fare') : tr('ancora chiusa'), midiName(midi, naming))}
                      aria-disabled={status === 'locked'}
                      title={stage.title}
                      onClick={() => (status === 'locked' ? onLocked() : onOpen(stage))}
                    />
                    <span className="kmap-stars" aria-hidden="true">
                      {status === 'done' ? '★'.repeat(stars) : ''}
                    </span>
                    <span className={`kmap-label ${status}`} aria-hidden="true">
                      {stage.title}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
