import { expect, test } from '@playwright/test';
import { writeWav } from '../../src/audio/wav';
import { newProfile, noOverflow, open, playThrough, plugKeyboard, wanted, watchErrors } from './app';

test('dal profilo alla prima lezione suonata fino in fondo', async ({ page }) => {
  const errors = watchErrors(page);
  await plugKeyboard(page);
  await newProfile(page);
  await open(page, '#/lezioni/u3-do-re-mi');
  await expect(page.locator('h1')).toContainText('Do');
  // Le lezioni hanno più passi: si va avanti finché compare il lettore.
  for (let i = 0; i < 6 && !(await page.locator('.player .todo').count()); i++) await page.locator('main .btn.primary').last().click();
  await expect.poll(async () => (await wanted(page)).length).toBeGreaterThan(0);
  expect(await playThrough(page)).toBeGreaterThan(3);
  await expect(page.locator('.result')).toBeVisible();
  expect(errors).toEqual([]);
});

test('ritornello, Da Capo e spartito: il cursore torna indietro e il brano finisce', async ({ page }) => {
  const errors = watchErrors(page);
  await plugKeyboard(page);
  await newProfile(page);
  await open(page, '#/brano/base%2Fminuetto-e-trio');
  await expect(page.locator('.score-host svg').first()).toBeVisible();
  await expect.poll(async () => (await wanted(page)).length).toBeGreaterThan(0);
  const first = await wanted(page);
  const left = () => page.evaluate(() => document.querySelector('.score-host img')?.getBoundingClientRect().left ?? -1);
  await page.waitForTimeout(500);
  const x0 = await left();
  await page.evaluate((list) => list.forEach((m) => window.note(m)), first);
  await page.waitForTimeout(200);
  let back = false;
  for (let i = 0; i < 24 && !back; i++) {
    const midis = await wanted(page);
    if (i > 10 && midis.join() === first.join() && Math.abs((await left()) - x0) < 3) back = true;
    else await page.evaluate((list) => list.forEach((m) => window.note(m, 80, 20)), midis);
    await page.waitForTimeout(80);
  }
  expect(back).toBe(true);
  await playThrough(page);
  await expect(page.locator('.result')).toBeVisible();
  expect(errors).toEqual([]);
});

test('piano e forte si misurano dalla forza dei tasti', async ({ page }) => {
  await plugKeyboard(page);
  await newProfile(page);
  await open(page, '#/brano/base%2Feco-nella-valle');
  await expect.poll(async () => (await wanted(page)).length).toBeGreaterThan(0);
  await playThrough(page, (m) => (Math.max(...m) < 70 ? 100 : 45));
  await expect(page.locator('.result')).toContainText('La dinamica');
  await expect(page.locator('.result')).toContainText('7 su 7');
});

test('un file audio diventa spartito sul dispositivo, senza servizi', async ({ page }) => {
  await newProfile(page);
  await open(page, '#/libreria');
  // Una scaletta di note con qualche armonica: basta a riconoscerle.
  const rate = 22050;
  const tune = [60, 62, 64, 65, 67, 65, 64, 62, 60, 64, 67, 64, 60, 62, 64, 60];
  const y = new Float32Array(rate * 9);
  tune.forEach((m, i) => {
    for (let k = 0; k < rate * 0.48; k++) {
      const t = k / rate;
      const f = 440 * 2 ** ((m - 69) / 12);
      y[Math.round((0.3 + i * 0.5) * rate) + k] += 0.4 * Math.exp(-3 * t) * Math.min(1, t / 0.004) * [1, 0.5, 0.25, 0.12].reduce((s, a, h) => s + a * Math.sin(2 * Math.PI * f * (h + 1) * t), 0);
    }
  });
  await page.locator('input[type=file]').first().setInputFiles({ name: 'scaletta.wav', mimeType: 'audio/wav', buffer: Buffer.from(writeWav([y], rate)) });
  await page.locator('input[name=audio-mode]').nth(1).check();
  await page.getByRole('button', { name: 'Trasforma in spartito' }).click();
  await expect(page.locator('.audio-import table')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.audio-import')).toContainText(/1(1[89]|2[012]) battiti al minuto/);
  await page.getByRole('button', { name: 'Aggiungi alla libreria' }).click();
  await expect(page.locator('main')).toContainText('scaletta');
});

test('telefono: barra in basso, niente fuori schermo, schermo intero di traverso', async ({ page }) => {
  await plugKeyboard(page);
  await page.setViewportSize({ width: 360, height: 740 });
  await newProfile(page);
  for (const hash of ['#/', '#/lezioni', '#/libreria', '#/allenamento', '#/progressi', '#/tastiera', '#/impostazioni', '#/informazioni', '#/brano/base%2Fpreludio-in-do']) {
    await open(page, hash);
    await expect(page.locator('main h1')).toBeVisible();
    await noOverflow(page);
  }
  await page.getByRole('button', { name: 'Altro', exact: true }).click();
  await page.locator('nav.nav').getByRole('button', { name: 'Impostazioni' }).click();
  await expect(page).toHaveURL(/impostazioni/);
  await page.setViewportSize({ width: 844, height: 390 });
  await open(page, '#/brano/base%2Fsonatina-clementi');
  await page.getByRole('button', { name: 'Schermo intero' }).click();
  await expect(page.locator('.player.focus')).toBeVisible();
  await expect(page.locator('.player.focus .kbd').first()).toBeInViewport({ ratio: 0.9 });
  await page.getByRole('button', { name: 'Esci dallo schermo intero' }).click();
  await expect(page.locator('.player.focus')).toHaveCount(0);
});

test('viaggio dei bambini: la mappa si apre e la prima tappa parte', async ({ page }) => {
  const errors = watchErrors(page);
  await newProfile(page, 'child');
  await expect(page.locator('.kmap-world')).toHaveCount(32);
  await page.locator('.kmap-note.open').first().click();
  await expect(page.locator('.kmap')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('senza rete l’app si riapre lo stesso, anche in una sottocartella', async ({ page, context }) => {
  await newProfile(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('nav.nav')).toBeVisible();
  await open(page, '#/brano/base%2Fballata');
  await expect(page.locator('.score-host svg').first()).toBeVisible({ timeout: 20_000 });
  await context.setOffline(false);
});

test('le altre lingue si caricano', async ({ page }) => {
  await newProfile(page);
  for (const [lang, today] of [['en', 'Today'], ['de', 'Heute'], ['fr', 'Aujourd’hui']]) {
    await page.evaluate((l) => localStorage.setItem('pianpiano.lang', l), lang);
    await page.reload();
    await expect(page.locator('nav.nav button').first()).toHaveText(today);
    await expect(page.locator('html')).toHaveAttribute('lang', new RegExp(`^${lang}`));
  }
});
