import { tr } from '../i18n';

/** Avvertenze comuni a più lezioni: ciò che la lezione spiega ma l'app non può valutare. */

export const FINGERS_NOTE =
  tr('L\'app riceve solo quali tasti premi: non può vedere quali dita usi né la postura. ') +
  tr('Le indicazioni su dita e posizione sono consigli da controllare da te, o con un insegnante.');

/** Ciò che riguarda la durata e il peso di ogni nota: l'app riceve gli attacchi, il resto si ascolta. */
export const TOUCH_NOTE =
  tr('Con il microfono l’app non può sapere quando lasci un tasto: legato e staccato vengono misurati solo con la tastiera collegata con il cavo, e li trovi nel risultato alla voce «Il tocco». In ogni caso ascoltati: «Guarda e ascolta» ti fa sentire come dovrebbe suonare.');

export const DYNAMICS_NOTE =
  tr('La dinamica si misura solo con la tastiera collegata con il cavo e con la risposta al tocco attiva: dal microfono la forza di una nota non si riconosce in modo affidabile. La trovi nel risultato alla voce «La dinamica». In ogni caso ascoltati: chi ascolta deve accorgersi del cambio.');

export const BALANCE_NOTE = tr('L’app non misura quanto forte suona ciascuna mano: l’equilibrio tra melodia e accompagnamento lo ascolti tu.');
