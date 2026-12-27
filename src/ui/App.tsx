import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Dashboard } from './screens/Dashboard';
import { ErrorBoundary } from './components/ErrorBoundary';

// «Oggi» si apre subito; le altre schermate si scaricano quando servono, così l'avvio è più leggero.
const Assessment = lazy(() => import('./screens/Assessment').then((m) => ({ default: m.Assessment })));
const InstrumentScreen = lazy(() => import('./screens/InstrumentScreen').then((m) => ({ default: m.InstrumentScreen })));
const LessonView = lazy(() => import('./screens/LessonView').then((m) => ({ default: m.LessonView })));
const Lessons = lazy(() => import('./screens/Lessons').then((m) => ({ default: m.Lessons })));
const Library = lazy(() => import('./screens/Library').then((m) => ({ default: m.Library })));
const Onboarding = lazy(() => import('./screens/Onboarding').then((m) => ({ default: m.Onboarding })));
const PracticeScreen = lazy(() => import('./screens/PracticeScreen').then((m) => ({ default: m.PracticeScreen })));
const Progress = lazy(() => import('./screens/Progress').then((m) => ({ default: m.Progress })));
const Settings = lazy(() => import('./screens/Settings').then((m) => ({ default: m.Settings })));
const About = lazy(() => import('./screens/About').then((m) => ({ default: m.About })));
const Account = lazy(() => import('./screens/Account').then((m) => ({ default: m.Account })));
const KidHome = lazy(() => import('./kid/KidHome').then((m) => ({ default: m.KidHome })));
const LearnScreen = lazy(() => import('./screens/LearnScreen').then((m) => ({ default: m.LearnScreen })));
const ReviewScreen = lazy(() => import('./screens/ReviewScreen').then((m) => ({ default: m.ReviewScreen })));
const TrainScreen = lazy(() => import('./screens/TrainScreen').then((m) => ({ default: m.TrainScreen })));

const LOADING = <p className="loading">{tr('Caricamento…')}</p>;
import { ACCOUNTS_ON } from '../account/config';
import { troubleMessage } from '../account/manager';
import { APP_INFO } from '../config';
import { onUpdateReady } from '../pwa';
import { usesKidShell } from '../course/ages';
import { routeToHash } from './routes';
import { useApp, type Route } from './state';
import { tr } from '../i18n';

/** `later`: sul telefono, dove la barra sta in basso, queste voci si aprono con «Altro». */
const NAV: Array<{ label: string; route: Route; match: Route['name'][]; later?: boolean }> = [
  { label: tr('Oggi'), route: { name: 'dashboard' }, match: ['dashboard', 'assessment', 'review'] },
  { label: tr('Lezioni'), route: { name: 'lessons' }, match: ['lessons', 'lesson'] },
  { label: tr('Libreria'), route: { name: 'library' }, match: ['library', 'practice', 'learn'] },
  { label: tr('Allenamento'), route: { name: 'train' }, match: ['train'] },
  { label: tr('Progressi'), route: { name: 'progress' }, match: ['progress'], later: true },
  { label: tr('Tastiera'), route: { name: 'instrument' }, match: ['instrument'], later: true },
  { label: tr('Impostazioni'), route: { name: 'settings' }, match: ['settings', 'about'], later: true },
  ...(ACCOUNTS_ON ? [{ label: tr('Account'), route: { name: 'account' } as Route, match: ['account' as const], later: true }] : []),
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
    case 'learn':
      return <LearnScreen key={route.pieceId} pieceId={route.pieceId} />;
    case 'review':
      return <ReviewScreen />;
    case 'train':
      return <TrainScreen key={`${route.tab ?? ''}${route.pieceId ?? ''}`} tab={route.tab} pieceId={route.pieceId} />;
    case 'progress':
      return <Progress />;
    case 'instrument':
      return <InstrumentScreen />;
    case 'settings':
      return <Settings />;
    case 'about':
      return <About />;
    case 'account':
      return <Account />;
    case 'assessment':
      return <Assessment />;
    case 'onboarding':
      return null;
  }
}

export function App() {
  const { ready, error, profile, route, navigate, midi, mic, micSettings, hears, account } = useApp();
  const mainRef = useRef<HTMLElement | null>(null);
  // Versione nuova già scaricata (solo nella build installabile): la attiva chi usa l'app completa, non un bambino.
  const [update, setUpdate] = useState<(() => void) | null>(null);
  useEffect(() => onUpdateReady((apply) => setUpdate(() => apply)), []);
  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [route]);
  const firstRoute = useRef(true);

  useEffect(() => {
    if (ready && !profile && route.name !== 'onboarding' && route.name !== 'account') navigate({ name: 'onboarding' });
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

  // Il titolo della scheda dice dove si è: serve anche alla cronologia del browser.
  const kidName = profile && usesKidShell(profile) && route.name !== 'onboarding' ? profile.name : null;
  useEffect(() => {
    const where = kidName ? tr('Il viaggio di {0}', kidName) : route.name === 'onboarding' ? tr('Nuovo profilo') : NAV.find((n) => n.match.includes(route.name))?.label;
    document.title = where ? `${where} · ${APP_INFO.name}` : APP_INFO.name;
  }, [kidName, route.name]);

  if (error) {
    return (
      <div className="main">
        <div className="banner error" role="alert">
          <h1>{tr('Non riesco ad aprire l\'archivio locale')}</h1>
          <p>
            {tr('PianPiano salva profili e progressi in questo browser (IndexedDB). Controlla che la navigazione privata non blocchi il salvataggio e ricarica la pagina.')}
          </p>
          <p className="small muted">{tr('Dettaglio tecnico: {0}', error)}</p>
        </div>
      </div>
    );
  }
  if (!ready) return LOADING;

  // L'account si apre anche senza profilo (per ritrovare i propri) e dall'area dei grandi.
  const alone = route.name === 'account' && (!profile || usesKidShell(profile));
  const onboarding = !alone && (!profile || route.name === 'onboarding');
  if (profile && usesKidShell(profile) && !onboarding && !alone) {
    return (
      <ErrorBoundary>
        <Suspense fallback={LOADING}>
          <KidHome key={profile.id} />
        </Suspense>
      </ErrorBoundary>
    );
  }

  return (
    <div className="app">
      <a className="skip-link" href="#contenuto">
        {tr('Vai al contenuto')}
      </a>
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          PianPiano
        </div>
        {!onboarding && !alone && (
          <>
            <nav className={`nav${more ? ' open' : ''}`} aria-label={tr('Sezioni')}>
              {NAV.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  className={item.later ? 'later' : undefined}
                  aria-current={item.match.includes(route.name) ? 'page' : undefined}
                  onClick={() => navigate(item.route)}
                >
                  {item.label}
                </button>
              ))}
              <button
                type="button"
                className={`nav-more${NAV.some((n) => n.later && n.match.includes(route.name)) ? ' here' : ''}`}
                aria-expanded={more}
                onClick={() => setMore((v) => !v)}
              >
                {tr('Altro')}
              </button>
            </nav>
            <div className="header-side">
              <button
                type="button"
                className={`chip ${hears ? 'ok' : 'warn'}`}
                onClick={() => navigate({ name: 'instrument' })}
                title={tr('Apri la schermata della tastiera')}
              >
                {midi.connected
                  ? tr('Tastiera collegata: {0}', midi.selectedName ?? tr('ingresso MIDI'))
                  : mic.listening
                    ? tr('Microfono in ascolto')
                    : micSettings.enabled
                      ? tr('Microfono spento')
                      : tr('Demo (nessuna tastiera)')}
              </button>
              <span className="small muted">{tr('Profilo: {0}', profile?.name ?? '')}</span>
            </div>
          </>
        )}
      </header>
      <main id="contenuto" className="main" tabIndex={-1} ref={mainRef}>
        {!alone && !onboarding && route.name !== 'account' && (account.choice || account.trouble === 'expired' || account.trouble === 'blocked' || account.trouble === 'full') && (
          <div className="banner warn spread" role="status">
            <span>{account.choice ? tr('Manca una scelta per completare il collegamento all’account.') : troubleMessage(account.trouble ?? 'server')}</span>
            <button type="button" className="btn small" onClick={() => navigate({ name: 'account' })}>
              {tr('Apri l’account')}
            </button>
          </div>
        )}
        <ErrorBoundary resetKey={routeToHash(route)} onBack={route.name === 'dashboard' ? undefined : () => navigate({ name: 'dashboard' })}>
          <Suspense fallback={LOADING}>{onboarding ? <Onboarding /> : <Screen route={route} />}</Suspense>
        </ErrorBoundary>
      </main>
      {update && (
        <div className="banner info update-note" role="status">
          <p>{tr('È pronta una versione nuova di {0}.', APP_INFO.name)}</p>
          <button type="button" className="btn small" onClick={update}>
            {tr('Aggiorna adesso')}
          </button>
        </div>
      )}
      <footer className="app-footer">{account.phase === 'in'
          ? tr('{0} {1} · I dati sono su questo dispositivo e nel tuo account. Nessuna telemetria.', APP_INFO.name, APP_INFO.version)
          : tr('{0} {1} · I dati restano su questo dispositivo. Nessuna telemetria.', APP_INFO.name, APP_INFO.version)}{' '}
        <button type="button" className="link" onClick={() => navigate({ name: 'about' })}>
          {tr('Informazioni, privacy e licenze')}
        </button>
      </footer>
    </div>
  );
}
