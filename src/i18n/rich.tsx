import { Fragment, type ReactNode } from 'react';
import { pattern } from './index';

/**
 * Come `tr`, ma i valori possono essere pezzi di pagina: un grassetto, un comando, un tasto.
 * `rich('Ricevuto {0}, non {1}.', <b>{nota}</b>, attesa)` lascia a chi traduce la frase intera,
 * così l'ordine delle parole può cambiare da una lingua all'altra.
 */
export function rich(message: string, ...parts: ReactNode[]): ReactNode {
  return pattern(message)
    .split(/(\{\d+\})/)
    .map((piece, i) => {
      const slot = /^\{(\d+)\}$/.exec(piece);
      const part = slot && Number(slot[1]) < parts.length ? parts[Number(slot[1])] : piece;
      return <Fragment key={i}>{part}</Fragment>;
    });
}
