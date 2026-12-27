import './ui/styles.css';
import { initI18n } from './i18n';
import { loadKeyboardLayout } from './midi/demo';

// Prima la lingua e le lettere della tastiera del computer, poi l'app: lezioni, viaggi ed etichette
// leggono le traduzioni mentre si caricano. Le lettere sono un di più: se il browser tarda a
// rispondere si parte lo stesso.
const layout = Promise.race([loadKeyboardLayout(), new Promise<void>((done) => setTimeout(done, 400))]);
void Promise.all([initI18n(), layout])
  .then(() => import('./boot'))
  .catch(() => {
    // Il resto dell'app non è arrivato (rete caduta, versione appena cambiata): meglio dirlo che lasciare la pagina vuota.
    const root = document.getElementById('root');
    if (root) root.textContent = 'PianPiano non riesce a partire: ricarica la pagina. · PianPiano could not start: reload the page.';
  });
