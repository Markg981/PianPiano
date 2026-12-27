import { expect, test, type Browser, type Page } from '@playwright/test';
import { newProfile, noOverflow, open, watchErrors } from './app';

const SERVER = 'http://localhost:54329';
const PASSWORD = 'quattro parole a caso';
let n = 0;
const address = (name: string) => `${name}.${Date.now()}.${++n}@esempio.it`;

const post = async (to: string): Promise<{ kind: string; link: string }> => {
  let found: { to: string; kind: string; link: string } | undefined;
  await expect(async () => {
    const all = (await (await fetch(`${SERVER}/prove/posta`)).json()) as Array<{ to: string; kind: string; link: string }>;
    found = all.filter((m) => m.to === to).at(-1);
    expect(found).toBeTruthy();
  }).toPass();
  return found!;
};
const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });

async function signUp(page: Page, email: string): Promise<void> {
  await open(page, '#/account');
  await page.getByRole('button', { name: 'Crea un account' }).click();
  await field(page, 'Email').fill(email);
  await field(page, 'Password').fill(PASSWORD);
  await page.getByRole('checkbox', { name: /Sono maggiorenne/ }).check();
  await page.getByRole('button', { name: 'Crea l’account' }).click();
  await expect(page.getByRole('heading', { name: 'Controlla la posta' })).toBeVisible();
  await page.goto((await post(email)).link);
}
async function signIn(page: Page, email: string, password = PASSWORD): Promise<void> {
  await field(page, 'Email').fill(email);
  await field(page, 'Password').fill(password);
  await page.locator('form').getByRole('button', { name: 'Accedi' }).click();
}
const device = async (browser: Browser) => (await browser.newContext({ locale: 'it-IT', permissions: ['midi'] })).newPage();
const synced = (page: Page) => expect(page.getByText('✓ Sincronizzato').first()).toBeVisible({ timeout: 20_000 });

test('dal PC al telefono: iscrizione, conferma, stessi profili di qua e di là', async ({ page, browser }) => {
  const errors = watchErrors(page);
  const email = address('famiglia');
  await newProfile(page, 'adult', 'Marta');
  await signUp(page, email);
  // Il codice monouso sparisce subito dall'indirizzo, e i profili già presenti non partono da soli.
  await expect(page.getByText('Indirizzo confermato')).toBeVisible();
  expect(page.url()).not.toContain('code=');
  await expect(page.getByText(/ci sono già: Marta/)).toBeVisible();
  await page.getByRole('button', { name: 'Aggiungili al mio account' }).click();
  await synced(page);

  const phone = await device(browser);
  await phone.setViewportSize({ width: 360, height: 740 });
  await phone.goto('./');
  await phone.getByRole('button', { name: 'Accedi' }).click();
  await signIn(phone, email, 'sbagliata');
  await expect(phone.getByRole('alert')).toHaveText('Email o password non corrette.');
  await signIn(phone, email);
  await expect(phone.getByText('Profili: Marta.')).toBeVisible();
  await noOverflow(phone);

  // Una modifica sul telefono arriva al PC, senza ricaricare.
  await phone.getByRole('button', { name: 'Torna a suonare' }).click();
  await open(phone, '#/impostazioni');
  await phone.getByLabel('Nome o soprannome').fill('Marta B.');
  await phone.getByRole('button', { name: 'Salva le modifiche' }).click();
  await open(phone, '#/account');
  await phone.getByRole('button', { name: 'Sincronizza adesso' }).click();
  await synced(phone);
  await page.getByRole('button', { name: 'Sincronizza adesso' }).click();
  await expect(page.getByText('Profili: Marta B..')).toBeVisible();
  // Dopo aver ricaricato si resta collegati.
  await phone.reload();
  await synced(phone);
  expect(errors).toEqual([]);
  await phone.context().close();
});

test('senza rete si continua, poi si sincronizza; uscire da un computer condiviso lo svuota', async ({ page }) => {
  const email = address('rete');
  await newProfile(page, 'adult', 'Ugo');
  await signUp(page, email);
  await page.getByRole('button', { name: 'Aggiungili al mio account' }).click();
  await synced(page);
  try {
    await fetch(`${SERVER}/prove/rete?giu=si`);
    await open(page, '#/impostazioni');
    await page.getByLabel('Nome o soprannome').fill('Ugo senza rete');
    await page.getByRole('button', { name: 'Salva le modifiche' }).click();
    await open(page, '#/account');
    await page.getByRole('button', { name: 'Sincronizza adesso' }).click();
    await expect(page.getByText('Senza rete: tutto resta').first()).toBeVisible();
    // Uscire cancellando perderebbe la modifica: l'app avvisa.
    await page.getByRole('checkbox', { name: /Cancella anche profili/ }).check();
    await page.getByRole('button', { name: 'Esci', exact: true }).click();
    await expect(page.getByText('vanno perse')).toBeVisible();
  } finally {
    await fetch(`${SERVER}/prove/rete?giu=no`);
  }
  await page.getByRole('button', { name: 'Esci', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Accedi' })).toBeVisible();
  await signIn(page, email);
  await expect(page.getByText('Profili: Ugo senza rete.')).toBeVisible();
});

test('password dimenticata, cambio ed eliminazione dell’account', async ({ page }) => {
  const email = address('chiave');
  await newProfile(page, 'adult', 'Lia');
  await signUp(page, email);
  await page.getByRole('button', { name: 'Aggiungili al mio account' }).click();
  await synced(page);
  await page.getByRole('button', { name: 'Esci', exact: true }).click();
  await page.getByRole('button', { name: 'Password dimenticata' }).click();
  await field(page, 'Email').fill(email);
  await page.getByRole('button', { name: 'Mandami il link' }).click();
  await expect(page.getByRole('heading', { name: 'Controlla la posta' })).toBeVisible();
  const { link, kind } = await post(email);
  expect(kind).toBe('password');
  await page.goto(link);
  await expect(page.getByRole('heading', { name: 'Scegli una password nuova' })).toBeVisible();
  await field(page, 'Password nuova').fill('tutta un’altra frase');
  await page.getByRole('button', { name: 'Cambia la password' }).click();
  await expect(page.getByText('Password cambiata')).toBeVisible();
  // Lo stesso link non vale una seconda volta.
  await page.goto(link);
  await expect(page.getByText('Questo browser non è quello')).toBeVisible();

  await page.getByRole('button', { name: 'Elimina l’account…' }).click();
  await field(page, 'Per conferma, la tua password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Elimina definitivamente' }).click();
  await expect(page.getByRole('alert')).toContainText('non è corretta');
  await field(page, 'Per conferma, la tua password').fill('tutta un’altra frase');
  await page.getByRole('button', { name: 'Elimina definitivamente' }).click();
  await expect(page.getByText('Account eliminato')).toBeVisible();
  // I profili del dispositivo sono rimasti.
  await page.getByRole('button', { name: 'Torna a suonare' }).click();
  await expect(page.getByText('Profilo: Lia')).toBeVisible();
});

test('l’amministratore vede gli utenti, ne blocca uno e lo elimina', async ({ page, browser }) => {
  const boss = address('capo');
  const guest = address('ospite');
  const other = await device(browser);
  await newProfile(other, 'little', 'Nina');
  // Dal viaggio dei bambini l'account sta nell'area dei grandi.
  await signUp(other, guest);
  await other.getByRole('button', { name: 'Aggiungili al mio account' }).click();
  await synced(other);
  await expect(other.getByRole('heading', { name: 'Gestione degli utenti' })).toHaveCount(0);

  await newProfile(page, 'adult', 'Capo');
  await signUp(page, boss);
  await fetch(`${SERVER}/prove/amministratore?email=${encodeURIComponent(boss)}`);
  await page.getByRole('button', { name: 'Aggiungili al mio account' }).click();
  await expect(page.getByRole('heading', { name: 'Gestione degli utenti' })).toBeVisible();
  await page.getByLabel('Cerca per email').fill(guest);
  const row = page.locator('.user-row');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('1 profilo');
  await expect(row).not.toContainText('Nina');
  await row.getByRole('button', { name: /^Blocca/ }).click();
  await expect(row).toContainText('bloccato');
  await other.getByRole('button', { name: 'Sincronizza adesso' }).click();
  await expect(other.getByText('è stato bloccato').first()).toBeVisible();
  await row.getByRole('button', { name: /^Elimina…/ }).click();
  await row.getByRole('button', { name: /^Sì, elimina/ }).click();
  await expect(row).toHaveCount(0);
  // Chi è stato eliminato non perde ciò che ha sul suo dispositivo.
  await other.getByRole('button', { name: 'Torna a suonare' }).click();
  await expect(other.locator('.kid')).toBeVisible();
  await other.context().close();
});
