import { useEffect } from 'react';
import type { Sticker } from '../../course/rewards';
import { Nomo } from './Nomo';
import { StickerArtwork } from './stickers';
import { speak } from './voice';
import { plural, tr } from '../../i18n';

const WORDS = ['', tr('Ce l’hai fatta! Una stella!'), tr('Bravissimo! Due stelle!'), tr('Perfetto! Tre stelle!')];
const CONFETTI = ['#c0263a', '#e5b64a', '#2a7d3c', '#2857b8', '#fbfaf6', '#ba510a', '#7a3fa8'];

interface Props {
  stars: number;
  /** Figurine appena vinte, con la loro posizione nell'album (per il colore). */
  fresh: Array<{ sticker: Sticker; index: number }>;
  nextLabel: string;
  onNext: () => void;
  onAgain: () => void;
  onMap: () => void;
}

/** Festa di fine tappa: stelle, figurine nuove e la scelta di cosa fare dopo. */
export function Celebration({ stars, fresh, nextLabel, onNext, onAgain, onMap }: Props) {
  const text = WORDS[stars] ?? WORDS[1];
  const won = fresh.map((f) => f.sticker.title).join(', ');
  const prize = fresh.length === 0 ? '' : fresh.length === 1 ? tr(' Hai vinto una figurina nuova: {0}.', won) : tr(' Hai vinto {0} figurine nuove: {1}.', fresh.length, won);
  useEffect(() => {
    speak(text + prize);
  }, [text, prize]);

  return (
    <div className="kid-party" role="dialog" aria-modal="true" aria-label={tr('Tappa finita')}>
      <div className="confetti" aria-hidden="true">
        {Array.from({ length: 28 }, (_, i) => (
          <i key={i} style={{ left: `${(i * 37) % 100}%`, background: CONFETTI[i % CONFETTI.length], animationDelay: `${(i % 7) * 0.18}s`, '--turn': `${(i % 5) * 80 - 160}deg` } as React.CSSProperties} />
        ))}
      </div>
      <div className="kid-party-card">
        <Nomo mood="happy" size={132} />
        <p className="kid-bigstars" role="img" aria-label={tr('{0} su {1}', plural(stars, tr('stella'), tr('stelle')), 3)}>
          {[0, 1, 2].map((i) => (
            <i key={i} className={i < stars ? 'on' : undefined} style={{ '--i': i } as React.CSSProperties}>
              ★
            </i>
          ))}
        </p>
        <h1>{text}</h1>
        {fresh.length > 0 && (
          <div className="kid-prize">
            {fresh.map((f) => (
              <figure key={f.sticker.id}>
                <StickerArtwork sticker={f.sticker} index={f.index} size={104} />
                <figcaption>
                  {tr('Figurina nuova')}
                  <b>{f.sticker.title}</b>
                </figcaption>
              </figure>
            ))}
          </div>
        )}
        <div className="kid-party-actions">
          <button type="button" className="kid-go" autoFocus onClick={onNext}>
            {nextLabel}
          </button>
          <button type="button" className="kid-tab" onClick={onAgain}>
            {tr('Rifai')}
          </button>
          <button type="button" className="kid-tab" onClick={onMap}>
            {tr('Mappa')}
          </button>
        </div>
      </div>
    </div>
  );
}
