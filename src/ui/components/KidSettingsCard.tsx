import { AGE_PLANS } from '../../course/ages';
import { useApp } from '../state';
import { tr } from '../../i18n';

/** Porta al viaggio dei bambini. Per i profili dei bambini è la schermata normale: qui ci si torna. */
export function KidSettingsCard() {
  const { profile, updateProfile } = useApp();
  if (!profile) return null;
  const kid = AGE_PLANS[profile.ageBand].kidShell;
  return (
    <section className="card" aria-labelledby="kid-title">
      <h2 id="kid-title">{tr('Viaggio dei bambini')}</h2>
      {kid ? (
        <p>
          {tr('Questo profilo è di un bambino e adesso sta usando l’app completa. Il viaggio a tappe con Nomo, le stelle e le figurine è sempre lì, con tutti i progressi.')}
        </p>
      ) : (
        <p>
          {tr('Una schermata a parte per i bambini: tappe brevi, una voce che legge le istruzioni, stelle, figurine e una pausa dopo pochi minuti. Per un bambino conviene creare un profilo suo, con la sua fascia d’età: così ognuno ha i suoi progressi. Qui puoi provarlo con questo profilo.')}
        </p>
      )}
      <button type="button" className="btn primary" onClick={() => void updateProfile({ kidMode: true })}>
        {kid ? tr('Torna al viaggio dei bambini') : tr('Prova il viaggio dei bambini')}
      </button>
    </section>
  );
}
