import { useEffect } from 'react';

/**
 * Schermo acceso mentre si suona: su telefono e tablet nessuno tocca lo schermo per minuti, e
 * senza questo si spegnerebbe a metà brano. Si tiene acceso per un po' dopo l'ultima nota e per
 * tutto il tempo in cui l'app suona o segue il metronomo; poi torna a decidere il dispositivo.
 */
interface Sentinel {
  release(): Promise<void>;
  addEventListener?(type: 'release', fn: () => void): void;
}
export interface WakeLockApi {
  request(type: 'screen'): Promise<Sentinel>;
}

/** Quanto resta acceso dopo l'ultima nota. */
export const AWAKE_AFTER_NOTE_MS = 3 * 60_000;

export class ScreenAwake {
  private sentinel: Sentinel | null = null;
  private asking = false;
  private holders = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly api: () => WakeLockApi | undefined,
    private readonly visible: () => boolean = () => true,
  ) {}

  hold(id: string): void {
    this.holders.add(id);
    void this.sync();
  }
  drop(id: string): void {
    this.holders.delete(id);
    void this.sync();
  }
  /** Una nota: lo schermo resta acceso ancora per `AWAKE_AFTER_NOTE_MS`. */
  note(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.drop('note');
    }, AWAKE_AFTER_NOTE_MS);
    if (!this.holders.has('note') || !this.sentinel) this.hold('note');
  }

  get active(): boolean {
    return this.sentinel !== null;
  }

  /** Il blocco si perde da solo quando la pagina va in secondo piano: al ritorno si richiede. */
  async sync(): Promise<void> {
    const wanted = this.holders.size > 0 && this.visible();
    if (!wanted) {
      const old = this.sentinel;
      this.sentinel = null;
      await old?.release().catch(() => undefined);
      return;
    }
    const api = this.api();
    if (this.sentinel || this.asking || !api) return;
    this.asking = true;
    try {
      const s = await api.request('screen');
      this.sentinel = s;
      s.addEventListener?.('release', () => {
        if (this.sentinel === s) this.sentinel = null;
      });
    } catch {
      // Batteria scarica o permesso negato: l'app funziona lo stesso.
    } finally {
      this.asking = false;
    }
    if (this.sentinel && (this.holders.size === 0 || !this.visible())) await this.sync();
  }
}

export const screenAwake = new ScreenAwake(
  () => (typeof navigator === 'undefined' ? undefined : (navigator as unknown as { wakeLock?: WakeLockApi }).wakeLock),
  () => typeof document === 'undefined' || !document.hidden,
);
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => void screenAwake.sync());

export function useScreenAwake(id: string, on: boolean): void {
  useEffect(() => {
    if (!on) return;
    screenAwake.hold(id);
    return () => screenAwake.drop(id);
  }, [id, on]);
}
