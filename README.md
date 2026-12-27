# PianPiano

App web per imparare a suonare la tastiera e il pianoforte: profilo, valutazione iniziale
facoltativa, lezioni progressive, libreria di brani, import di file propri e una schermata
di pratica con tastiera guidata, spartito interattivo o entrambi.

Funziona tutta nel browser, senza server: i dati restano sul dispositivo. Lo strumento di
riferimento è la Yamaha PSR-E383, ma l'app lavora con qualunque tastiera che il browser veda
come ingresso MIDI; con un pianoforte acustico o una tastiera senza uscita MIDI ascolta le
note [dal microfono](#microfono). Si può usare anche senza strumento, in modalità demo.

> **Stato dell'hardware: nessuna tastiera reale e nessun microfono reale sono stati provati.**
> Il collegamento MIDI è coperto da test automatici con dispositivi simulati; l'ascolto dal
> microfono è stato misurato su esecuzioni simulate e provato in Chrome con un file audio al
> posto del microfono. La procedura per provare la PSR-E383 è in
> [Verifica manuale sulla Yamaha](#verifica-manuale-sulla-yamaha-psr-e383); che cosa
> controllare con il microfono è in [Microfono](#microfono).

## Avvio locale

Serve Node.js 22.22 (oppure 24.15) o successivo (sviluppato e provato con Node 24.22 e npm 11.19 su Windows 11).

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
| `npm run check` | tipi, test e build in fila: lo stesso controllo che gira su GitHub a ogni push |
| `npm run preview` | serve la build di produzione in locale |
| `npm run audio` | servizio che trasforma l'audio in note (serve Python 3.10–3.13) |
| `npm run test:e2e` | prove nel browser con Playwright (la prima volta: `npx playwright install chromium`) |
| `npm run content:build` | rigenera i file MusicXML e il manifesto del pacchetto base |

## Versione online

`.github/workflows/pages.yml` pubblica l'app su GitHub Pages a ogni push su `main`, dopo aver ripetuto
tipi, test e build. Va accesa una volta sola: **Settings → Pages → Build and deployment → Source:
«GitHub Actions»**, poi Actions → «Pubblicazione» → «Run workflow». Finché non è accesa il lavoro
finisce con un avviso e non pubblica nulla. L'indirizzo è `https://<utente>.github.io/PianPiano/`.

Dalla versione online l'app si installa anche sul telefono. Funziona tutto tranne il servizio audio in
Python, che resta sul computer: al suo posto l'audio si trasforma [nel dispositivo](#nel-dispositivo-anche-sul-telefono).
Un telefono collegato con il cavo a una tastiera MIDI vuole Android con Chrome; su iPhone il browser non
offre Web MIDI e resta il microfono.

## Che cosa c'è

- **Profili**: più profili sullo stesso dispositivo, con dati separati. Si chiedono nome o
  soprannome, fascia d'età (4–6 anni, 7–11, 12–17, adulto), esperienza, obiettivo e minuti
  disponibili. Non si chiede la data di nascita.
- **Percorso modellato sull'età**: la fascia decide com'è fatto il corso. I bambini hanno un
  viaggio a tappe tutto loro; ragazzi e adulti l'app completa, con i traguardi. Vedi
  [Età e viaggio dei bambini](#età-e-viaggio-dei-bambini).
- **Valutazione iniziale facoltativa** (2–5 minuti): trovare alcuni tasti, imitare una
  sequenza, seguire il battito. Si può saltare o scegliere «Parto da zero».
- **Percorso**: 64 lezioni in 32 unità, dai gruppi di tasti neri ai brani d'autore. Ogni lezione ha
  obiettivo, spiegazione breve, esempio da ascoltare, esercizio guidato, mini-verifica e consiglio
  successivo.
- **Programma per livelli**: otto livelli, ognuno con le sue lezioni, brani di repertorio a
  scelta, tecnica, lettura e orecchio, e «Il consiglio del maestro». Dice che cosa manca per
  passare al livello dopo, senza bloccare nulla. Un livello superato dà un attestato da
  scaricare. Vedi [Il corso](#il-corso-livelli-e-metodo).
- **Ritornelli, prima e seconda volta, Da Capo al Fine**: si suonano nell'ordine giusto, e sullo
  spartito il cursore torna indietro.
- **Dinamica scritta** (p, mf, f, forcelle): si sente in «Guarda e ascolta» e, con il cavo, viene misurata.
- **Legato e staccato**: archi e puntini sono scritti sullo spartito, si sentono in «Guarda e
  ascolta» e, con la tastiera collegata con il cavo, vengono misurati («Il tocco»).
- **Libreria**: 70 brani e studi, 19 dei quali da edizioni d'autore verificate; ricerca, preferiti, filtri per difficoltà, mani, durata
  e abilità, anteprima audio.
- **Import** di file MusicXML e MIDI dal dispositivo. I MIDI vengono trascritti in spartito.
- **Da audio a spartito** (MP3, WAV, M4A, FLAC, OGG…): tre versioni per difficoltà, direttamente nel
  dispositivo (anche sul telefono) oppure, più preciso, con un servizio Python sul computer.
- **Catalogo per difficoltà**: ogni brano ha un livello da 1 a 10, con il motivo.
- **Mani sulla tastiera** e **«Guarda e ascolta»**: si vede quale dito preme quale tasto.
- **Due modi di farsi sentire**: con il cavo (Web MIDI) oppure con il [microfono](#microfono),
  per pianoforti acustici e tastiere senza uscita MIDI.
- **Striscia LED** facoltativa sopra i tasti, con un Raspberry Pi e un codice che la protegge.
- **Suono di pianoforte**: un pianoforte a coda registrato nota per nota, con due tocchi;
  in alternativa il timbro sintetico, che non scarica nulla.
- **Pratica** con tre viste (tasti, spartito, entrambe) e due modalità («Aspetta che suoni»
  e «A tempo»), loop tra battute, tempo e metronomo regolabili, mani separate.
- **Sessione del giorno**: una scaletta che sta nei minuti scelti e si spunta da sola.
- **Impara a pezzi**: il brano diviso in frasi, una mano alla volta, poi insieme, poi intero.
- **Aiuti che spariscono**: «Tutti», «Tasti», «Pochi», «Nessuno».
- **Ripasso mirato**: i passaggi sbagliati tornano dopo 1, 3, 7, 16 e 35 giorni.
- **Allenamento**: lettura a prima vista, orecchio, scale/accordi/arpeggi, accompagnamento,
  piano e forte, ritmo, registrazioni.
- **Base musicale** in «A tempo»: batteria, basso e accordi.
- **Viaggio dei bambini**: una mappa di tappe brevi con la mascotte Nomo, la voce, stelle,
  figurine, un concerto con diploma da stampare e l'area «Per i grandi».
- **Traguardi** per ragazzi e adulti: quindici, legati a ciò che si è imparato e ai giorni
  in cui si è suonato. Non scadono.
- **Strumenti**: preset, calibrazione, più strumenti per profilo, diagnostica MIDI.
- **Ritmo settimanale**: quanti giorni hai suonato, con un obiettivo scelto da te. Ogni settimana
  ricomincia; non ci sono serie da non interrompere.
- **Taratura del ritardo** di cuffie, altoparlanti e ingresso, in «Tastiera».
- **Registrazioni** da scaricare come MIDI o WAV.
- **Schermo intero** per suonare, barra in basso sul telefono, e schermo che resta acceso mentre si suona.
- **Informazioni**: versione, privacy, ringraziamenti e licenze, che cosa l'app non sa fare.
- **Progressi**, copia e ripristino dei dati, eliminazione del profilo.
- **Un indirizzo per ogni schermata**: il tasto Indietro del browser funziona e ricaricando
  la pagina si resta dove si era.
- **Installabile**: da Chrome o Edge, «Installa PianPiano» la apre in una finestra sua, con la
  sua icona.
- **Senza rete**: la versione costruita con `npm run build` tiene in memoria tutti i suoi
  file e avvisa quando è pronta una versione nuova. Vedi [Uso senza rete](#uso-senza-rete).
- **Sei lingue**: italiano, inglese, spagnolo, francese, tedesco e portoghese, con i nomi delle
  note, la voce di Nomo e i titoli dei brani nella lingua scelta. Vedi [Lingue](#lingue).

## Come si impara

La logica sta in `src/training/`, senza dipendenze dall'interfaccia, ed è coperta da
`tests/training.test.ts` e `tests/recordings.test.ts`.

| File | Che cosa decide |
| --- | --- |
| `daily.ts` | la scaletta del giorno: si fissa alla prima apertura e resta quella fino a sera |
| `learn.ts` | le frasi (da 1 a 4 battute) e le tappe; quando una tappa è superata |
| `excerpt.ts` | ritaglia alcune battute come brano a sé, legature comprese |
| `aids.ts` | che cosa si vede a ogni livello di aiuto e quando proporre di cambiarlo |
| `review.ts` | gli intervalli del ripasso; un errore riporta al giorno dopo |
| `sight.ts`, `ear.ts`, `technique.ts`, `rhythm.ts` | gli esercizi generati e i loro livelli |
| `harmony.ts` | gli accordi di un brano, la base e l'accompagnamento |
| `dynamics.ts` | la forza del tocco, misurata rispetto al tuo piano e al tuo forte |
| `recorder.ts` | le registrazioni: note, durata e forza, non audio |

Limiti da conoscere: gli accordi di un brano sono ricavati dalle note, uno per battuta, quindi
possono differire da quelli originali; piano e forte richiedono una tastiera con risposta al
tocco attiva; la voce del viaggio dei bambini usa le voci italiane installate nel computer.

L'archivio locale passa alla versione 2 (registrazioni) e conserva i dati già presenti.

## Il corso: livelli e metodo

Il corso è pensato per chi studia senza insegnante, a qualunque età. Le lezioni restano tutte
aperte; a dare una direzione è il **programma per livelli** (`src/course/levels.ts`), costruito
come il programma di un corso di base: per superare un livello non basta finire le lezioni,
servono anche brani portati fino in fondo, tecnica, lettura e orecchio.

| Livello | Unità | Alla fine | Per superarlo, oltre alle 8 lezioni |
| --- | --- | --- | --- |
| 1 · Primi passi | 1–4 | ti orienti sui tasti, suoni con le cinque dita, leggi le prime note | 2 brani a scelta su 5; lettura a prima vista livello 2 |
| 2 · Ritmo e due mani | 5–8 | tieni il battito, conti le pause, suoni a mani unite, primi accordi | 3 brani a scelta su 11, in «A tempo»; lettura 3; orecchio 2 |
| 3 · Scale, tonalità e accordi | 9–12 | scala di Do, Sol maggiore, tre accordi, tempo in tre | 3 brani a scelta su 10, in «A tempo»; scala di Do a 72 BPM; lettura 5; orecchio 3 |
| 4 · Espressione e stile | 13–16 | legato e staccato, La minore, Fa maggiore, accordi spezzati e basso albertino | 3 brani a scelta su 9, in «A tempo»; scala di Fa a 80 BPM; lettura 6; orecchio 4 |
| 5 · Ritmo vivo | 17–20 | semicrome, ritmo puntato, sincope, sei ottavi, terzine | 3 brani su 9; scala di Sol a 88 BPM; lettura 7; orecchio 4 |
| 6 · Tonalità nuove | 21–24 | Re e Si bemolle maggiore, Sol, Re e Mi minore, rivolti e cadenze | 3 brani su 7; scala di Re a 88 BPM; lettura 7; orecchio 5 |
| 7 · Due voci e forma | 25–28 | mani indipendenti, canone, nota tenuta, ritornelli e Da Capo, dinamica scritta | 3 brani su 9; scala di Mi minore a 88 BPM; lettura 8; orecchio 5 |
| 8 · Velocità e stile | 29–32 | scale a mani unite, arpeggi, abbellimenti, salti, settime, metodo di studio | 3 brani su 9; scala di Si bemolle a 96 BPM; lettura 8; orecchio 5 |

**Dove arriva, e dove no.** Alla fine si affrontano brani come la prima parte di «Per Elisa», una sonatina di
Clementi, il Preludio in Do di Bach e gli studi op. 100 di Burgmüller: un livello intermedio. Il corso
**non insegna il pedale** (compare solo dove serve dire che non si misura) e non sostituisce un
insegnante per postura, suono e interpretazione.

Il tempo della scala segue la fascia d'età (per i bambini è più basso, come gli altri tempi) e
basta una mano sola. Un livello superato resta superato, con la sua data, anche se poi
l'archivio scarta i tentativi più vecchi. «Oggi» mostra il livello in corso e la prossima cosa
da fare; «Lezioni» è divisa per livelli, ognuno con il suo programma.

Le scelte didattiche, e da dove vengono:

- **Un programma con più voci, non solo lezioni.** È la struttura dei programmi dei corsi di
  base dei conservatori italiani e degli esami per gradi (brani, scale, lettura a prima vista,
  prove d'orecchio): saper suonare non coincide con l'aver finito un libro.
- **Repertorio a scelta.** Scegliere che cosa suonare è il modo più semplice di sostenere
  l'autonomia, che nella ricerca sulla motivazione allo studio dello strumento è legata a
  quanto e quanto volentieri si studia. Ogni livello propone più brani di quanti ne chieda.
- **Prima l'orecchio e le mani, poi la lettura** per i più piccoli: nel loro viaggio le note
  scritte arrivano all'ottavo mondo, dopo sette mondi di imitazione, canzoni, ritmo e una
  prima melodia inventata. È l'ordine
  dei metodi per l'infanzia (ascolto, piccoli passi, ripetizione; note fuori dal rigo prima
  del pentagramma).
- **Poco e spesso, e a rotazione.** La sessione del giorno mescola riscaldamento, lezione
  nuova, lettura e ripasso invece di ripetere a lungo la stessa cosa: in uno studio su dieci
  clarinettisti avanzati, dove i giudici hanno visto una differenza, le esecuzioni preparate
  alternando i brani erano migliori di quelle preparate a blocchi (i giudizi non erano
  uniformi, e riguarda musicisti esperti: per i principianti è un'indicazione, non una prova).
- **L'ordine degli argomenti** dopo i primi accordi è quello dei metodi per principianti e dei
  primi studi classici: articolazione, modo minore, una nuova tonalità con un bemolle, poi
  l'accompagnamento che si muove, fino al basso albertino delle sonatine.
- **Inventare.** Nei viaggi dei bambini ci sono tappe in cui si compone una melodia: analisi,
  creatività ed espressione stanno insieme fin dall'inizio.

Tutto questo viene da metodi pubblicati e da studi, non da prove con allievi veri: il corso
nuovo non è stato provato da persone che stanno imparando.

Fonti consultate:

- programmi dei corsi di base e propedeutici di pianoforte dei conservatori di Potenza,
  «L. Perosi» e Perugia (scale, studi, Bach, sonatine, lettura a prima vista);
- ABRSM, programma d'esame di pianoforte 2025 e 2026 (tre brani, scale e arpeggi, lettura a
  prima vista, prove d'orecchio);
- Faber Piano Adventures, pagine del metodo: corsi diversi per fasce d'età e principio «ACE»
  (analisi, creatività, espressione);
- Frances Clark (lettura per intervalli, note di riferimento, notazione fuori dal rigo) e
  metodo Suzuki (ascolto, piccoli passi, ripetizione, lettura rimandata);
- C. E. Carter e J. A. Grahn, «Optimizing Music Learning: Exploring How Blocked and Interleaved
  Practice Schedules Affect Advanced Performance», *Frontiers in Psychology*, 2016;
- P. Evans, «Self-determination theory: An approach to motivation in music education»,
  *Musicae Scientiae*, 2015, e A. Bonneville-Roussy e P. Evans, 2024, sul sostegno
  all'autonomia nello studio dello strumento.

### Ritornelli e dinamica

Il modello interno contiene il brano **svolto**, nell'ordine in cui si suona; ogni battuta ricorda quale
battuta scritta è e a quale passaggio (`Measure.written`, `Measure.pass`), e lo spartito mostra la
forma compatta (`src/music/form.ts`). Così loop, valutazione e ripasso non devono sapere nulla dei
ritornelli. Segno e Coda non sono gestiti: il brano si suona nell'ordine scritto, con un avviso.

«La dinamica» (`src/engine/dynamics.ts`) confronta la forza media dei tratti scritti piano e forte e
l'andamento delle forcelle. Serve il cavo, la risposta al tocco attiva e almeno tre note per tratto. È una
misura a parte: non cambia gli altri risultati. Le soglie sono scelte a tavolino.

### Legato e staccato: «Il tocco»

Gli spartiti possono portare **archi di legato** e **puntini di staccato**. Nei contenuti
dell'app si scrivono nella notazione testuale di `src/content/dsl.ts`: `(C4:q D4:q E4:h)` è un
arco, `G4:q!` una nota staccata. Dai MusicXML importati si leggono gli archi del primo livello
(`<slur number="1">`) e `<staccato/>`. «Guarda e ascolta» e gli esempi delle lezioni suonano
le note staccate per il 40% del loro valore.

Con la tastiera collegata con il cavo l'app riceve anche l'istante in cui un tasto viene
lasciato, e può misurare quello che lo spartito chiede (`src/engine/touch.ts`):

- **sotto un arco**, due note sono unite se tra lo stacco della prima e l'attacco della
  seconda passano al massimo 70 ms (un tasto ancora giù vale come unito). Le note ribattute
  e i passaggi con una pausa in mezzo non contano;
- **con il puntino**, una nota è corta se resta giù al massimo per metà del suo valore al
  tempo scelto, e comunque non si chiede meno di 220 ms.

Il risultato compare alla voce «Il tocco», con un consiglio quando riesce meno dell'80% dei
passaggi. Servono almeno tre passaggi misurati. È una misura a parte: non cambia il conteggio
delle note giuste né quello del ritmo, e una lezione risulta completata anche se il tocco non
è riuscito. Con il microfono, con la tastiera a schermo o con i tasti del computer non si
misura nulla, e l'app lo dice. Le soglie sono in `TOUCH_CONFIG` e sono state scelte a
tavolino: non sono state tarate su esecuzioni di persone vere.

## Età e viaggio dei bambini

La fascia d'età si sceglie nel profilo e si può cambiare in ogni momento. Che cosa cambia è
scritto in un posto solo, `src/course/ages.ts`:

| Fascia | Che cosa trova | Sessione | Tempo degli esercizi |
| --- | --- | --- | --- |
| 4–6 anni | viaggio dei bambini senza testo da leggere: voce, colori, imitazione | 5 minuti | 85% |
| 7–11 anni | viaggio dei bambini con le 64 lezioni, lo spartito e i brani | 10 minuti | 90% |
| 12–17 anni | app completa, tono diretto, traguardi | 15 minuti | 100% |
| Adulto | app completa, spiegazioni estese, traguardi | 20 minuti | 100% |

**Il viaggio.** `src/course/journey.ts` descrive i due viaggi come dati: mondi, tappe e che cosa
si fa in ogni tappa. La mappa è un pentagramma e ogni tappa è una nota di una melodia: finite le
tappe, «Ascolta la tua canzone» la suona. Per i piccoli sono 45 tappe in 9 mondi (tasti neri e
bianchi, suoni alti e bassi, eco, ritmo, numeri delle dita, prime canzoni su otto tasti
colorati; poi passi e salti, le prime note sul rigo e un gran concerto, con due melodie da
inventare); per i 7–11 anni 133 tappe in 32 mondi, con tutte le lezioni del percorso in forma
breve (scopri, prova, sfida), le note sul rigo, i brani della libreria e melodie da inventare.
Nelle lezioni su legato e staccato, dopo la prova Nomo dice quante note si sono tenute per
mano e quante hanno rimbalzato (solo con la tastiera collegata con il cavo).

**Stelle e figurine.** Ogni tappa dà da una a tre stelle, che non diminuiscono mai rifacendola.
Le figurine (`src/course/rewards.ts`) premiano ciò che si è imparato e i giorni *diversi* in cui
si è suonato: non c'è nessuna serie di giorni consecutivi da non interrompere, e saltare un
giorno non toglie nulla. È una scelta voluta, per non mettere ansia a un bambino.

**Nomo** è la mascotte (un metronomo), disegnata per l'app. Legge le istruzioni con la voce del
browser: servono voci italiane installate nel sistema. Da «Per i grandi» si sceglie quale voce
usare, la velocità (lenta, normale, svelta), la si prova o la si spegne. In Edge le voci
«Online (Natural)» sono di solito le più gradevoli.

**La pausa.** Passati i minuti della sessione, alla fine di una tappa Nomo propone di fermarsi.
Si può continuare, ma la proposta resta.

**Per i grandi.** Dietro una moltiplicazione: che cosa sta imparando il bambino, quanti giorni
ha suonato in settimana, durata della sessione, fascia d'età, voce, «Apri tutte le tappe»,
collegamento della tastiera e passaggio all'app completa. Per tornare al viaggio:
Impostazioni → «Viaggio dei bambini».

**Traguardi** (ragazzi e adulti). Sono in «Progressi» e, in breve, in «Oggi». Un traguardo
raggiunto viene scritto nel profilo con la data: resta raggiunto anche quando l'archivio
scarta i tentativi più vecchi.

Limiti da conoscere: l'app sente i tasti, non le mani, quindi postura e dita vanno guardate da
un adulto; il viaggio dei piccoli usa solo gli otto tasti da Do centrale a Do alto; la voce
dipende dal browser e dal sistema.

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

**Mani.** Sulla tastiera a schermo due mani mostrano quale dito va su quale tasto; la mano in
attesa è più trasparente e si prepara sulla nota successiva. Se il brano non indica le dita le
calcola `src/music/fingering.ts`, che riduce salti e incroci: è una proposta, non quella di un
insegnante. Si spengono da «Altre impostazioni».

Le mani sono un modello 3D (`src/ui/hands3d/`): `rig.ts` calcola la piega di ogni dito perché il
polpastrello arrivi sul tasto, `skin.ts` aggiunge tendini, nocche e pieghe. Il motore 3D (three.js) si
carica solo quando le mani servono; se il browser non ha WebGL si torna alle mani disegnate.

**«Guarda e ascolta».** Riproduce il brano al tempo scelto muovendo mani, tasti, cursore e LED.

**Spartito.** Reso con OpenSheetMusicDisplay, sempre a partire dal modello interno del
brano: se accetti una trasposizione, spartito, tasti, anteprima e valutazione usano la
stessa versione. Il cursore segue l'evento atteso e la pagina scorre solo quando serve.
Crome e semicrome sono unite dalle travature, battito per battito: le calcola il disegno,
perché il modello interno non le conserva. Archi di legato e puntini di staccato vengono dal
modello.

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

**Che cosa non viene misurato.** Uso del pedale, diteggiatura e postura; dinamica, legato e
staccato solo dove lo spartito li chiede e solo con la tastiera collegata con il cavo (vedi
[«Il tocco»](#legato-e-staccato-il-tocco)). Il MIDI non dice quale dito hai usato: l'app
spiega dita e postura ma non dichiara mai di averle valutate.

**Mani.** Nei file a due pentagrammi la mano è dedotta dal pentagramma, nei file a un
pentagramma dalla chiave. L'app lo dichiara e puoi correggerlo nelle opzioni di pratica.

**Schermo intero.** Toglie tutto tranne spartito, tasti e comandi. Su un telefono di traverso lo spartito si
rimpicciolisce e le mani spariscono, per lasciare posto alle note. Mentre si suona lo schermo resta acceso,
se il browser lo permette.

**Il ritardo.** Cuffie Bluetooth e altoparlanti possono ritardare il clic di qualche decimo di secondo. In
«Tastiera» → «Taratura del ritardo» si suona su dodici clic e l'app calcola la correzione, separata per
cavo, microfono e schermo (`src/engine/latency.ts`). Se le note sono troppo irregolari non propone nulla.

### Modalità demo

Senza strumento (né col cavo né col microfono) puoi usare la tastiera virtuale (mouse o
tocco) e i tasti del computer.
La demo passa dallo stesso motore di pratica ed è sempre indicata come demo.

| Tasti del computer | Nota |
| --- | --- |
| `A S D F G H J K` | tasti bianchi a partire da un Do |
| `W E T Y U` | tasti neri |
| `Z` / `X` | ottava giù / su |

Conta la posizione dei tasti, non la lettera: su una tastiera tedesca (dove Y e Z sono
scambiate) o francese (dove al posto di A, W e Z ci sono Q, Z e W) si premono gli stessi tasti
fisici. Chrome ed Edge sanno dire all'app quali lettere sono stampate sui tasti, e le
istruzioni le mostrano giuste; negli altri browser restano scritte le lettere qui sopra.

Con il mouse si preme un tasto alla volta, quindi **gli accordi non si possono suonare con
il mouse**: usa i tasti del computer o uno schermo multitocco.

## Formati supportati

| Formato | Estensioni | Che cosa ottieni |
| --- | --- | --- |
| MusicXML, anche compresso | `.musicxml`, `.xml`, `.mxl` | spartito interattivo e tastiera guidata |
| MIDI standard (formato 0 e 1) | `.mid`, `.midi` | spartito trascritto, tastiera guidata e scelta delle tracce |

Non supportati, con un messaggio che spiega perché: PDF, foto
e scansioni (servirebbe il riconoscimento ottico, OMR), MIDI di formato 2 o con tempo SMPTE.

I file vengono letti e validati sul dispositivo e non vengono inviati da nessuna parte.

**Limiti d'importazione** (in `src/config.ts`): 10 MB per file, 400 battute, 12 000 note,
8 parti nel file, 2 tracce MIDI scelte (una per mano).

### Sottoinsieme MusicXML

Gestiti: note, accordi, pause, alterazioni, punti di valore, legature di valore, battute,
cambi di metro standard, tonalità, più voci per pentagramma, diteggiatura 1–5 quando è
scritta, staccato, archi di legato (un livello: quelli annidati non vengono riportati), fino a
due pentagrammi nella parte di pianoforte.

| Elemento | Che cosa succede |
| --- | --- |
| Ritornelli, prima e seconda volta, D.C. e Fine | svolti nell'ordine di esecuzione, con una nota informativa |
| Segno e Coda | **avviso da confermare prima della pratica**: le battute restano nell'ordine scritto |
| Segni di dinamica e forcelle | letti, mostrati e, con il cavo, misurati |
| Più parti | si usa una sola parte, con avviso |
| Più di due pentagrammi | si usano i primi due, con avviso |
| Abbellimenti e acciaccature | non mostrati né valutati, con avviso |
| Gruppi irregolari (terzine) | valutati; la grafia sullo spartito può essere semplificata |
| Cambi di tonalità, di chiave, di velocità | il brano resta suonabile, con avviso su ciò che cambia |
| Chiavi diverse da violino e basso, strumenti traspositori, note senza altezza, microtoni | avviso; gestione semplificata |

Errori bloccanti con messaggio leggibile: XML non valido o troncato, file che non è
MusicXML, spartito senza parti o senza note, file oltre i limiti.

### MIDI

Un file MIDI contiene le note suonate, non uno spartito: l'app ne ricava una **trascrizione**
(`src/music/midi-file/notate.ts`) e lo dichiara. Sceglie per ogni battito la suddivisione più
adatta (fino a trentaduesimi, terzine e sestine), aggiunge pause e legature, stima l'armatura se
manca. Usa una sola voce per mano: con più voci le durate sono semplificate. Se il file è
un'esecuzione libera, non allineata al battito, avvisa che il ritmo scritto può essere sbagliato.

Scegli fino a due tracce e assegni la mano a ciascuna; se il file ha una traccia sola, «Due mani»
divide le note tra le mani. Prima di aggiungerlo puoi ascoltare e scegliere tre versioni, facile,
media e completa (`src/music/simplify.ts`, la stessa riduzione usata per l'audio). La proposta iniziale (traccia più acuta a destra) si basa
solo sull'altezza media ed è dichiarata come proposta da confermare.

### Audio

Ci sono due strade. Se l'app è aperta da `localhost` e il servizio Python è acceso, usa quello, più
preciso; altrimenti fa tutto da sola.

#### Nel dispositivo, anche sul telefono

Niente da installare e nessuna rete dopo il primo caricamento: il modello
[Basic Pitch](https://github.com/spotify/basic-pitch) gira in TypeScript con TensorFlow.js (WebAssembly),
in un processo a parte (`src/transcribe/browser/`). Il file non lascia il dispositivo. Al massimo 10 minuti.

| Prova (audio **sintetizzato** con i campioni di pianoforte dell'app) | Nel dispositivo | Servizio Python |
| --- | --- | --- |
| Pianoforte, note giuste (F1) | 0,94–0,99 | 1,00 |
| Pianoforte con riverbero, fruscio e MP3 a 64 kbit/s (F1) | 0,95–0,99 | non misurato |
| Canzoni sintetiche: accordi giusti | 0,93–1,00 | — |
| Canzoni sintetiche: melodia (F1) | 0,92–0,99 | — |

Nelle canzoni **la voce non viene separata dagli strumenti**, quindi la melodia può confondersi con altre
parti acute. Con molto riverbero una canzone ha dato la velocità sbagliata (70 invece di 104) e accordi
giusti all'88%. Nessuna registrazione vera è stata provata: aspettati più errori. Un file di 32 secondi ha
richiesto circa 4 secondi in Chrome su un computer; su un telefono serve più tempo, e non è stato misurato.

#### Con il servizio Python sul computer

Avvia `npm run audio` in un secondo terminale e lascialo aperto, poi in Libreria scegli il file. La prima
volta crea un ambiente Python in `audio/.venv` e scarica i pacchetti (è un download grande); alla prima
canzone scarica anche il modello che separa la voce (30 MB). Dopo funziona senza internet. L'audio non
lascia il computer: il servizio ascolta solo su `127.0.0.1:8766`.

| Nel file c'è | Come funziona | Che cosa aspettarsi |
| --- | --- | --- |
| Solo pianoforte | [Transkun](https://github.com/Yujia-Yan/Transkun) riconosce ogni nota | il caso più preciso |
| Una canzone | si separa la voce (UVR-MDX-NET), [Basic Pitch](https://github.com/spotify/basic-pitch) ne trascrive la melodia, dal resto si ricavano accordi maggiori e minori | una base da correggere a orecchio |
| Musica senza voce | come sopra, con la melodia cercata negli strumenti | incerto: la melodia può essere sbagliata |

L'app (`src/transcribe/arrange.ts`) ne ricava tre versioni: facile, media, completa. Se il battito è letto a
metà o al doppio, o la battuta parte nel punto sbagliato, si corregge prima di aggiungere il brano.

Prove fatte: due brani di pianoforte sintetizzati (tutte le note giuste, F1 1,00), due basi sintetizzate con
accordi noti (112 battiti su 112 giusti), due registrazioni vere di pianoforte e una canzone vera, queste
ultime senza uno spartito di confronto. **Le registrazioni vere daranno più errori di quelle sintetizzate.**

Limiti: 10 minuti e 200 MB per file; metro unico (2/4, 3/4, 4/4); nessun accordo di settima; una sola linea
di melodia nelle canzoni. Usa file di cui puoi disporre: la trascrizione è per uso personale.

## Difficoltà

`src/music/difficulty.ts` stima il livello da velocità, mani insieme, accordi, apertura, spostamenti, ritmo,
tasti neri e lunghezza. I brani inclusi hanno un livello deciso a mano (1–5) e la stima se ne discosta al
massimo di 1. I livelli più alti non sono stati confrontati con un insegnante.

| Livello | Fascia |
| --- | --- |
| 1–2 | Primi passi |
| 3–5 | Facile |
| 6–7 | Intermedio |
| 8–9 | Avanzato |
| 10 | Esperto |

## Contenuti e fonti

Il pacchetto base sta in `src/content/packs/base/`: un `manifest.json` validato e 70 file
MusicXML. Ogni voce registra autore, fonte, licenza o motivo del pubblico dominio e
provenienza dell'arrangiamento. I primi 36 brani sono studi originali e arrangiamenti scritti per
questo progetto a partire dalla sola melodia; seguono 15 studi originali per i livelli 5–8 e 19 brani
d'autore ricavati da edizioni di pubblico dominio.

| Brano | Livello | Fonte | Stato |
| --- | --- | --- | --- |
| Primo studio: pausa, ribattuto e accordo | 1 | originale | originale del progetto |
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
| Nella vecchia fattoria | 2 | «Old MacDonald Had a Farm», canzone popolare | pubblico dominio |
| Il ponte di Londra | 2 | «London Bridge Is Falling Down», Settecento | pubblico dominio |
| Tanti auguri a te | 3 | P. e M. J. Hill, «Good Morning to All» (1893) | pubblico dominio |
| Crome in fila, Il punto, Su e giù per la scala | 2 | originali | originali del progetto |
| Passeggiata in Sol, Piccolo valzer | 3 | originali | originali del progetto |
| Yankee Doodle | 3 | canzone angloamericana del Settecento | pubblico dominio |
| Tre accordi | 4 | originale | originale del progetto |
| Oh! Susanna | 4 | Stephen Foster (1848) | pubblico dominio |
| Amazing Grace | 4 | melodia «New Britain» (1829) | pubblico dominio |
| Astro del ciel | 4 | F. X. Gruber, «Stille Nacht» (1818) | pubblico dominio |
| Canone (tema) | 4 | J. Pachelbel, Canone in Re (fine Seicento), in Do | pubblico dominio |
| Minuetto in Sol | 5 | C. Petzold, dal Quaderno di Anna Magdalena Bach (1725) | pubblico dominio |
| Greensleeves | 5 | ballata inglese del Cinquecento | pubblico dominio |
| Sera d'inverno | 2 | originale | originale del progetto |
| Canta e saltella | 3 | originale | originale del progetto |
| Ninna nanna | 3 | J. Brahms, «Wiegenlied» op. 49 n. 4 (1868), in Do | pubblico dominio |
| Auld Lang Syne | 4 | canto tradizionale scozzese, Settecento | pubblico dominio |
| Sonatina del mattino | 5 | originale | originale del progetto |
| Per Elisa (inizio) | 5 | L. van Beethoven, bagatella WoO 59 (1810), prime 8 battute | pubblico dominio |

**Studi originali per i livelli 5–8** (CC0): Il mulino (5), Marcia col punto (4), Giga del sabato (4), Terzine in barca (5), Girotondo in Re (4), Canzone in Si bemolle (4), Danza antica (4), Corale delle cadenze (5), Dialogo (4), Piccolo canone (4), Minuetto e trio (4), L’eco nella valle (4), Studio delle scale (5), Aria ornata (5), Salti di gioia (5). Tra parentesi il livello di difficoltà.

**Brani d'autore.** Vengono dalle edizioni del [Mutopia Project](https://www.mutopiaproject.org/) dichiarate di pubblico
dominio (CC0). `tools/editions/build.py` legge i file LilyPond e ne ricava note, durate, diteggiature, legature,
dinamica e ritornelli; `tests/editions.test.ts` confronta ogni nota dei brani dell'app con quelle
dell'edizione. Mancano le notine di abbellimento, che l'app non scrive. «The Entertainer» è una versione
alleggerita: solo note dell'edizione, ma meno.

| Brano | Livello | Autore |
| --- | --- | --- |
| Innocenza | 6 | Friedrich Burgmüller |
| Arabesca | 7 | Friedrich Burgmüller |
| The Entertainer (inizio) | 6 | Scott Joplin |
| Pastorale | 6 | Friedrich Burgmüller |
| La limpida corrente | 6 | Friedrich Burgmüller |
| Musette in Re | 7 | Anonimo |
| Tenero fiore | 6 | Friedrich Burgmüller |
| Marcia dei soldatini di legno | 6 | Pëtr Il’ič Čajkovskij |
| Vecchia canzone francese | 5 | Pëtr Il’ič Čajkovskij |
| Minuetto in Sol minore | 5 | Christian Petzold |
| Minuetto in Sol (completo) | 5 | Christian Petzold |
| Minuetto in Fa (K. 2) | 5 | Wolfgang Amadeus Mozart |
| Preludio in Do maggiore | 6 | Johann Sebastian Bach |
| Bourrée in Mi minore | 6 | Johann Sebastian Bach |
| Candore | 6 | Friedrich Burgmüller |
| Per Elisa (prima parte) | 6 | Ludwig van Beethoven |
| Sonatina in Do (primo tempo) | 6 | Muzio Clementi |
| Marcia alla turca (inizio) | 7 | Wolfgang Amadeus Mozart |
| Ballata | 8 | Friedrich Burgmüller |

Il primo studio contiene pausa, nota ribattuta, accordo e legatura di valore, ed è quello
usato dai test del motore. Le melodie famose dei primi 36 brani sono state scritte a memoria e ricontrollate
grado per grado, ma **non confrontate con un'edizione a stampa**: se una nota non ti torna,
si corregge in `src/content/pieces.ts`. Vale anche per gli archi di frase della «Ninna nanna»,
messi per lo studio e non copiati da un'edizione; «Per Elisa» è senza archi. In «Per Elisa»,
che è in tre ottavi, il tempo resta indicato in quarti come negli altri brani (♩ = 44) e il
metronomo batte le crome: 88 al minuto.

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

- La schermata «Collega la tastiera» chiede prima come l'app deve sentirti: «Con il cavo»
  oppure «Con il microfono» (vedi [Microfono](#microfono)). La scelta vale per il
  dispositivo, non per il profilo.
- Con il cavo, elenca le porte MIDI con il nome dato dal sistema.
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
ingresso MIDI, e va verificato caso per caso. Una tastiera senza uscita MIDI e un pianoforte
acustico si usano con il [microfono](#microfono).

Browser: per il cavo l'app è pensata per Chrome ed Edge su computer. Se il browser non offre
Web MIDI, o il permesso viene negato, l'app lo dice e resta utilizzabile con il microfono o
in demo. Su tablet e telefoni non si dà per scontato che Web MIDI ci sia; il microfono
(`getUserMedia`) c'è in tutti i browser recenti, purché la pagina sia aperta da `https` o
da `localhost`.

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

## Microfono

Per un pianoforte acustico o una tastiera senza uscita MIDI: in «Tastiera» (o nel primo
avvio, o in «Per i grandi» nel viaggio dei bambini) si sceglie «Con il microfono». L'app
ascolta, riconosce le note e le passa allo stesso motore usato dal cavo: lezioni, brani,
giochi e allenamento funzionano allo stesso modo.

- **Tutto nel dispositivo.** Il suono è analizzato nel browser, in tempo reale: non viene
  registrato né inviato. Nessuna rete neurale, nessun modello da scaricare
  (`src/mic/detector.ts`: attacchi dallo spettro, poi confronto tra il suono di prima e
  quello di dopo l'attacco, cercando le armoniche delle note possibili).
- **L'app dice al microfono che cosa aspettarsi.** In una lezione o in un brano la nota
  attesa è nota: verificarla è molto più sicuro che indovinare. Senza indicazioni (suonare
  liberamente, la prova «Suona una nota») il riconoscimento è meno affidabile.
- **I suoni dell'app non contano.** Mentre l'app suona un esempio, un tasto a schermo o
  parla, il microfono non ascolta; il clic del metronomo viene tolto senza smettere di
  ascoltare. Con «Ascolto l'app in cuffia» il microfono sente solo lo strumento e si può
  usare anche la base musicale (dagli altoparlanti la coprirebbe: resta spenta).
- **Se c'è una tastiera col cavo vince quella**: il microfono si spegne finché è collegata,
  altrimenti ogni nota arriverebbe due volte.
- **Accordatura.** Un pianoforte calante o crescente viene riconosciuto lo stesso: l'app
  impara l'accordatura dalle prime note e la ricorda per la volta dopo.
- **Ritardo.** Una nota viene comunicata in media 70–80 ms dopo l'attacco. L'istante usato
  per giudicare il tempo è quello vero dell'attacco, non quello d'arrivo; in «A tempo» una
  nota è data per mancata solo dopo un margine in più (`MIC_CONFIG.inputLagMs`, 260 ms).
- Sensibilità, microfono scelto, cuffia e accordatura imparata valgono per il dispositivo
  (come la striscia LED) e non entrano nella copia dei dati.

### Che cosa è stato misurato, e come

Non con un microfono vero. `tools/mic-cases.py` costruisce esecuzioni simulate (i campioni
di pianoforte dell'app e un secondo pianoforte, piccole imprecisioni umane, riverbero,
rumore di fondo, il taglio dei bassi di telefoni e portatili) e `npm run mic:eval` le fa
ascoltare al riconoscitore attraverso i motori veri di «Aspetta che suoni» e «A tempo».
Sui 30 brani della libreria, 2 pianoforti, 2612 note per condizione:

| Situazione | Note riconosciute |
| --- | --- |
| Brani con note attese: suono pulito · stanza · microfono da telefono | 99,6% · 99,6% · 99,7% |
| Brani con note attese, strumento lontano e rumore | 96,2% |
| «A tempo», anche con il metronomo dell'app dagli altoparlanti | 99,5–99,7%, 1–2 note in più su 2612 |
| Accordi attesi | 99–100% |
| Note ribattute sullo stesso tasto | 96% (93% da telefono) |
| Note singole senza indicazioni | 94–97% |
| Melodie legate senza indicazioni | 70–83% |
| Accordi senza indicazioni | circa 60% delle note |

Nessuna nota giusta è stata scambiata per un'altra. In Chrome, con un file audio al posto
del microfono, tre brani (una mano, accordi, due mani) sono stati suonati dall'inizio alla
fine senza errori. I test automatici (`tests/mic.test.ts`, `tests/micManager.test.ts`) usano
suoni sintetici.

### Limiti dell'ascolto dal microfono

- **Va provato sul tuo strumento**: stanza, microfono e pianoforte veri possono dare numeri
  diversi da quelli qui sopra. Da controllare: «Suona una nota» in «Tastiera» su tutta
  l'estensione, un brano in «Aspetta che suoni», uno in «A tempo» con il metronomo.
- **Indulgente con gli errori.** Nelle prove, delle note sbagliate suonate apposta circa il
  60% è stato segnalato, e circa una su sei è passata per giusta: succede soprattutto con
  la nota giusta all'ottava sbagliata e quando si ribatte per errore la nota di prima, che
  sta ancora risuonando. Col cavo questo non accade.
- **Ottave.** Due note uguali a un'ottava di distanza, suonate insieme, per il microfono
  sono una sola: quella sopra viene creduta sulla parola quando è attesa.
- **Ribattute veloci**: qualche nota ripetuta sullo stesso tasto va persa (circa 4 su 100).
  In «Aspetta che suoni» basta ripremere.
- **Serve una stanza tranquilla.** Battiti di mani, colpi e silenzio non producono note;
  una voce vicina sì, qualcuna al minuto. Chi canta una nota la suona, per il microfono.
- **Base musicale e tema suonato dall'app** solo in cuffia.
- **Forza del tocco e pedale** non si leggono: l'esercizio di dinamica chiede il cavo.
- **Estremi di un pianoforte a 88 tasti**: sotto il Do2 e sopra il Do7 (note che una
  tastiera a 61 tasti non ha) il riconoscimento è meno sicuro: 90–96% con note attese,
  peggio con i microfoni piccoli. La calibrazione dell'estensione, con il microfono, si fa
  indicando i tasti sullo schermo.
- Un pianoforte molto scordato in modo irregolare (non solo calante tutto insieme) non è
  stato provato.

## Striscia LED

Si attiva in Impostazioni → «Striscia LED sopra i tasti». Blu: mano destra. Arancio: sinistra.
Tenue: nota successiva. Rosso: tasto sbagliato. Se la nota si ripete, la luce si spegne un istante.
Materiale, collegamenti e installazione sono in [pi/led-strip](pi/led-strip/README.md).

- L'app calcola quali LED accendere e li invia al Raspberry via WebSocket (porta 8765).
- Il Raspberry accetta solo chi presenta il **codice** creato dall'installazione (si scrive qui,
  accanto all'indirizzo) e solo pagine aperte da `localhost`: un altro dispositivo o un sito
  qualunque non possono accendere i LED.
- «Mostra la striscia anche sullo schermo» permette di provarla senza hardware.
- Le impostazioni valgono per tutti i profili di questo browser e non sono nella copia dei dati.
- Dal computer di casa l'app si apre da `http://localhost`. Dalla **versione online** (HTTPS) il collegamento
  passa da un permesso del browser per la rete locale, presente in Chrome ed Edge recenti, e il Raspberry deve
  avere autorizzato il sito: `sudo bash install.sh https://nome.github.io`. Con gli altri browser usa localhost.
- **Provata solo in simulazione**, non con un Raspberry o una striscia veri.

## Uso senza rete

`npm run dev` resta com'è: nessuna memoria, ogni modifica si vede subito. La versione costruita
(`npm run build`, poi `npm run preview` o un qualunque server statico) registra invece un service
worker, scritto da `vite.config.ts` con l'elenco esatto dei file della build:

- alla prima apertura mette in memoria tutta l'app (circa 11 MB, suoni, lingue e modello audio compresi): da lì funziona
  anche senza rete, tranne il servizio audio e la striscia LED, che sono servizi a parte;
- la pagina si chiede sempre prima alla rete, quindi una versione nuova si vede subito;
- quando la versione nuova è stata scaricata, l'app completa mostra «È pronta una versione
  nuova» con «Aggiorna adesso». Nel viaggio dei bambini l'avviso non compare: l'aggiornamento
  arriva alla riapertura.

Le schermate si scaricano quando servono: all'avvio arrivano «Oggi» e il necessario, il resto
(spartito, mani 3D, libreria, allenamento, viaggio dei bambini) al primo uso.

## Lingue

L'app è in italiano, inglese, spagnolo, francese, tedesco e portoghese (del Brasile).

- **Quale lingua parte**: alla prima apertura quella del browser, e l'inglese se il browser
  ne chiede una che non c'è. Chi usava già PianPiano su quel dispositivo resta in italiano
  finché non la cambia.
- **Dove si cambia**: nel primo passo di un profilo nuovo, in Impostazioni e nell'area «Per i
  grandi». La scelta vale per tutti i profili del dispositivo e ricarica la pagina.
- **Che cosa cambia**: tutti i testi, comprese lezioni, tappe dei bambini, figurine e
  traguardi; i titoli dei brani tradizionali, scritti come sono conosciuti in quella lingua
  («Fra Martino» è «Frère Jacques» in francese, «Bruder Jakob» in tedesco e «Fray Santiago» in
  spagnolo); date, plurali e
  ordine alfabetico; la voce di Nomo, se nel sistema è installata una voce di quella lingua
  (altrimenti Nomo resta in silenzio e parlano i fumetti).
- **Nomi delle note**: ogni lingua parte dal modo che usa a scuola. «Do Re Mi» in italiano,
  spagnolo, francese (con «Ré») e portoghese («Dó», «Ré», «Fá», «Lá»); lettere in inglese e
  in tedesco, dove il Si è H, il Si bemolle è B e le alterazioni si scrivono Fis, Cis, Es, As.
  Ogni profilo può comunque scegliere l'altro modo in Impostazioni.
- **Mani sui tasti**: le lettere dei cerchietti seguono la lingua (D e S, R e L, D e I, D e G,
  D e E).

Come sono fatte:

- Nel codice i testi sono scritti in italiano dentro `tr('…')`, con `{0}`, `{1}` al posto dei
  valori: `tr('Battuta {0} di {1}', 3, 8)`. Il testo italiano fa da chiave. `rich('…')` fa lo
  stesso quando in mezzo alla frase c'è un grassetto o un tasto, `plural()` sceglie tra
  singolare e plurale con le regole della lingua, `fmt()` riempie i segnaposto senza tradurre
  (per i messaggi rivolti a chi prepara i contenuti).
- Le traduzioni stanno in `src/i18n/locales/<lingua>.json`: a sinistra il testo italiano, a
  destra la traduzione. Se una traduzione manca compare il testo italiano, non un buco.
- `src/main.tsx` carica prima la lingua e poi il resto dell'app: così anche i testi definiti
  fuori dai componenti (lezioni, viaggi, etichette) nascono già nella lingua giusta. Per
  questo cambiare lingua ricarica la pagina.
- Ogni lingua è un file a parte, scaricato solo da chi la usa e tenuto in memoria per l'uso
  senza rete come il resto.
- Il servizio audio in Python scrive i suoi messaggi in italiano: l'app li riconosce e li
  mostra nella lingua scelta (`src/transcribe/client.ts`).

Per correggere o aggiungere:

```bash
npm run i18n          # quanti testi mancano, avanzano o hanno segnaposto diversi, lingua per lingua
npm run i18n -- de    # i testi che mancano in tedesco, uno per riga
```

- **Correggere una traduzione**: si cambia il valore nel file della lingua. La chiave, cioè
  il testo italiano, non si tocca.
- **Cambiare un testo italiano** nel codice cambia la chiave: `npm run i18n` lo segnala come
  mancante in ogni lingua, e la vecchia traduzione come superflua.
- **Aggiungere una lingua**: una riga in `ALL_LOCALES` e nel tipo `Locale` di
  `src/i18n/index.ts` (nome, sigla, nomi delle note, lettere delle mani) e il file
  `src/i18n/locales/<sigla>.json`. Compare da sola nei menu. `tests/i18n.test.ts` controlla che
  ogni lingua abbia tutti i testi, e solo quelli, con gli stessi segnaposto.

Quello che l'app ha già scritto nei dati resta nella lingua in cui è stato scritto: il nome
dato allo strumento, i titoli di lezioni ed esercizi nei «Risultati recenti», i nomi delle
registrazioni. I titoli dei brani, le figurine e i traguardi seguono invece la lingua scelta.

Le traduzioni sono state scritte insieme al codice e non sono state rilette da persone
madrelingua: la terminologia musicale segue l'uso scolastico di ogni lingua, ma una rilettura
resta consigliata prima di pubblicare l'app. Le lingue che si scrivono da destra a sinistra
(arabo, ebraico) richiedono anche di rispecchiare l'impaginazione, che qui non è prevista. Questo
README e i messaggi nella finestra dei servizi Python restano in italiano.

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
  importati. La lingua scelta sta a parte (`localStorage`), perché vale per il dispositivo e
  serve prima di aprire i profili: non entra nella copia dei dati.
- **Microfono**: se lo accendi, il suono è analizzato nel dispositivo e subito scartato; non
  viene registrato, salvato né inviato. L'app conserva solo le impostazioni di ascolto.
- **Nessuna telemetria.** I collegamenti sono tre, tutti facoltativi: gli account (vedi sotto), il servizio audio,
  sullo stesso computer, e il Raspberry della striscia LED. Quest'ultimo resta nella rete di casa e trasmette solo numeri di LED e colori. Gli unici
  indirizzi esterni sono i link ai manuali Yamaha, che si aprono solo se li clicchi.
- «Esporta tutti i dati» crea un file JSON con versione dello schema. Il ripristino valida
  il file prima di scrivere.
- Eliminando un profilo si eliminano i suoi dati e solo i suoi.
- Cancellare i dati del sito dal browser cancella tutto: esporta una copia prima.
- **Il nome di prima.** L'app si chiamava Pianova. Copie dei dati, pacchetti di brani e lingua scelta usano
  ora il nome nuovo (`pianpiano-export`, `pianpiano-pack`, `pianpiano.lang`), ma quelli vecchi si leggono
  ancora. È rimasto `pianova` solo il nome dell'archivio nel browser: cambiarlo farebbe sparire i
  dati di chi usa già l'app.

### Account facoltativi

Chi vuole può creare un account, uno per famiglia, e ritrovare gli stessi profili su PC e telefono. **Senza
account non cambia nulla**: niente rete, niente dati raccolti. Usano Supabase (accesso e database Postgres);
finché `src/account/config.ts` è vuoto non compaiono affatto. Come accenderli, che cosa si conserva e come sono
protetti: [`supabase/README.md`](supabase/README.md).

Un amministratore vede email, date e spazio occupato, può bloccare o eliminare un account, e **non** vede nomi
dei profili né progressi. Ognuno può scaricare i propri dati ed eliminare l'account da solo.

## Architettura

```
src/
  music/        modello normalizzato, import MusicXML e MIDI, trasposizione, estensione
  engine/       «Aspetta che suoni», «A tempo», sessione, metronomo, passaggi da riprovare, tocco
  midi/         messaggi MIDI, ingresso note, accesso Web MIDI, dispositivi simulati, demo
  mic/          ascolto dal microfono: spettro, riconoscimento delle note, cattura, gestione
  instruments/  preset (dati) e calibrazione
  account/      accesso, sincronizzazione e unione dei dati (account facoltativi)
  transcribe/   dialogo con il servizio audio, arrangiamento in tre versioni; browser/ analisi nel dispositivo
  leds/         dai tasti ai LED, collegamento al Raspberry
  score/        corrispondenza tra posizione musicale e cursore dello spartito
  audio/        pianoforte campionato e sintesi Web Audio per anteprima, metronomo e tastiera
  content/      lezioni, valutazione iniziale, pacchetti di brani
  course/       fasce d'età, programma per livelli, viaggi dei bambini, figurine e traguardi
  i18n/         lingue: tr(), plurali, scelta della lingua; locales/ un file per lingua
  adaptive/     regole del percorso
  storage/      IndexedDB, copia e ripristino
  ui/           schermate e componenti React; hands3d/ mani 3D; kid/ viaggio dei bambini
public/         icone e manifesto per installare l'app
tests/          test Vitest; e2e/ prove nel browser; editions/ note di confronto delle edizioni
pi/led-strip/   servizio Python per il Raspberry
audio/          servizio Python che riconosce le note nell'audio
tools/          generatore dei contenuti, lettura delle edizioni (editions/), elenco dei testi da tradurre, banco di prova del microfono
```

Un solo modello musicale: posizioni in quarti, battute, tempo, durate, altezze MIDI,
parti, mano e diteggiatura quando ci sono, identificativi stabili. Il motore valuta numeri
MIDI, mai etichette di testo. Ingresso MIDI, microfono e orologio sono interfacce: nei test
si usano dispositivi finti e un orologio simulato. Tastiera MIDI, microfono e tasti a schermo
consegnano le note allo stesso punto (`NoteInputHub`), con la sorgente indicata.

Stack: TypeScript, React 19, Vite 8, Vitest, `idb`. Nessun backend
obbligatorio e niente Electron; gli account facoltativi usano Supabase (`@supabase/auth-js`).

## Test automatici

`npm test` esegue 557 test in 34 file. I servizi Python hanno i loro: `npm run audio -- --test`
e `python -m unittest` in `pi/led-strip`.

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
| `tests/notate.test.ts` | trascrizione da MIDI, divisione delle mani, diteggiatura, posizione delle mani |
| `tests/hands3d.test.ts` | polpastrelli sui tasti, ossa che non si allungano |
| `tests/transcribe.test.ts` | da audio a brano, tre versioni, dialogo con il servizio, difficoltà |
| `tests/leds.test.ts` | tasti e LED, colori, collegamento e ricollegamento |
| `tests/training.test.ts`, `tests/recordings.test.ts` | sessione del giorno, tappe, aiuti, ripasso, esercizi generati, registrazioni |
| `tests/course.test.ts` | fasce d'età, viaggi dei bambini, stelle, figurine, traguardi, testi per i bambini |
| `tests/levels.test.ts` | programma per livelli: voci, brani a scelta, tempo della scala per età, livello superato che resta superato, prossima cosa da fare |
| `tests/articulation.test.ts` | archi e puntini nella notazione dei contenuti, in scrittura e lettura MusicXML, archi tagliati da un estratto, staccato nell'ascolto |
| `tests/touch.test.ts` | legato e staccato: che cosa chiede lo spartito, soglie, accordi, pause e ribattuti, sessione «Aspetta che suoni» e «A tempo», niente misura dal microfono |
| `tests/routes.test.ts` | un indirizzo per ogni schermata, indirizzi sconosciuti |
| `tests/piano.test.ts` | campioni presenti, nota più vicina, velocità di lettura, tocco, silenzio iniziale |
| `tests/mic.test.ts` | spettro; note singole, attese, accordi, ribattute; ottave e tasti vicini non accettati; rumori e voce; clic del metronomo; altre frequenze di campionamento; strumento calante |
| `tests/micManager.test.ts` | dall'audio alle note dell'app con l'istante giusto; suoni dell'app scartati; cuffia; permesso negato, microfono assente, occupato, scollegato; cambio di microfono; pratica «Aspetta che suoni» e «A tempo» con il ritardo del microfono |
| `tests/account-db.test.ts` | regole di sicurezza degli account, provate su un Postgres vero (PGlite) con `supabase/schema.sql` |
| `tests/account-sync.test.ts`, `tests/account.test.ts` | sincronizzazione tra più dispositivi, rete che cade, unione dei dati, link per email |
| `tests/form.test.ts`, `tests/dynamics.test.ts` | ritornelli, prima e seconda volta, Da Capo, terzine; dinamica letta, scritta e misurata |
| `tests/editions.test.ts` | ogni brano d'autore, nota per nota, contro l'edizione |
| `tests/device.test.ts` | taratura del ritardo, ritmo settimanale, esportazione MIDI e WAV, schermo acceso |
| `tests/device-audio.test.ts` | analisi audio nel dispositivo: note, battito, accordi, filtro delle note in più |
| `tests/i18n.test.ts` | scelta della lingua, segnaposto, plurali, nomi delle note in ogni lingua, lettere della tastiera del computer, file delle traduzioni completi e coerenti, messaggi del servizio audio |

`npm run test:e2e` costruisce l'app e la prova in Chromium con una tastiera simulata (`tests/e2e/`): prima lezione,
ritornelli e Da Capo, dinamica, audio trasformato nel dispositivo, telefono, viaggio dei bambini, uso senza
rete in una sottocartella, lingue.

A ogni push e a ogni pull request `.github/workflows/check.yml` esegue `npm run check`
(tipi, test, build), le prove nel browser e i test del servizio della striscia LED. Dependabot
(`.github/dependabot.yml`) propone gli aggiornamenti delle dipendenze. I test del servizio audio
restano locali, perché hanno bisogno dell'ambiente Python con i modelli. Lo stesso controllo
si può avviare a mano dalla scheda Actions del repository («Run workflow»).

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
- **Suono**: pianoforte campionato (Salamander Grand Piano, due strati di tocco, una nota ogni
  terza minore; le altre si ottengono spostando di un semitono al massimo il campione più
  vicino). Si caricano solo le note dentro l'estensione dello strumento; finché arrivano, o
  se si sceglie «Sintetico», suona la sintesi semplice di prima. Non c'è il pedale di risonanza.
- **Licenza dei contenuti originali**: indicata come CC0 1.0 nel manifesto. È una scelta
  provvisoria, modificabile in `src/content/pieces.ts`. Il codice non ha ancora una
  licenza dichiarata.
- **OpenSheetMusicDisplay 3.0.0** (licenza BSD-3-Clause) scelto dopo una prova tecnica nel
  browser: cursore e battute corrispondono agli eventi attesi su un brano a un pentagramma
  con accordi, legatura e pause e su un brano a due pentagrammi. Viene caricato solo
  quando serve lo spartito (circa 1,5 MB, 404 kB compresso).

## Limiti noti

- Nessuna prova con hardware reale, su nessun browser: né tastiere, né microfoni.
- L'ascolto dal microfono ha limiti suoi, elencati in
  [Limiti dell'ascolto dal microfono](#limiti-dellascolto-dal-microfono).
- «A tempo» ha bisogno che la scheda sia in primo piano: i browser rallentano le schede
  nascoste e il cursore si ferma.
- Il ritardo di cuffie e altoparlanti si corregge solo se lo misuri («Tastiera» → «Taratura del
  ritardo»). La tolleranza per «A tempo» è fissa (90 ms) e si cambia in `src/config.ts`.
- Con il mouse la demo non può suonare accordi.
- Copia e ripristino dei dati sono coperti dai test automatici; nell'interfaccia non sono
  stati provati a mano.
- L'import di un MusicXML e l'applicazione di una trasposizione sono stati provati anche
  nell'interfaccia, in modalità demo. Il file è stato consegnato al campo di scelta da uno
  script: la finestra di selezione del sistema operativo e l'import di un file MIDI non
  sono stati provati a mano.
- L'accessibilità è stata controllata con axe (regole WCAG 2.1 A e AA) sulle schermate
  principali dell'app completa e del viaggio dei bambini, senza violazioni. Non è stata
  provata con un lettore di schermo né da persone che lo usano ogni giorno.
- Le traduzioni non sono state rilette da persone madrelingua (vedi [Lingue](#lingue)).
- Il corso (livelli, unità 13–32, mondi nuovi dei bambini) non è stato provato da persone che
  stanno imparando: difficoltà e tempi sono stati decisi a tavolino.
- «Il tocco» è stato provato con una tastiera simulata, non con uno strumento vero; le soglie
  non sono tarate su esecuzioni reali.

## Fuori da questa versione

- PDF, foto e scansioni (OMR).
- Salti al Segno e alla Coda.
- Pedale: né lezioni né valutazione. Legato, staccato e dinamica dal microfono.
- Con il microfono: base musicale dagli altoparlanti, riconoscimento sicuro di ciò che si
  suona liberamente con due mani.
- Account insegnante, accesso con Google o altri, cambio dell'email dall'app.
- Lingue che si scrivono da destra a sinistra.
- Preset verificati per altri modelli.

## Materiali di terzi

- Modello della mano: `generic-hand` di WebXR Input Profiles, licenza MIT (`src/ui/hands3d/LICENSE-hand.md`).
- Carattere Instrument Sans, licenza SIL OFL 1.1 (`src/assets/fonts/`).
- three.js, licenza MIT.
- `@supabase/auth-js`, licenza MIT.
- Basic Pitch di Spotify, modello compreso, licenza Apache 2.0
  (`src/transcribe/browser/LICENSE-basic-pitch.txt`); TensorFlow.js di Google, licenza Apache 2.0.
- Edizioni del Mutopia Project, pubblico dominio (CC0).
- La build scrive in `licenze.txt` le licenze di tutte le librerie comprese nell'app.
- Suoni di pianoforte: Salamander Grand Piano V3 di Alexander Holm, licenza CC BY 3.0, accorciati e
  convertiti con `tools/piano-samples.py` (`src/assets/piano/LICENSE-salamander.txt`).
