import type { Metadata } from 'next';
import { Formulaire } from '@/composants/formulaire';
import { afficherMoment } from '@/noyau/dates';
import { NOMS_ZONES } from '@/noyau/territoire';
import { avecSession } from '../../session';
import { demanderExport, enregistrerAlertes, essayerCourriel, activerVerification, preparerVerification } from './actions';

export const metadata: Metadata = { title: 'Réglages' };
const heures = Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h} h</option>);
const ETATS: Record<string, string> = { en_attente: 'En attente', en_cours: 'En préparation', pret: 'Prête', echec: 'Échec' };

export default async function Page() {
  const { p, exports, u } = await avecSession(async (c, u) => ({
    u,
    p: (await c.query('select * from profil_entreprise')).rows[0],
    exports: (await c.query('select id, etat, taille, erreur, cree_le from exports order by cree_le desc limit 3')).rows,
  }));
  const proprio = u.role === 'proprietaire';
  const secret = proprio && !u.totpActif ? await preparerVerification() : null;
  return (
    <>
      <h1>Réglages</h1>
      {!proprio && <p className="note">Seul le propriétaire peut modifier les réglages.</p>}
      <section className="entete">
        <h2>Alertes et secteurs</h2>
        <Formulaire action={enregistrerAlertes} bouton="Enregistrer">
          <label className="champ">Courriel des alertes<input name="courriel" type="email" defaultValue={p.courriel_alertes ?? ''} required /></label>
          <label className="champ">Heure du résumé du matin<select name="resume" defaultValue={p.heure_resume}>{heures}</select><small>Aucun message s'il n'y a rien d'utile.</small></label>
          <div className="filtres"><label className="champ">Silence à partir de<select name="silenceDebut" defaultValue={p.silence_debut}>{heures}</select></label><label className="champ">jusqu'à<select name="silenceFin" defaultValue={p.silence_fin}>{heures}</select></label></div>
          <fieldset className="entete"><legend><strong>Secteurs</strong></legend>{Object.entries(NOMS_ZONES).filter(([k]) => k !== 'peripherie').map(([k, n]) => <label key={k} className="coche"><input type="checkbox" name="zones" value={k} defaultChecked={p.zones.includes(k)} />{n}</label>)}</fieldset>
        </Formulaire>
        <Formulaire action={essayerCourriel} bouton="Envoyer un courriel d'essai" enCours="Envoi…" second />
      </section>
      {proprio && (
        <section className="entete">
          <h2>Double vérification</h2>
          {u.totpActif ? <p className="note">Active. Un code de ton téléphone est demandé à chaque connexion.</p> : (
            <>
              <p>Protège ton compte avec un code à six chiffres. Dans ton application d'authentification, ajoute un compte avec cette clé :</p>
              <p className="texte"><strong>{secret!.match(/.{4}/g)!.join(' ')}</strong></p>
              <p><a href={`otpauth://totp/Contrats%20publics:${encodeURIComponent(u.courriel)}?secret=${secret}&issuer=Contrats%20publics`}>Ouvrir dans mon application</a></p>
              <Formulaire action={activerVerification} bouton="Activer"><label className="champ">Code affiché<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" required /></label></Formulaire>
            </>
          )}
        </section>
      )}
      {proprio && (
        <section className="entete">
          <h2>Exporter tout mon projet</h2>
          <p>Une archive complète : code, historique, base de données, documents et conversation. Elle permet de tout reconstruire ailleurs ou de continuer avec une autre IA. Les mots de passe et les clés n'y sont jamais.</p>
          <Formulaire action={demanderExport} bouton="Exporter tout mon projet" />
          {exports.length > 0 && <ul className="liste">{exports.map((e) => <li key={e.id} className="ligne"><div><p>{afficherMoment(e.cree_le)}</p><p className="rangee petit"><span className={`etiquette ${e.etat === 'echec' ? 'alerte' : ''}`}>{ETATS[e.etat]}</span>{e.etat === 'pret' && <a href={`/api/exports/${e.id}`}>Télécharger ({(e.taille / 2 ** 20).toFixed(1).replace('.', ',')} Mo)</a>}{e.erreur && <span>{e.erreur}</span>}</p></div></li>)}</ul>}
        </section>
      )}
    </>
  );
}
