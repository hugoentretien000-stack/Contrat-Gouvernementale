'use client';
import { useActionState } from 'react';
import { seConnecter } from './actions';

export function FormulaireConnexion() {
  const [etat, envoyer, attente] = useActionState(seConnecter, null);
  return (
    <form action={envoyer}>
      <label className="champ">Courriel<input name="courriel" type="email" autoComplete="username" required defaultValue={etat?.courriel} key={etat?.courriel} /></label>
      <label className="champ">Mot de passe<input name="motDePasse" type="password" autoComplete="current-password" required /></label>
      {etat?.code && <label className="champ">Code à six chiffres<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" autoFocus required /></label>}
      <p role="alert" className={etat ? 'note attention' : 'masque'}>{etat?.message ?? ''}</p>
      <button className="bouton" disabled={attente}>{attente ? 'Connexion…' : 'Me connecter'}</button>
    </form>
  );
}
