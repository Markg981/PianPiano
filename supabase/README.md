# Accendere gli account

Gli account sono facoltativi: finché `src/account/config.ts` è vuoto l'app non li mostra e funziona come
sempre. Servono circa dieci minuti, una volta sola.

## 1. Il progetto

1. Su [supabase.com](https://supabase.com/dashboard) crea un account e poi **New project**. Come regione scegli una città dell'**Unione europea** (per esempio Francoforte). La password del database non serve all'app: conservala e non darla a nessuno.
2. **SQL Editor → New query**: incolla tutto [`schema.sql`](schema.sql) e premi **Run**. Deve finire senza errori. Si può rilanciare a ogni aggiornamento: non cancella dati.
3. **Authentication → URL Configuration**: in **Site URL** metti l'indirizzo dell'app, con la barra finale: `https://markg981.github.io/PianPiano/`. In **Redirect URLs** aggiungi lo stesso indirizzo e, per provare sul PC, `http://localhost:5173/`.
4. **Authentication → Sign In / Providers → Email**: lascia acceso **Confirm email** e porta la lunghezza minima della password a **10**.

## 2. I valori nell'app

In `src/account/config.ts`:

- `url`: l'indirizzo del progetto, `https://….supabase.co` (**Project Settings → Data API**);
- `key`: la **Publishable key**, `sb_publishable_…` (**Project Settings → API Keys**);
- `owner` e `contact`: chi risponde dei dati e un'email per scrivergli. Compaiono nell'informativa.

Sono valori pubblici. La chiave segreta (`sb_secret_…` o `service_role`) **non va messa da nessuna parte**: apre i
dati di tutti. Un test rifiuta la build se finisce per sbaglio nella configurazione.

## 3. Il tuo account e quelli degli altri

Il servizio email compreso in Supabase scrive **solo ai membri del progetto**, e pochissime volte all'ora. Quindi:

- **Tu**: crea l'account dall'app con la stessa email che usi per Supabase. Poi, in SQL Editor, nominati amministratore:

  ```sql
  insert into pianpiano.admins select id from auth.users where email = 'nome@esempio.it' on conflict do nothing;
  ```

- **La famiglia**: **Authentication → Users → Add user → Create new user**, con **Auto confirm user** acceso. La password si cambia poi dall'app. Il ripristino della password dimenticata per loro non arriva: si fa da qui.
- Fatto questo, **chiudi le iscrizioni**: **Authentication → Sign In / Providers → Allow new users to sign up**, spento. L'app lo spiega a chi prova a iscriversi.

## 4. Prima di aprire a tutti

- Un servizio email vero (SMTP) in **Authentication → Emails → SMTP Settings**: senza, conferme e ripristini non partono.
- Il piano Pro: quello gratuito mette in pausa il progetto dopo una settimana di scarso uso (si riattiva dal pannello; l'app nel frattempo continua sul dispositivo) e non fa copie di sicurezza.
- Una protezione contro le iscrizioni automatiche. L'app oggi **non** ha un CAPTCHA.
- Un parere legale sull'informativa: tratta anche dati di minori. Il testo nell'app descrive ciò che il codice fa davvero, ma non è stato visto da un avvocato.

## Come funziona

- **I dati restano prima di tutto sul dispositivo.** L'app legge e scrive l'archivio del browser; la sincronizzazione (`src/account/sync.ts`) parte qualche secondo dopo ogni modifica, quando torna la rete, quando si riapre l'app e ogni cinque minuti.
- **Due dispositivi cambiano lo stesso profilo**: nome, impostazioni e preferiti sono quelli più recenti; stelle, traguardi, giorni, livelli e lezioni si sommano (`src/account/merge.ts`). Un'eliminazione vince su una modifica.
- **Sicurezza**: le tabelle non sono raggiungibili dall'API. Si passa da poche funzioni che ricavano l'account dall'accesso, mai da un valore inviato. `tests/account-db.test.ts` prova a violarle su un Postgres vero.
- **Limiti**: 25 MB per account. Striscia LED, microfono e ritardo restano impostazioni del dispositivo. Non si può cambiare l'email dall'app.
