import { useApp, type TrainTab } from '../state';
import { Accompany } from '../train/Accompany';
import { Cold } from '../train/Cold';
import { Dynamics } from '../train/Dynamics';
import { Ear } from '../train/Ear';
import { Lights } from '../train/Lights';
import { Recordings } from '../train/Recordings';
import { RhythmGame } from '../train/RhythmGame';
import { Sight } from '../train/Sight';
import { Technique } from '../train/Technique';
import { Theory } from '../train/Theory';
import { tr } from '../../i18n';

const TABS: Array<{ id: TrainTab; title: string; text: string }> = [
  { id: 'lights', title: tr('Percorso con le luci'), text: tr('La striscia LED ti guida, poi aiuta sempre meno.') },
  { id: 'theory', title: tr('Teoria da suonare'), text: tr('Scale, intervalli e circolo delle quinte: si ascoltano, si vedono sui tasti e si provano.') },
  { id: 'sight', title: tr('Lettura a prima vista'), text: tr('Poche battute sempre nuove, al tuo livello.') },
  { id: 'ear', title: tr('Orecchio'), text: tr('Ascolti una nota o un accordo e lo ritrovi sulla tastiera.') },
  { id: 'technique', title: tr('Scale, accordi, arpeggi'), text: tr('Con le dita giuste e la velocità che cresce a poco a poco.') },
  { id: 'accompany', title: tr('Accompagnare'), text: tr('Suoni gli accordi, l’app suona il resto.') },
  { id: 'dynamics', title: tr('Piano e forte'), text: tr('Impari a controllare il tocco. Serve la tastiera collegata.') },
  { id: 'rhythm', title: tr('Ritmo'), text: tr('Ascolti un ritmo e lo ribatti su un tasto qualsiasi.') },
  { id: 'cold', title: tr('A freddo'), text: tr('Un brano che sai già, da un punto a caso e senza riscaldarti.') },
  { id: 'recordings', title: tr('Registrazioni'), text: tr('Ti registri, ti riascolti e confronti i mesi.') },
];

export function TrainScreen({ tab, pieceId }: { tab?: TrainTab; pieceId?: string }) {
  const { navigate } = useApp();
  const current = TABS.find((t) => t.id === tab);
  if (!current) {
    return (
      <div className="stack">
        <h1>{tr('Allenamento')}</h1>
        <ul className="train-list">
          {TABS.map((t) => (
            <li key={t.id}>
              <button type="button" onClick={() => navigate({ name: 'train', tab: t.id })}>
                <b>{t.title}</b>
                <span>{t.text}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  return (
    <div className="stack">
      <div className="spread">
        <div>
          <h1>{current.title}</h1>
          <p className="muted">{current.text}</p>
        </div>
        <button type="button" className="btn ghost" onClick={() => navigate({ name: 'train' })}>
          {tr('Tutti gli esercizi')}
        </button>
      </div>
      {tab === 'lights' && <Lights />}
      {tab === 'theory' && <Theory />}
      {tab === 'cold' && <Cold />}
      {tab === 'sight' && <Sight />}
      {tab === 'ear' && <Ear />}
      {tab === 'technique' && <Technique />}
      {tab === 'accompany' && <Accompany pieceId={pieceId} />}
      {tab === 'dynamics' && <Dynamics />}
      {tab === 'rhythm' && <RhythmGame />}
      {tab === 'recordings' && <Recordings />}
    </div>
  );
}
