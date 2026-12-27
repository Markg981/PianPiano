import { useEffect, useRef, useState } from 'react';
import { APP_INFO } from '../../config';
import { localeTag, tr } from '../../i18n';
import { download, safeFileName } from '../download';

const W = 1600;
const H = 1131; // A4 orizzontale
const DAY = new Intl.DateTimeFormat(localeTag(), { day: 'numeric', month: 'long', year: 'numeric' });
const FAMILY = "'Instrument Sans', system-ui, sans-serif";

export interface CertificateData {
  name: string;
  number: number;
  title: string;
  aim: string;
  at: number;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  return line ? [...lines, line] : lines;
}

function draw(ctx: CanvasRenderingContext2D, d: CertificateData): void {
  ctx.fillStyle = '#fbfaf6';
  ctx.fillRect(0, 0, W, H);
  // Il bordo è una tastiera: nera la lacca, rosso il feltro, avorio i tasti.
  ctx.fillStyle = '#1d191b';
  ctx.fillRect(0, H - 190, W, 190);
  ctx.fillStyle = '#8c1c33';
  ctx.fillRect(0, H - 190, W, 10);
  const keys = 28;
  const kw = W / keys;
  for (let i = 0; i < keys; i++) {
    ctx.fillStyle = '#fbfaf6';
    ctx.fillRect(i * kw + 1.5, H - 180, kw - 3, 172);
  }
  ctx.fillStyle = '#1d191b';
  for (let i = 0; i < keys; i++) if (![2, 6].includes(i % 7)) ctx.fillRect((i + 1) * kw - kw * 0.29, H - 180, kw * 0.58, 106);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const left = 130;
  const fit = (text: string, weight: number, size: number, width: number) => {
    let s = size;
    do ctx.font = `${weight} ${s}px ${FAMILY}`;
    while (ctx.measureText(text).width > width && (s -= 2) > 20);
  };
  ctx.fillStyle = '#5b5a63';
  ctx.font = `500 34px ${FAMILY}`;
  ctx.fillText(tr('Attestato di studio'), left, 150);
  ctx.fillStyle = '#211d20';
  fit(d.name, 700, 118, W - left * 2);
  ctx.fillText(d.name, left, 300);
  ctx.fillStyle = '#5b5a63';
  ctx.font = `400 36px ${FAMILY}`;
  ctx.fillText(tr('ha completato il programma di pianoforte'), left, 375);
  ctx.fillStyle = '#8c1c33';
  const level = tr('Livello {0} · {1}', d.number, d.title);
  fit(level, 700, 70, W - left * 2);
  ctx.fillText(level, left, 490);
  ctx.fillStyle = '#211d20';
  ctx.font = `400 34px ${FAMILY}`;
  wrap(ctx, d.aim, W - left * 2).slice(0, 4).forEach((l, i) => ctx.fillText(l, left, 565 + i * 48));
  ctx.fillStyle = '#5b5a63';
  ctx.font = `500 32px ${FAMILY}`;
  ctx.fillText(DAY.format(new Date(d.at)), left, 850);
  ctx.textAlign = 'right';
  ctx.fillText(APP_INFO.name, W - left, 850);
}

/** Attestato di un livello superato: si vede qui e si scarica come immagine da stampare. */
export function CertificateButton({ data }: { data: CertificateData }) {
  const [open, setOpen] = useState(false);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const dialog = useRef<HTMLDialogElement | null>(null);
  useEffect(() => {
    if (!open) return;
    dialog.current?.showModal?.();
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    draw(ctx, data);
    // Al primo disegno il carattere dell'app può non essere ancora arrivato.
    void document.fonts?.load(`700 40px ${FAMILY}`).then(() => draw(ctx, data));
  }, [open, data]);
  const save = () =>
    canvas.current?.toBlob((blob) => {
      if (blob) download(`${safeFileName(tr('Attestato {0} livello {1}', data.name, data.number))}.png`, blob, 'image/png');
    }, 'image/png');
  return (
    <>
      <button type="button" className="btn small" aria-label={tr('Attestato del livello {0}', data.number)} onClick={() => setOpen(true)}>
        {tr('Attestato')}
      </button>
      {open && (
        <dialog ref={dialog} className="certificate" onClose={() => setOpen(false)} aria-label={tr('Attestato del livello {0}', data.number)}>
          <canvas ref={canvas} width={W} height={H} role="img" aria-label={`${data.name}. ${tr('Livello {0} · {1}', data.number, data.title)}. ${DAY.format(new Date(data.at))}`} />
          <div className="row">
            <button type="button" className="btn primary" onClick={save}>
              {tr('Scarica l’immagine')}
            </button>
            <button type="button" className="btn ghost" onClick={() => dialog.current?.close()}>
              {tr('Chiudi')}
            </button>
          </div>
        </dialog>
      )}
    </>
  );
}
