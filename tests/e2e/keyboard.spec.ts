import { expect, test, type Page } from '@playwright/test';
import { newProfile, open, playThrough, plugKeyboard, wanted, watchErrors } from './app';

async function addKeyboard(page: Page, keys: number, name = '', action?: string): Promise<void> {
  await open(page, '#/tastiera');
  const add = page.locator('section[aria-labelledby=ins-add]');
  await add.getByLabel('Numero di tasti, bianchi e neri').fill(String(keys));
  if (name) await add.getByLabel('Marca e modello (facoltativo)').fill(name);
  await add.getByRole('button', { name: 'Aggiungi e usa questo strumento' }).click();
  await expect(page.locator('#ins-traits')).toContainText(name || `${keys} tasti`);
  if (action) await page.locator('#ins-action').selectOption(action);
}

test('numero di tasti: la lezione si sposta d’ottava o si divide in due mani', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = watchErrors(page);
  await plugKeyboard(page);
  await newProfile(page);
  await addKeyboard(page, 32, 'Casio SA', 'mini');

  // 32 tasti, dal Fa3: la mano sinistra da Do3 a Sol3 si suona un'ottava sopra, in chiave di basso.
  await open(page, '#/lezioni/u2-mano-sinistra');
  await expect(page.locator('.key-tips')).toContainText('tasti piccoli');
  await page.getByRole('button', { name: 'Vai all’esercizio' }).click();
  await expect(page.locator('.fit-note')).toContainText('un’ottava più in alto');
  await expect.poll(() => wanted(page)).toEqual([60]);
  await expect(page.getByText('Versione trasposta')).toHaveCount(0);
  await playThrough(page);
  await expect(page.getByRole('button', { name: 'Vai alla mini-verifica', exact: true })).toBeVisible();

  // 25 tasti: due mani non ci stanno, e la verifica vale solo quando si sono suonate entrambe.
  await addKeyboard(page, 25);
  await open(page, '#/lezioni');
  await expect(page.locator('.fit-note').first()).toContainText('28 su 64 sono adattate');
  await open(page, '#/lezioni/u7-accompagnamento');
  await page.getByRole('button', { name: 'Vai all’esercizio' }).click();
  await page.getByRole('button', { name: 'Salta alla mini-verifica' }).click();
  await expect(page.locator('.fit-note')).toContainText('una alla volta');
  await playThrough(page);
  await expect(page.getByRole('button', { name: 'Vai alla conclusione senza verifica' })).toBeVisible();
  await page.locator('.fit-note').getByRole('button', { name: 'Sinistra' }).click();
  await playThrough(page);
  await expect(page.getByRole('button', { name: 'Concludi la lezione' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('tipo di tastiera: i consigli cambiano e restano salvati', async ({ page }) => {
  const errors = watchErrors(page);
  await plugKeyboard(page);
  await newProfile(page);
  await addKeyboard(page, 25, 'Yamaha PSR-E383');
  await expect(page.locator('#ins-action')).toHaveValue('light');
  await expect(page.locator('section[aria-labelledby=ins-traits]')).toContainText('Tutte le 64 lezioni si suonano come sono scritte');
  await open(page, '#/lezioni/u28-piano-e-forte');
  await expect(page.locator('.key-tips')).toContainText('risposta al tocco sia attiva');
  await open(page, '#/tastiera');
  await page.getByLabel('Suona più forte se premo con più forza').uncheck();
  await page.reload();
  await open(page, '#/lezioni/u28-piano-e-forte');
  await expect(page.locator('.key-tips')).toContainText('sempre con la stessa forza');
  await open(page, '#/allenamento/dynamics');
  await expect(page.getByRole('button', { name: 'Impostazioni della tastiera' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('una tastiera mai vista, con pochissimi tasti: la lezione si adatta nota per nota', async ({ page }) => {
  const errors = watchErrors(page);
  await plugKeyboard(page);
  await newProfile(page);
  await addKeyboard(page, 18, 'Marca Ignota');
  await expect(page.locator('#ins-guide')).toContainText('di qualunque marca');
  await expect(page.locator('section[aria-labelledby=ins-traits]')).toContainText('ottava più vicina');
  await open(page, '#/lezioni/u11-fa-sol');
  await page.getByRole('button', { name: 'Vai all’esercizio' }).click();
  await expect(page.locator('.fit-note').first()).toContainText('18 tasti');
  await playThrough(page);
  expect(errors).toEqual([]);
});
