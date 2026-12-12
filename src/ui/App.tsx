import { useEffect, useRef } from 'react';
import { Assessment } from './screens/Assessment';
import { Dashboard } from './screens/Dashboard';
import { InstrumentScreen } from './screens/InstrumentScreen';
import { LessonView } from './screens/LessonView';
import { Lessons } from './screens/Lessons';
import { Library } from './screens/Library';
import { Onboarding } from './screens/Onboarding';
import { PracticeScreen } from './screens/PracticeScreen';
import { Progress } from './screens/Progress';
import { Settings } from './screens/Settings';
import { useApp, type Route } from './state';

const NAV: Array<{ label: string; route: Route; match: Route['name'][] }> = [
  { label: 'Oggi', route: { name: 'dashboard' }, match: ['dashboard', 'assessment'] },
  { label: 'Lezioni', route: { name: 'lessons' }, match: ['lessons', 'lesson'] },
  { label: 'Libreria', route: { name: 'library' }, match: ['library', 'practice'] },
  { label: 'Progressi', route: { name: 'progress' }, match: ['progress'] },
  { label: 'Tastiera', route: { name: 'instrument' }, match: ['instrument'] },
  { label: 'Impostazioni', route: { name: 'settings' }, match: ['settings'] },
];

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case 'dashboard':
      return <Dashboard />;
    case 'lessons':
      return <Lessons />;
    case 'lesson':
      return <LessonView key={route.id} lessonId={route.id} />;
    case 'library':
      return <Library />;
    case 'practice':
      return <PracticeScreen key={route.pieceId} pieceId={route.pieceId} preset={route.preset} />;
    case 'progress':
      return <Progress />;
    case 'instrument':
      return <InstrumentScreen />;
    case 'settings':
      return <Settings />;
    case 'assessment':
      return <Assessment />;
    case 'onboarding':
      return null;
  }
}

export function App() {
  const { ready, error, profile, route, navigate, midi } = useApp();
  const mainRef = useRef<HTMLElement | null>(null);
  const firstRoute = useRef(true);

  useEffect(() => {
    if (ready && !profile && route.name !== 'onboarding') navigate({ name: 'onboarding' });
  }, [ready, profile, route.name, navigate]);

  // A ogni cambio di schermata il fuoco torna al contenuto (utile con tastiera e lettori di schermo).
  useEffect(() => {
    if (firstRoute.current) {
      firstRoute.current = false;
      return;
    }
    // preventScroll: altrimenti il browser allinea <main> al bordo alto e il titolo finisce sotto la barra fissa.
    mainRef.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [route.name]);

  if (error) {
    return (
      <div className="main">
        <div className="banner error" role="alert">
          <h1>Non riesco ad aprire l'archivio locale</h1>
          <p>
            Piano Percorso salva profili e progressi in questo browser (IndexedDB). Controlla che la navigazione privata non
            blocchi il salvataggio e ricarica la pagina.
          </p>
          <p className="small muted">Dettaglio tecnico: {error}</p>
        </div>
      </div>
    );
  }
  if (!ready) return <p className="loading">Caricamento…</p>;

  const onboarding = !profile || route.name === 'onboarding';

  return (
    <div className="app">
      <a className="skip-link" href="#contenuto">
        Vai al contenuto
      </a>
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          Piano Percorso
        </div>
        {!onboarding && (
          <>
            <nav className="nav" aria-label="Sezioni">
              {NAV.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  aria-current={item.match.includes(route.name) ? 'page' : undefined}
                  onClick={() => navigate(item.route)}
                >
                  {item.label}
                </button>
              ))}
            </nav>
            <div className="header-side">
              <button
                type="button"
                className={`chip ${midi.connected ? 'ok' : 'warn'}`}
                onClick={() => navigate({ name: 'instrument' })}
                title="Apri la schermata della tastiera"
              >
                {midi.connected ? `Tastiera collegata: ${midi.selectedName ?? 'ingresso MIDI'}` : 'Demo (nessuna tastiera)'}
              </button>
              <span className="small muted">Profilo: {profile?.name}</span>
            </div>
          </>
        )}
      </header>
      <main id="contenuto" className="main" tabIndex={-1} ref={mainRef}>
        {onboarding ? <Onboarding /> : <Screen route={route} />}
      </main>
      <footer className="app-footer">I dati restano su questo dispositivo. Nessuna telemetria.</footer>
    </div>
  );
}
