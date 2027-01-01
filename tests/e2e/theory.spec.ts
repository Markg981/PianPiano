import { expect, test } from '@playwright/test';
import { newProfile, open, plugKeyboard, watchErrors } from './app';

const PC: Record<string, number> = { Do: 0, Re: 2, Mi: 4, Fa: 5, Sol: 7, La: 9, Si: 11 };

test('teoria: si risponde suonando, e il capitolo riuscito resta', async ({ page }) => {
  const errors = watchErrors(page);
  await plugKeyboard(page);
  await newProfile(page);
  await open(page, '#/allenamento/theory');
  await expect(page.locator('#theory-title')).toHaveText('Toni e semitoni');
  await page.getByRole('button', { name: 'Inizia la prova' }).click();
  for (let i = 0; i < 7; i++) {
    const text = (await page.locator('.todo').textContent()) ?? '';
    const m = /^Suona un (tono|semitono) (sopra|sotto) (\w+)$/.exec(text);
    expect(m, text).not.toBeNull();
    const size = (m![1] === 'tono' ? 2 : 1) * (m![2] === 'sopra' ? 1 : -1);
    await page.evaluate((n) => window.note(n), 60 + PC[m![3]] + size);
    await expect(page.locator('.theory-answer')).toContainText('Giusto');
    await page.getByRole('button', { name: i < 6 ? 'Avanti' : 'Vedi il risultato', exact: true }).click();
  }
  await expect(page.locator('.banner.ok')).toContainText('7 giuste su 7');
  await page.reload();
  await open(page, '#/allenamento/theory');
  // Il capitolo fatto resta segnato e si propone il successivo.
  await expect(page.locator('#theory-title')).toHaveText('Diesis, bemolle e bequadro');
  await expect(page.locator('.learn-path')).toContainText('Riusciti: 1 su 10');
  // Il circolo: Re maggiore ha due diesis.
  await page.getByRole('button', { name: 'Il circolo delle quinte' }).click();
  await page.getByRole('button', { name: 'Re maggiore, 2 diesis' }).click();
  await expect(page.locator('.scale-names')).toHaveText('Re Mi Fa♯ Sol La Si Do♯ Re');
  expect(errors).toEqual([]);
});

test('metodi di studio: si prepara la mano, poi si riparte a freddo', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = watchErrors(page);
  await plugKeyboard(page);
  await newProfile(page);
  // Senza brani finiti «A freddo» spiega che cosa serve.
  await open(page, '#/allenamento/cold');
  await expect(page.getByRole('button', { name: 'Vai alla libreria' })).toBeVisible();

  // «Accordo e poi note» sulla prima frase dell'Inno alla gioia, mano destra.
  await open(page, `#/impara/${encodeURIComponent('base/inno-alla-gioia')}`);
  await page.getByRole('button', { name: 'Prepara la mano' }).click();
  const status = page.locator('.light-play .player-status');
  await expect(status).toContainText('insieme, per trovare la posizione');
  await page.evaluate(() => [64, 65, 67].forEach((m) => window.note(m)));
  await expect(status).toContainText('una dopo l’altra');
  await page.getByRole('button', { name: 'Torna alla frase' }).click();
  await expect(page.locator('.light-play')).toHaveCount(0);

  // Si porta in fondo il brano a due mani, poi lo si ritrova «a freddo».
  await open(page, `#/brano/${encodeURIComponent('base/inno-alla-gioia')}`);
  const todo = page.locator('.todo');
  for (let i = 0; i < 80 && !(await page.locator('.result').isVisible()); i++) {
    const text = (await todo.textContent({ timeout: 1500 }).catch(() => '')) ?? '';
    const notes = [...text.matchAll(/(Do|Re|Mi|Fa|Sol|La|Si)(\d)/g)].map((m) => PC[m[1]] + (Number(m[2]) + 1) * 12);
    await page.evaluate((ms) => ms.forEach((m) => window.note(m, 80, 20)), notes);
    await page.waitForTimeout(70);
  }
  await expect(page.locator('.result')).toBeVisible();
  await open(page, '#/allenamento/cold');
  await expect(page.getByRole('heading', { name: /«Inno alla gioia», battut/ })).toBeVisible();
  await page.getByRole('button', { name: 'A memoria' }).click();
  await expect(todo).toHaveText('Suona a memoria');
  expect(errors).toEqual([]);
});
