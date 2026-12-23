/** Minuscules, sans accents ni ponctuation, espaces simples. */
export function normaliser(s: string | null | undefined): string {
  return (s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function paires(s: string): Map<string, number> {
  const m = new Map<string, number>();
  const t = normaliser(s).replace(/ /g, '_');
  for (let i = 0; i < t.length - 1; i++) {
    const p = t.slice(i, i + 2);
    m.set(p, (m.get(p) ?? 0) + 1);
  }
  return m;
}

/** Indice de Dice sur les paires de lettres : 0 (rien en commun) à 1 (identique). */
export function similarite(a: string, b: string): number {
  const x = paires(a);
  const y = paires(b);
  let commun = 0;
  let total = 0;
  for (const [p, n] of x) {
    commun += Math.min(n, y.get(p) ?? 0);
    total += n;
  }
  for (const n of y.values()) total += n;
  return total === 0 ? 0 : (2 * commun) / total;
}
