/** Lit un montant publié. Zéro, vide ou texte = null (« Non précisé »). */
export function lireMontant(valeur: string | number | null | undefined): number | null {
  if (valeur === null || valeur === undefined) return null;
  let n: number;
  if (typeof valeur === 'number') n = valeur;
  else {
    let s = valeur.replace(/[\s\u00a0\u202f$]|CAD/g, '');
    if (!/^\d[\d.,]*$/.test(s)) return null;
    s = /,\d{1,2}$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    n = Number(s);
  }
  return Number.isFinite(n) && n > 0 ? n : null;
}

const CAD = new Intl.NumberFormat('fr-CA', { maximumFractionDigits: 0 });

export function afficherMontant(n: number | null | undefined): string {
  return n === null || n === undefined ? 'Non précisé' : `${CAD.format(n).replace(/[\u00a0\u202f]/g, ' ')} $`;
}
