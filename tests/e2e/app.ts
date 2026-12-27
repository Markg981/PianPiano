import { expect, type Page } from '@playwright/test';

declare global {
  interface Window {
    note: (midi: number, velocity?: number, ms?: number) => void;
  }
}

/** Una tastiera MIDI finta, collegata prima che l'app si apra. */
export async function plugKeyboard(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const input = { id: 'y', name: 'Digital Keyboard', manufacturer: 'Yamaha', state: 'connected', type: 'input', onmidimessage: null as null | ((e: unknown) => void) };
    Object.defineProperty(navigator, 'requestMIDIAccess', { value: async () => ({ inputs: { forEach: (f: (i: unknown) => void) => f(input) }, onstatechange: null }) });
    const send = (...d: number[]) => input.onmidimessage?.({ data: new Uint8Array(d), timeStamp: performance.now() });
    window.note = (midi, velocity = 80, ms = 60) => {
      send(0x90, midi, velocity);
      setTimeout(() => send(0x80, midi, 0), ms);
    };
  });
}

/** Errori veri della pagina; le richieste al servizio audio e ai LED, spenti, non contano. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/8766|8765|ERR_CONNECTION/.test(`${m.text()} ${m.location().url}`)) errors.push(m.text());
  });
  return errors;
}

export async function newProfile(page: Page, age: 'little' | 'child' | 'teen' | 'adult' = 'adult', name = 'Prova'): Promise<void> {
  await page.goto('./');
  await page.locator('#ob-name').fill(name);
  await page.locator('input[name="ob-age"]').nth(['little', 'child', 'teen', 'adult'].indexOf(age)).check();
  await page.locator('form button[type=submit]').click();
  const done = page.locator(age === 'little' || age === 'child' ? '.kid' : 'nav.nav');
  // Con la tastiera finta il passo dice «Continua», senza dice «Continua in modalità demo».
  const next = page.getByRole('button', { name: /^(Continua|Parto da zero|Salta)/ });
  for (let i = 0; i < 20 && !(await done.isVisible()); i++) {
    if ((await next.count()) && (await next.first().isEnabled())) await next.first().click();
    await page.waitForTimeout(250);
  }
  await expect(done).toBeVisible();
}

export async function open(page: Page, hash: string): Promise<void> {
  await page.evaluate((h) => {
    location.hash = h;
  }, hash);
}

const PC: Record<string, number> = { Do: 0, Re: 2, Mi: 4, Fa: 5, Sol: 7, La: 9, Si: 11 };
/** «Da suonare: Do♯4 · Sol4» → numeri MIDI. */
export async function wanted(page: Page): Promise<number[]> {
  const text = (await page.locator('.todo').textContent({ timeout: 2000 }).catch(() => '')) ?? '';
  if (!text.startsWith('Da suonare:')) return [];
  return [...text.matchAll(/(Do|Re|Mi|Fa|Sol|La|Si)([♯♭]?)(\d)/g)].map((m) => PC[m[1]] + (m[2] === '♯' ? 1 : m[2] === '♭' ? -1 : 0) + (Number(m[3]) + 1) * 12);
}

/** Suona ciò che l'app chiede, fino al risultato. */
export async function playThrough(page: Page, velocity: (midis: number[]) => number = () => 80, max = 600): Promise<number> {
  for (let i = 0; i < max; i++) {
    const midis = await wanted(page);
    if (midis.length === 0) return i;
    await page.evaluate(([list, v]) => (list as number[]).forEach((m) => window.note(m, v as number, 20)), [midis, velocity(midis)] as const);
    await page.waitForTimeout(35);
  }
  return max;
}

/** Niente deve uscire dai bordi dello schermo. */
export async function noOverflow(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(2);
}
