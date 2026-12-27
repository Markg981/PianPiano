/** Livello da 1 a 10 come dieci tasti di pianoforte: quelli colorati sono i passi richiesti. */
export function LevelMeter({ level }: { level: number }) {
  return (
    <span className="level-meter" aria-hidden="true">
      {Array.from({ length: 10 }, (_, i) => (
        <i key={i} className={i < level ? 'on' : ''} />
      ))}
    </span>
  );
}
