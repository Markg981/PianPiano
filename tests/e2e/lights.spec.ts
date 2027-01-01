import { expect, test, type Page } from '@playwright/test';
import { newProfile, open, plugKeyboard, watchErrors } from './app';

/** I LED sopra i cinque tasti da Do a Sol, con la taratura di partenza (la verifica tests/lights.test.ts). */
const KEYS = Object.entries({ 60: [48, 49], 62: [51, 52], 64: [55, 56], 65: [58, 59], 67: [61, 62] }).map(([midi, leds]) => ({ midi: Number(midi), leds }));
type Frame = number[][];

/** Un Raspberry finto: riceve i quadri come quello vero. */
async function plugStrip(page: Page): Promise<Frame[]> {
  const frames: Frame[] = [];
  await page.routeWebSocket(/:8765/, (ws) => {
    ws.onMessage((m) => {
      const d = JSON.parse(String(m)) as { type: string; leds: Frame };
      if (d.type === 'frame') frames.push(d.leds);
    });
  });
  return frames;
}
const lit = (frame: Frame | undefined) => {
  const level = new Map((frame ?? []).map(([i, ...c]) => [i, Math.max(...c)]));
  return KEYS.filter((k) => k.leds.every((i) => (level.get(i) ?? 0) > 40)).map((k) => k.midi);
};
const play = (page: Page, midi: number) => page.evaluate((m) => window.note(m), midi);

async function setup(page: Page): Promise<Frame[]> {
  const frames = await plugStrip(page);
  await plugKeyboard(page);
  await newProfile(page);
  await open(page, '#/impostazioni');
  await page.getByLabel(/Usa la striscia LED/).check();
  await open(page, '#/allenamento/lights');
  return frames;
}
const choose = async (page: Page, unit: RegExp, exercise: string) => {
  const details = page.locator('.learn-path details', { hasText: unit });
  if ((await details.getAttribute('open')) === null) await details.locator('summary').click();
  await details.getByRole('button', { name: exercise }).click();
};

test('percorso con le luci: seguendo la striscia si supera la prima tappa', async ({ page }) => {
  const errors = watchErrors(page);
  const frames = await setup(page);
  await page.getByRole('button', { name: 'Inizia' }).click();
  const result = page.locator('.banner.ok');
  await expect(async () => {
    const keys = lit(frames[frames.length - 1]);
    if (keys.length === 1) await play(page, keys[0]);
    await expect(result).toBeVisible({ timeout: 150 });
  }).toPass({ timeout: 30_000, intervals: [100] });
  await expect(result).toContainText('12 al primo colpo su 12');
  await page.reload();
  await open(page, '#/allenamento/lights');
  // Il progresso resta e si riparte dal secondo esercizio.
  await expect(page.locator('#light-ex')).toHaveText('Tutti i Do');
  expect(errors).toEqual([]);
});

test('percorso con le luci: a tempo contano le note puntuali', async ({ page }) => {
  await setup(page);
  await choose(page, /La luce a tempo/, 'Più svelto');
  // Tre giri della stessa fila di tasti, a 80 battiti al minuto (vedi `tempo-2` in src/training/lights.ts).
  const notes = [1, 2, 3].flatMap(() => [60, 64, 62, 65, 64, 67, 65, 62]);
  await page.getByRole('button', { name: 'Inizia' }).click();
  await page.locator('.light-play').waitFor();
  await page.evaluate(
    async ({ notes, beat }) => {
      // Si parte quando l'app mostra il primo giro, cioè sul primo battito: una macchina lenta non sposta la misura.
      const status = document.querySelector('.light-play .player-status')!;
      while (!status.textContent!.startsWith('Giro 1')) await new Promise(requestAnimationFrame);
      const start = performance.now();
      for (let i = 0; i < notes.length; i++) {
        await new Promise((r) => setTimeout(r, Math.max(0, start + i * beat - performance.now())));
        window.note(notes[i]);
      }
    },
    { notes, beat: 60_000 / 80 },
  );
  await expect(page.locator('.banner')).toContainText(/(2[2-4]) note a tempo su 24/, { timeout: 10_000 });
});

test('percorso con le luci: nel brano la luce sparisce un gradino alla volta', async ({ page }) => {
  test.setTimeout(90_000);
  const frames = await setup(page);
  const ode = [64, 64, 65, 67, 67, 65, 64, 62, 60, 60, 62, 64, 64, 62, 62, 64, 64, 65, 67, 67, 65, 64, 62, 60, 60, 62, 64, 62, 60, 60];
  for (const [title, expected] of [['Con tutte le luci', 30], ['Una luce per battuta', 8], ['La luce solo se ti fermi', 0], ['Al buio', 0]] as const) {
    await choose(page, /Un brano, dalla luce al buio/, title);
    await expect(page.locator('#light-ex')).toHaveText(title);
    await page.waitForTimeout(900);
    let on = 0;
    for (const midi of ode) {
      await page.waitForTimeout(110);
      if (lit(frames[frames.length - 1]).includes(midi)) on++;
      await play(page, midi);
    }
    expect(on, title).toBe(expected);
    await expect(page.locator('.banner.ok')).toContainText('30 senza aiuto su 30');
  }
  await expect(page.locator('.banner.ok')).toContainText('Hai suonato senza luci');
});
