import { Component, type ErrorInfo, type ReactNode } from 'react';
import { tr } from '../../i18n';

interface Props {
  children: ReactNode;
  /** Cambiando questo valore (di solito la schermata) l'errore viene dimenticato. */
  resetKey?: string;
  /** Azione proposta oltre a «Ricarica la pagina». */
  onBack?: () => void;
  backLabel?: string;
}

interface State {
  error: Error | null;
  resetKey: string | undefined;
}

/**
 * Se una schermata si rompe, il resto dell'app resta in piedi: si vede che cosa è successo e
 * come proseguire. I dati sono al sicuro, perché vengono salvati a ogni passo.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, resetKey: this.props.resetKey };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey === state.resetKey ? null : { error: null, resetKey: props.resetKey };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Schermata interrotta da un errore', error, info.componentStack);
  }

  render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="banner error crash" role="alert">
        <h1>{tr('Questa schermata si è interrotta')}</h1>
        <p>
          {tr('C’è stato un errore imprevisto. Profili, progressi e brani sono salvati su questo dispositivo e non sono andati persi.')}
        </p>
        <div className="row">
          {this.props.onBack && (
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                this.setState({ error: null });
                this.props.onBack?.();
              }}
            >
              {this.props.backLabel ?? tr('Torna a Oggi')}
            </button>
          )}
          <button type="button" className="btn" onClick={() => window.location.reload()}>
            {tr('Ricarica la pagina')}
          </button>
        </div>
        <p className="small muted">{tr('Dettaglio tecnico: {0}', error.message || String(error))}</p>
      </div>
    );
  }
}
