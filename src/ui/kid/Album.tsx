import { useState } from 'react';
import type { CourseState, Journey } from '../../course/journey';
import { kidStickers } from '../../course/rewards';
import { Bubble } from './parts';
import { StickerArtwork } from './stickers';
import { tr } from '../../i18n';

/** Album delle figurine: quelle da vincere si vedono in ombra, con il modo per ottenerle. */
export function Album({ journey, state }: { journey: Journey; state: CourseState }) {
  const all = kidStickers(journey);
  const have = all.filter((s) => state.stickers[s.id] !== undefined).length;
  const [picked, setPicked] = useState<string | null>(null);
  const sticker = all.find((s) => s.id === picked);
  const text = sticker
    ? state.stickers[sticker.id] !== undefined
      ? tr('{0}: è tua!', sticker.title)
      : tr('{0}. Per vincerla: {1}', sticker.title, sticker.how)
    : have === 0
      ? tr('Qui arrivano le tue figurine. Tocca una figurina per sapere come si vince.')
      : have === 1
        ? tr('Hai una figurina su {0}. Tocca una figurina per sapere come si vince.', all.length)
        : tr('Hai {0} figurine su {1}. Tocca una figurina per sapere come si vince.', have, all.length);
  return (
    <div className="kid-game">
      <Bubble small text={text} mood={have > 0 ? 'happy' : 'idle'} />
      <ul className="kid-album">
        {all.map((s, i) => {
          const earned = state.stickers[s.id] !== undefined;
          return (
            <li key={s.id}>
              <button type="button" className={picked === s.id ? 'picked' : undefined} aria-pressed={picked === s.id} onClick={() => setPicked(s.id)}>
                <StickerArtwork sticker={s} index={i} earned={earned} size={92} />
                <span>
                  {s.title}
                  <span className="visually-hidden">{earned ? tr(' (vinta)') : tr(' (da vincere)')}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
