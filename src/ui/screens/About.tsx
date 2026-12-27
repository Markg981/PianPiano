import { ACCOUNT_CONFIG, ACCOUNTS_ON } from '../../account/config';
import { APP_INFO } from '../../config';
import { tr } from '../../i18n';

interface Credit {
  name: string;
  by: string;
  license: string;
  url: string;
}
const CREDITS: Credit[] = [
  { name: 'Salamander Grand Piano V3', by: tr('Alexander Holm: suoni del pianoforte, accorciati e convertiti in MP3'), license: 'CC BY 3.0', url: 'https://github.com/sfzinstruments/SalamanderGrandPiano' },
  { name: 'Mutopia Project', by: tr('edizioni dei brani d’autore, trascritte dai volontari del progetto'), license: 'CC0 1.0', url: 'https://www.mutopiaproject.org' },
  { name: 'OpenSheetMusicDisplay', by: tr('disegno degli spartiti'), license: 'BSD-3-Clause', url: 'https://opensheetmusicdisplay.org' },
  { name: 'Basic Pitch', by: tr('Spotify: modello che riconosce le note in un file audio'), license: 'Apache-2.0', url: 'https://github.com/spotify/basic-pitch' },
  { name: 'TensorFlow.js', by: tr('Google: esegue il modello dentro il browser'), license: 'Apache-2.0', url: 'https://github.com/tensorflow/tfjs' },
  { name: 'WebXR Input Profiles', by: tr('modello tridimensionale della mano'), license: 'MIT', url: 'https://github.com/immersive-web/webxr-input-profiles' },
  { name: 'three.js', by: tr('grafica tridimensionale'), license: 'MIT', url: 'https://threejs.org' },
  { name: 'React', by: tr('interfaccia'), license: 'MIT', url: 'https://react.dev' },
  { name: 'Instrument Sans', by: tr('carattere tipografico'), license: 'SIL OFL 1.1', url: 'https://github.com/Instrument/instrument-sans' },
];

/** Il testo dell'informativa: si vede qui e nell'area «Per i grandi». */
export function PrivacyText() {
  return (
    <>
      <p>
        {ACCOUNTS_ON
          ? tr('Senza account PianPiano non raccoglie nulla e tutto resta qui. In ogni caso: nessuna pubblicità, nessuna statistica, nessun cookie.')
          : tr('PianPiano non ha un server e non raccoglie nulla: nessuna registrazione, nessuna pubblicità, nessuna statistica, nessun cookie.')}
      </p>
      <ul>
        <li>{tr('Profili, progressi, registrazioni e brani importati restano nell’archivio di questo browser. Li puoi esportare o cancellare dalle Impostazioni.')}</li>
        <li>{tr('Il microfono si accende solo se lo scegli tu. Il suono viene analizzato qui, sul momento: non viene salvato né inviato.')}</li>
        <li>{tr('I file audio da trasformare in spartito vengono analizzati su questo dispositivo, oppure dal programma che hai avviato tu sul tuo computer.')}</li>
        <li>{tr('La striscia LED riceve solo i colori da accendere, attraverso la rete di casa.')}</li>
        <li>{tr('Chi ospita la pagina web dell’app può registrare l’indirizzo di chi la apre, come succede con qualunque sito.')}</li>
      </ul>
      {ACCOUNTS_ON && <AccountPrivacy />}
    </>
  );
}

/** Che cosa cambia per chi sceglie di avere un account. Si legge anche prima di crearlo. */
export function AccountPrivacy() {
  const { owner, contact } = ACCOUNT_CONFIG;
  return (
    <>
      <h3>{tr('Se crei un account')}</h3>
      <ul>
        <li>{tr('L’account è facoltativo e lo crea un adulto. Per i bambini basta un soprannome nel profilo: non hanno email né password.')}</li>
        <li>{tr('Si conservano: la tua email, la password in forma cifrata e non leggibile, i momenti dell’accesso, e i profili con progressi, strumenti, brani importati e registrazioni (solo note, mai audio).')}</li>
        <li>{tr('Servono solo a ritrovare gli stessi dati sui tuoi dispositivi. Non vengono venduti, ceduti o usati per altro.')}</li>
        <li>{tr('Sono conservati da Supabase, il fornitore del database. Chi gestisce l’app vede email, date di iscrizione e di accesso, numero di profili e spazio occupato; può bloccare o eliminare un account. Il fornitore registra per un periodo limitato anche gli indirizzi IP di chi si collega.')}</li>
        <li>{tr('Puoi scaricare tutto in un file ed eliminare l’account quando vuoi, da solo: i dati spariscono subito dal database e, nei giorni seguenti, dalle eventuali copie di sicurezza.')}</li>
        {(owner || contact) && (
          <li>
            {tr('Responsabile dei dati:')} {owner}
            {owner && contact && ', '}
            {contact && <a href={`mailto:${contact}`}>{contact}</a>}
          </li>
        )}
      </ul>
    </>
  );
}

export function About() {
  return (
    <div className="stack">
      <h1>{tr('Informazioni')}</h1>
      <section className="card" aria-labelledby="about-app">
        <h2 id="about-app">{tr('{0}, versione {1}', APP_INFO.name, APP_INFO.version)}</h2>
        <p>{tr('Un’app per imparare a suonare la tastiera e il pianoforte a ogni età, con uno strumento collegato, con il microfono o anche solo con lo schermo.')}</p>
        <p>
          <a href={APP_INFO.repository} target="_blank" rel="noreferrer">
            {tr('Codice sorgente e segnalazioni su GitHub')}
          </a>
        </p>
      </section>
      <section className="card" aria-labelledby="about-privacy">
        <h2 id="about-privacy">{tr('Privacy')}</h2>
        <PrivacyText />
      </section>
      <section className="card" aria-labelledby="about-credits">
        <h2 id="about-credits">{tr('Riconoscimenti e licenze')}</h2>
        <p>{tr('PianPiano usa il lavoro di altre persone, che ringraziamo.')}</p>
        <ul className="list credits">
          {CREDITS.map((c) => (
            <li key={c.name}>
              <a href={c.url} target="_blank" rel="noreferrer">
                {c.name}
              </a>{' '}
              <span className="muted">
                {c.by}. {tr('Licenza: {0}.', c.license)}
              </span>
            </li>
          ))}
        </ul>
        <p>
          <a href={`${import.meta.env.BASE_URL}licenze.txt`} target="_blank" rel="noreferrer">
            {tr('Testo completo delle licenze')}
          </a>
        </p>
        <p className="small muted">{tr('Autore, fonte e licenza di ogni brano si leggono nella sua scheda, in Libreria. Gli studi originali di PianPiano sono messi a disposizione con licenza CC0 1.0.')}</p>
      </section>
      <section className="card" aria-labelledby="about-limits">
        <h2 id="about-limits">{tr('Che cosa l’app non può fare')}</h2>
        <p>{tr('L’app sente quali tasti premi e quando; con il cavo, anche con quanta forza e per quanto. Non vede mani, dita e postura, e non sostituisce l’ascolto di un insegnante: se senti dolore o tensione, fermati e chiedi a un maestro.')}</p>
      </section>
    </div>
  );
}
