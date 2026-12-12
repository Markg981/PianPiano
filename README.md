# Piano Percorso

App web per imparare a suonare la tastiera e il pianoforte: profilo, valutazione iniziale
facoltativa, lezioni progressive, libreria di brani, import di file propri e una schermata
di pratica con tastiera guidata, spartito interattivo o entrambi.

Funziona tutta nel browser, senza server: i dati restano sul dispositivo. Lo strumento di
riferimento è la Yamaha PSR-E383, ma l'app lavora con qualunque tastiera che il browser veda
come ingresso MIDI, e si può usare anche senza tastiera in modalità demo.

> **Stato dell'hardware: nessuna tastiera reale è stata provata.** Il collegamento MIDI è
> coperto da test automatici con dispositivi simulati. La procedura per provarlo sulla
> PSR-E383 è in [Verifica manuale sulla Yamaha](#verifica-manuale-sulla-yamaha-psr-e383).

## Avvio locale

Serve Node.js 20.19 o successivo (sviluppato e provato con Node 24.22 e npm 11.19 su Windows 11).

```
npm install
npm run dev
```

Poi apri `http://localhost:5173` in **Chrome** o **Edge**. Web MIDI richiede un contesto
sicuro: `localhost` lo è già; se pubblichi l'app altrove serve HTTPS.

| Comando | Cosa fa |
| --- | --- |
| `npm run dev` | server di sviluppo su `http://localhost:5173` |
| `npm test` | tutti i test automatici (Vitest), una sola esecuzione |
| `npm run test:watch` | test in modalità continua |
| `npm run typecheck` | controllo dei tipi TypeScript |
| `npm run build` | controllo dei tipi e build di produzione in `dist/` |
| `npm run preview` | serve la build di produzione in locale |
| `npm run content:build` | rigenera i file MusicXML e il manifesto del pacchetto base |

## Che cosa c'è

- **Profili**: più profili sullo stesso dispositivo, con dati separati. Si chiedono nome o
  soprannome, fascia d'età (bambino, adolescente, adulto), esperienza, obiettivo e minuti
  disponibili. Non si chiede la data di nascita.
- **Valutazione iniziale facoltativa** (2–5 minuti): trovare alcuni tasti, imitare una
  sequenza, seguire il battito. Si può saltare o scegliere «Parto da zero».
- **Percorso**: 14 lezioni in 7 unità (orientarsi sulla tastiera, posizione della mano,
  prime sequenze, lettura in chiave di violino e di basso, ritmo e pause, due mani,
  accordi e accompagnamento). Ogni lezione ha obiettivo, spiegazione breve, esempio da
  ascoltare, esercizio guidato, mini-verifica e consiglio successivo.
- **Libreria**: 14 brani e studi, ricerca, preferiti, filtri per difficoltà, mani, durata
  e abilità, anteprima audio.
- **Import** di file MusicXML e MIDI dal dispositivo.
- **Pratica** con tre viste (tasti, spartito, entrambe) e due modalità («Aspetta che suoni»
  e «A tempo»), loop tra battute, tempo e metronomo regolabili, mani separate.
- **Strumenti**: preset, calibrazione, più strumenti per profilo, diagnostica MIDI.
- **Progressi**, copia e ripristino dei dati, eliminazione del profilo.

## La schermata di pratica

**Viste.** «Tasti», «Spartito» o «Entrambe». Cambiare vista non tocca la posizione nel
brano, il loop né il tempo: le viste leggono tutte la stessa posizione dalla sessione.

**Tastiera guidata.** Il prossimo tasto ha un contorno tratteggiato, i tasti che stai
premendo sono pieni: sono due segni diversi, non solo due colori. Mano destra: cerchio blu
con «D». Mano sinistra: quadrato arrotondato color terracotta con «S». Errore: «×». Le
etichette possono essere Do/Re/Mi, C/D/E, gradi della scala 1–7 oppure nascoste. I gradi
sono disponibili solo se il brano dichiara una tonalità maggiore o minore che non cambia;
altrimenti si usano i nomi delle note. La diteggiatura (dita 1–5) compare in una posizione
diversa e con una legenda propria, per non confonderla con i gradi.

**Spartito.** Reso con OpenSheetMusicDisplay, sempre a partire dal modello interno del
brano: se accetti una trasposizione, spartito, tasti, anteprima e valutazione usano la
stessa versione. Il cursore segue l'evento atteso e la pagina scorre solo quando serve.

**«Aspetta che suoni».** Si avanza solo quando suoni le altezze attese. Una nota sbagliata
viene segnalata e non fa avanzare. Negli accordi ogni nota deve avere il suo attacco entro
250 ms dalle altre; una nota tenuta dall'evento precedente non conta; una nota ribattuta
richiede di rilasciare e premere di nuovo. Le pause si attraversano da sole: questa modalità
allena le altezze e non dà un voto sul ritmo.

**«A tempo».** Conteggio iniziale, metronomo, cursore legato alla linea del tempo: va
avanti anche se sbagli. Alla fine vedi separati note giuste, note mancate, attacchi in più,
attacchi in anticipo e in ritardo, più da uno a tre passaggi da riprovare con un pulsante
per esercitarsi subito su quel passaggio (loop e velocità già impostati). La durata delle
pause si allena qui.

**Che cosa non viene misurato.** Dinamica, legato, uso del pedale, diteggiatura e postura.
Il MIDI non dice quale dito hai usato: l'app spiega dita e postura ma non dichiara mai di
averle valutate.

**Mani.** Nei file a due pentagrammi la mano è dedotta dal pentagramma, nei file a un
pentagramma dalla chiave. L'app lo dichiara e puoi correggerlo nelle opzioni di pratica.

### Modalità demo

Senza tastiera MIDI puoi usare la tastiera virtuale (mouse o tocco) e i tasti del computer.
La demo passa dallo stesso motore di pratica ed è sempre indicata come demo.

| Tasti del computer | Nota |
| --- | --- |
| `A S D F G H J K` | tasti bianchi a partire da un Do |
| `W E T Y U` | tasti neri |
| `Z` / `X` | ottava giù / su |

Con il mouse si preme un tasto alla volta, quindi **gli accordi non si possono suonare con
il mouse**: usa i tasti del computer o uno schermo multitocco.

## Formati supportati

| Formato | Estensioni | Che cosa ottieni |
| --- | --- | --- |
| MusicXML non compresso | `.musicxml`, `.xml` | spartito interattivo e tastiera guidata |
| MIDI standard (formato 0 e 1) | `.mid`, `.midi` | solo tastiera guidata, con scelta delle tracce |

Non supportati, con un messaggio che spiega perché: MusicXML compresso (`.mxl`), PDF, foto
e scansioni (servirebbe il riconoscimento ottico, OMR), MIDI di formato 2 o con tempo SMPTE.

I file vengono letti e validati sul dispositivo e non vengono inviati da nessuna parte.

**Limiti d'importazione** (in `src/config.ts`): 2 MB per file, 400 battute, 12 000 note,
8 parti nel file, 2 tracce MIDI scelte (una per mano).

### Sottoinsieme MusicXML

Gestiti: note, accordi, pause, alterazioni, punti di valore, legature di valore, battute,
cambi di metro standard, tonalità, più voci per pentagramma, diteggiatura 1–5 quando è
scritta, fino a due pentagrammi nella parte di pianoforte.

| Elemento | Che cosa succede |
| --- | --- |
| Ritornelli, finali alternativi, salti (D.C., D.S., Segno, Coda, Fine) | **Avviso da confermare prima della pratica**: l'ordine di esecuzione reale sarebbe diverso da quello scritto |
| Più parti | si usa una sola parte, con avviso |
| Più di due pentagrammi | si usano i primi due, con avviso |
| Abbellimenti e acciaccature | non mostrati né valutati, con avviso |
| Gruppi irregolari (terzine) | valutati; la grafia sullo spartito può essere semplificata |
| Cambi di tonalità, di chiave, di velocità | il brano resta suonabile, con avviso su ciò che cambia |
| Chiavi diverse da violino e basso, strumenti traspositori, note senza altezza, microtoni | avviso; gestione semplificata |

Errori bloccanti con messaggio leggibile: XML non valido o troncato, file che non è
MusicXML, spartito senza parti o senza note, file oltre i limiti.

### MIDI

Un file MIDI non contiene uno spartito: l'app non ne promette uno. Scegli fino a due tracce
e assegni la mano a ciascuna. La proposta iniziale (traccia più acuta a destra) si basa
solo sull'altezza media ed è dichiarata come proposta da confermare.

## Contenuti e fonti

Il pacchetto base sta in `src/content/packs/base/`: un `manifest.json` validato e 14 file
MusicXML. Ogni voce registra autore, fonte, licenza o motivo del pubblico dominio e
provenienza dell'arrangiamento. Tutti gli arrangiamenti sono stati scritti per questo
progetto a partire dalla sola melodia; nessuna edizione moderna è stata copiata.

| Brano | Livello | Fonte | Stato |
| --- | --- | --- | --- |
| Studio di prova: pausa, ribattuto e accordo | 1 | originale | originale del progetto |
| Tre note | 1 | originale | originale del progetto |
| Cinque dita | 1 | originale | originale del progetto |
| Hot Cross Buns | 1 | canto di strada inglese del Settecento | pubblico dominio |
| Passi della sinistra | 2 | originale | originale del progetto |
| Battiti e silenzi | 2 | originale | originale del progetto |
| Mary aveva un agnellino | 2 | «Mary Had a Little Lamb», versi di S. J. Hale (1830) | pubblico dominio |
| Fra Martino | 3 | «Frère Jacques», canone francese del Settecento | pubblico dominio |
| Due mani, a turno | 3 | originale | originale del progetto |
| Au clair de la lune | 3 | canzone francese del Settecento | pubblico dominio |
| Inno alla gioia | 4 | Beethoven, Sinfonia n. 9 op. 125 (1824) | pubblico dominio |
| Brilla brilla la stellina | 4 | «Ah! vous dirai-je, maman» (1761) | pubblico dominio |
| Primi accordi | 4 | originale | originale del progetto |
| Jingle Bells (ritornello) | 5 | J. L. Pierpont, «The One Horse Open Sleigh» (1857) | pubblico dominio |

Il brano di prova contiene pausa, nota ribattuta, accordo e legatura di valore, ed è quello
usato dai test del motore.

**Aggiungere un pacchetto.** Crea una cartella in `src/content/packs/<nome>/` con un
`manifest.json` nello stesso formato e i file MusicXML. L'app carica i pacchetti da sola e
li fa passare dallo stesso importatore dei file dell'utente; il motore di pratica non va
toccato. I brani del pacchetto base nascono da `src/content/pieces.ts` e si rigenerano con
`npm run content:build`.

## Tastiere e strumenti

Dispositivo MIDI, profilo dello strumento e profilo dell'allievo sono tre cose separate.
Un allievo può salvare più strumenti (per esempio 61 tasti a casa e 88 a lezione): cambiare
strumento non azzera percorso, preferiti o progressi. La trasposizione accettata per un
brano è ricordata strumento per strumento.

- La schermata «Collega la tastiera» elenca le porte MIDI con il nome dato dal sistema.
  Il nome può far *suggerire* un preset, mai applicarlo: con un'interfaccia MIDI esterna
  si legge il nome dell'interfaccia, non del modello.
- È sempre disponibile «Modello generico / Non conosco il modello».
- **Calibrazione**: premi il tasto più grave, il più acuto e, se lo conosci, il Do
  centrale. L'app salva i numeri MIDI ricevuti davvero e segnala se il Do centrale arriva
  spostato di ottava o trasposto. Va rifatta se cambi trasposizione o ottava sullo
  strumento. L'app distingue un'estensione «misurata dai tasti» da una «indicata a mano
  sullo schermo».
- **Estensione e brani**: prima della pratica l'app dice se il brano è suonabile sul tuo
  strumento o richiede tasti fuori estensione. Se una trasposizione lo fa rientrare la
  propone; non la applica mai da sola.
- **Diagnostica**: nota, numero MIDI, canale e velocity dell'ultimo evento. Sono gestiti
  Note On, Note Off e Note On con velocity zero. Il pedale di risonanza (CC64) non genera
  attacchi e non fa risultare premuti i tasti rilasciati.
- **Disconnessione durante la pratica**: pausa, azzeramento dei tasti premuti, posizione
  conservata.

Preset inclusi (`src/instruments/presets.ts`, solo dati): Yamaha PSR-E383, generiche da
25, 49, 61, 76 e 88 tasti. Per aggiungere un modello basta una voce in quell'elenco. Tutte
le estensioni dei preset sono valori tipici **presunti**, da confermare con la calibrazione.

**Nomi delle ottave.** L'app chiama Do4 il Do centrale (MIDI 60). Yamaha nei suoi manuali
usa un'altra numerazione (il Do centrale è C3): ciò che il manuale chiama C1–C6 nell'app
compare come Do2–Do7. Per evitare equivoci l'app mostra sempre anche il numero MIDI.

### Yamaha PSR-E383: che cosa dicono i manuali ufficiali

Informazioni tratte dai PDF ufficiali Yamaha elencati sotto, consultati il 12 dicembre 2026.

- Tastiera a 61 tasti.
- Si collega al computer dalla presa **[USB TO HOST]** con un cavo USB di tipo A-B. Il
  cavo non è incluso. Il manuale chiede un cavo sotto i 3 metri e avverte che i cavi
  USB 3.0 non si possono usare.
- La presa trasporta sia MIDI sia audio. **Per il MIDI non serve installare driver**:
  bastano quelli standard del sistema operativo. Lo «Yamaha Steinberg USB Driver» riguarda
  solo l'audio USB su Windows e a questa app non serve.
- Il manuale raccomanda di collegare prima lo strumento e poi il computer, di chiudere le
  applicazioni prima di collegare o scollegare il cavo, e di attendere almeno 6 secondi
  tra spegnimento e riaccensione o tra scollegamento e ricollegamento.
- Prese sul retro elencate: SUSTAIN, USB TO HOST, AUX IN, PHONES/OUTPUT, DC IN. I manuali
  consultati **non elencano porte MIDI DIN né Bluetooth**.
- Il pedale (interruttore a pedale, venduto a parte) va nella presa [SUSTAIN].
- Funzioni citate: 001 «Transpose» (da −12 a +12), 006 «Main Voice Octave» (da −2 a +2),
  041 «Local Control» (predefinita: On).
- Durante la riproduzione di Stili o Song lo strumento può inviare altri dati MIDI.

**Da verificare sullo strumento**, perché i manuali consultati non lo dicono:

1. I numeri MIDI dei tasti estremi. Il preset presume 36 e 96.
2. Se «Transpose» e «Octave» cambiano anche i numeri MIDI trasmessi.
3. Il nome con cui la porta compare nel browser e il canale di trasmissione.
4. La numerazione esatta delle funzioni audio USB (044–046).

Fonti:
[Owner's Manual](https://usa.yamaha.com/files/download/other_assets/9/2289099/PSR-E383_OM_En_C0.pdf),
[Reference Manual](https://usa.yamaha.com/files/download/other_assets/1/2301411/PSR-E383_reference_manual_Sv_B0_web.pdf)
(trovato solo in edizione svedese),
[Data List](https://usa.yamaha.com/files/download/other_assets/1/2293841/PSR-E383_DL_EnFrEsDeZhRu_A0_web.pdf),
[Computer-related Operations](https://manual.yamaha.com/mi/common/computer/en/computer_en_rm_y0.files/computer_en_rm_y0.pdf).

### Compatibilità: provato, simulato, previsto

| Categoria | Che cosa comprende |
| --- | --- |
| **Provato fisicamente** | Nessun modello. Nemmeno la PSR-E383. |
| **Simulato nei test automatici** | Tastiere da 25, 49, 61, 76 e 88 tasti; un dispositivo dal nome sconosciuto; cambio di strumento durante lo stesso percorso; calibrazione; note fuori estensione; disconnessione; Note On con velocity zero; pedale di risonanza. |
| **Previsto tramite Web MIDI** | Qualunque tastiera, pianoforte digitale o controller che il sistema e il browser espongono come ingresso MIDI: USB-MIDI, oppure MIDI DIN attraverso un'interfaccia USB-MIDI. |

Bluetooth MIDI non è promesso: funziona solo se il sistema lo espone al browser come
ingresso MIDI, e va verificato caso per caso. Una tastiera senza uscita MIDI non può essere
riconosciuta; restano la guida visiva e la modalità demo.

Browser: l'app è pensata per Chrome ed Edge su computer. Se il browser non offre Web MIDI,
o il permesso viene negato, l'app lo dice e resta utilizzabile in demo. Su tablet non si
dà per scontato che Web MIDI ci sia.

## Verifica manuale sulla Yamaha PSR-E383

Tempo previsto: una decina di minuti. Segna ogni punto come riuscito o no.

1. **Collega la tastiera.** Cavo USB A-B dalla presa [USB TO HOST] al computer, prima lato
   strumento. Accendi la tastiera. Lascia «Transpose» e «Octave» a zero.
2. **Apri il browser.** Avvia `npm run dev` e apri `http://localhost:5173` in Chrome o Edge.
3. **Seleziona l'ingresso.** Vai su «Tastiera», premi «Cerca la tastiera» e consenti
   l'uso dei dispositivi MIDI. Scegli la porta e annota il suo nome. Deve comparire
   «Collegata:» seguito dal nome della porta.
4. **Verifica un Do.** Premi il Do centrale: l'app deve mostrare Do4 e numero MIDI 60.
   Annota canale e velocity dalla diagnostica. Se il numero è diverso, trasposizione o
   ottava non sono a zero.
5. **Misura l'estensione.** In «Aggiungi uno strumento» scegli «Yamaha PSR-E383», poi usa
   «Misura l'estensione»: tasto più grave, più acuto, Do centrale. Attesi 36 e 96; se
   arrivano altri numeri l'app salva quelli veri.
6. **Nota sbagliata.** Apri «Studio di prova» in «Aspetta che suoni» e premi un tasto
   diverso da quello indicato: deve comparire l'errore e il cursore non deve muoversi.
7. **Nota giusta.** Premi il tasto indicato: il cursore avanza su spartito e tastiera.
   Sulla nota ribattuta, tenere premuto non deve bastare.
8. **Accordo.** All'accordo premi una sola nota: non si avanza. Premi tutte le note
   insieme: si avanza.
9. **Disconnessione.** Durante la pratica stacca il cavo: l'app deve mettersi in pausa,
   non mostrare tasti premuti e conservare la posizione. Ricollega dopo almeno 6 secondi;
   se la tastiera non ricompare da sola premi «Cerca di nuovo», poi riprendi dallo stesso
   punto.

Controlli in più, utili:

- **Pedale**, se lo hai: tenendolo premuto, rilascia un tasto. Il tasto non deve restare
  premuto nell'app e il pedale da solo non deve far avanzare.
- **Transpose e Octave**: cambia un valore, premi il Do centrale e guarda se il numero
  MIDI cambia. Così si chiude il punto 2 dell'elenco «Da verificare».
- **Stili e Song fermi**: se li avvii, controlla nella diagnostica se arrivano eventi che
  non hai suonato.
- **«A tempo»**: suona un brano con il metronomo e controlla che anticipo e ritardo
  rispecchino quello che senti. La tolleranza è in `src/config.ts`.
- **Suono**: con «Local Control» su On la tastiera suona da sola. Il suono del computer
  per i tasti MIDI è spento in partenza, per non sentirlo doppio; si accende dalle
  impostazioni se usi un controller senza suoni propri.

## Percorso adattivo

Regole esplicite, non un chatbot. Stanno in `src/adaptive/rules.ts` e le soglie in
`src/config.ts`. L'app mostra sempre il motivo della proposta.

| Situazione rilevata | Proposta |
| --- | --- |
| Errori concentrati nelle stesse battute (almeno il 60% in una o due battute) | loop breve su quelle battute |
| Altezze giuste ma attacchi irregolari | lo stesso passaggio a velocità ridotta (× 0,75) |
| Esecuzione stabile per due tentativi | meno aiuti o tempo più alto (× 1,1) |
| Difficoltà a due mani, se le parti sono identificate | mani separate |

L'età serve solo per il tono dei testi e la durata predefinita della sessione (10, 15 o
20 minuti). Il livello non viene dedotto dall'età. Rallentare o chiedere un aiuto non
abbassa il risultato.

## Dati e privacy

- Tutto sta in IndexedDB nel browser: profili, strumenti, impostazioni, risultati, brani
  importati.
- **Nessuna telemetria e nessuna chiamata di rete** dal codice dell'app. Gli unici
  indirizzi esterni sono i link ai manuali Yamaha, che si aprono solo se li clicchi.
- «Esporta tutti i dati» crea un file JSON con versione dello schema. Il ripristino valida
  il file prima di scrivere.
- Eliminando un profilo si eliminano i suoi dati e solo i suoi.
- Cancellare i dati del sito dal browser cancella tutto: esporta una copia prima.

## Architettura

```
src/
  music/        modello normalizzato, import MusicXML e MIDI, trasposizione, estensione
  engine/       «Aspetta che suoni», «A tempo», sessione, metronomo, passaggi da riprovare
  midi/         messaggi MIDI, ingresso note, accesso Web MIDI, dispositivi simulati, demo
  instruments/  preset (dati) e calibrazione
  score/        corrispondenza tra posizione musicale e cursore dello spartito
  audio/        sintesi Web Audio per anteprima, metronomo e tastiera virtuale
  content/      lezioni, valutazione iniziale, pacchetti di brani
  adaptive/     regole del percorso
  storage/      IndexedDB, copia e ripristino
  ui/           schermate e componenti React
tests/          test Vitest
tools/          generatore dei contenuti
```

Un solo modello musicale: posizioni in quarti, battute, tempo, durate, altezze MIDI,
parti, mano e diteggiatura quando ci sono, identificativi stabili. Il motore valuta numeri
MIDI, mai etichette di testo. Ingresso MIDI e orologio sono interfacce: nei test si usano
un dispositivo finto e un orologio simulato.

Stack: TypeScript, React 19, Vite 7, Vitest, `idb`. Nessun backend, niente Electron, cloud
o autenticazione.

## Test automatici

`npm test` esegue 209 test in 11 file.

| File | Che cosa copre |
| --- | --- |
| `tests/midi.test.ts` | Note On, Note Off, velocity zero, pedale, permesso negato, più porte, disconnessione, percorso dalla tastiera al motore |
| `tests/wait.test.ts` | nota sbagliata che non avanza, nota giusta che avanza, accordo incompleto, ribattuti, pause, legature |
| `tests/timed.test.ts` | conteggio separato di errori di altezza e di ritmo con orologio simulato, passaggi da riprovare |
| `tests/session.test.ts` | cambio di vista senza perdere posizione, loop tra battute, ripresa, disconnessione |
| `tests/cursor.test.ts` | sincronizzazione tra cursore e tastiera, metronomo, anteprima |
| `tests/musicxml.test.ts` | lettura e scrittura, file non validi, elementi non gestiti |
| `tests/import.test.ts` | file MIDI, riconoscimento del formato, limiti, messaggi d'errore |
| `tests/instruments.test.ts` | preset, calibrazione con 25, 49, 61, 76 e 88 tasti, dispositivo sconosciuto, note fuori estensione, trasposizione |
| `tests/storage.test.ts` | salvataggio e ripristino, isolamento tra profili, cambio di strumento, copia dei dati |
| `tests/content.test.ts` | pacchetto base, manifesto, libreria, lezioni, valutazione iniziale |
| `tests/adaptive.test.ts` | regole del percorso |

## Ipotesi e decisioni

- **Estensione della PSR-E383**: 61 tasti da MIDI 36 a 96, valore tipico non dichiarato
  esplicitamente dai manuali. Il preset è marcato come presunto.
- **Lo spartito è sempre ricostruito dal modello interno**, non dal file originale: una
  sola versione del brano per tutte le viste. In cambio la grafia può differire in
  dettagli dall'originale (per esempio nei gruppi irregolari).
- **Un solo tempo per brano** durante la pratica, scelto da te; i cambi di velocità
  scritti nel file sono segnalati e ignorati.
- **Risultati salvati**: un brano conta come completato solo se suonato per intero, senza
  loop e con tutte le mani previste. Un loop o una mano sola restano esercizio.
- **Suono**: sintesi semplice con Web Audio, pensata per orientarsi. Non è un pianoforte
  campionato.
- **Licenza dei contenuti originali**: indicata come CC0 1.0 nel manifesto. È una scelta
  provvisoria, modificabile in `src/content/pieces.ts`. Il codice non ha ancora una
  licenza dichiarata.
- **OpenSheetMusicDisplay 3.0.0** (licenza BSD-3-Clause) scelto dopo una prova tecnica nel
  browser: cursore e battute corrispondono agli eventi attesi su un brano a un pentagramma
  con accordi, legatura e pause e su un brano a due pentagrammi. Viene caricato solo
  quando serve lo spartito (circa 1,5 MB, 404 kB compresso).

## Limiti noti

- Nessuna prova con hardware reale, su nessun browser.
- «A tempo» ha bisogno che la scheda sia in primo piano: i browser rallentano le schede
  nascoste e il cursore si ferma.
- La latenza del sistema non è compensata: la tolleranza per «a tempo» è fissa (90 ms) e
  si cambia in `src/config.ts`, non dall'interfaccia.
- Con il mouse la demo non può suonare accordi.
- Copia e ripristino dei dati sono coperti dai test automatici; nell'interfaccia non sono
  stati provati a mano.
- L'import di un MusicXML e l'applicazione di una trasposizione sono stati provati anche
  nell'interfaccia, in modalità demo. Il file è stato consegnato al campo di scelta da uno
  script: la finestra di selezione del sistema operativo e l'import di un file MIDI non
  sono stati provati a mano.
- Nessun controllo automatico dell'accessibilità con strumenti dedicati: contrasto, focus
  visibile, riduzione del movimento e nomi accessibili sono stati curati a mano.

## Fuori da questa versione

- MusicXML compresso (`.mxl`), PDF, foto e scansioni (OMR).
- Ritornelli, finali alternativi e salti eseguiti nell'ordine reale.
- Riconoscimento delle note dal microfono.
- Valutazione di dinamica, legato e pedale.
- Spartito generato da file MIDI.
- Sincronizzazione tra dispositivi, account, cloud.
- Installazione come app (PWA) e uso offline garantito.
- Preset verificati per altri modelli.
