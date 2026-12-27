import { MIC_CONFIG } from '../config';

/**
 * Scelte sull'ascolto dal microfono. Valgono per questo dispositivo, non per l'allievo:
 * il microfono e la stanza sono gli stessi per tutti i profili.
 */
export interface MicSettings {
  /** L'app ascolta lo strumento dal microfono (quando non c'è una tastiera collegata col cavo). */
  enabled: boolean;
  /** Microfono scelto; null = quello predefinito del sistema. */
  deviceId: string | null;
  /** 0 = solo note decise · 1 = anche note molto leggere. */
  sensitivity: number;
  /** I suoni dell'app si ascoltano in cuffia: il microfono non li sente. */
  headphones: boolean;
  /** Accordatura dello strumento imparata ascoltando, in centesimi di semitono. */
  tuningCents: number;
}

export function defaultMicSettings(): MicSettings {
  return { enabled: false, deviceId: null, sensitivity: MIC_CONFIG.sensitivity, headphones: false, tuningCents: 0 };
}

/** Ripulisce ciò che arriva dall'archivio: valori mancanti o fuori scala tornano a quelli iniziali. */
export function normalizeMicSettings(saved: Partial<MicSettings> | null | undefined): MicSettings {
  const base = defaultMicSettings();
  if (!saved || typeof saved !== 'object') return base;
  const sensitivity = typeof saved.sensitivity === 'number' && Number.isFinite(saved.sensitivity) ? Math.max(0, Math.min(1, saved.sensitivity)) : base.sensitivity;
  const tuning = typeof saved.tuningCents === 'number' && Number.isFinite(saved.tuningCents) ? Math.max(-60, Math.min(60, Math.round(saved.tuningCents))) : 0;
  return {
    enabled: saved.enabled === true,
    deviceId: typeof saved.deviceId === 'string' && saved.deviceId ? saved.deviceId : null,
    sensitivity,
    headphones: saved.headphones === true,
    tuningCents: tuning,
  };
}
