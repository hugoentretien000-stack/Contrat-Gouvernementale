import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { Carreau, NOMS_DECISION, NOMS_PERTINENCE, nomZone } from '@/composants/avis';
import { Formulaire } from '@/composants/formulaire';
import { afficherDate, afficherMois, afficherMoment } from '@/noyau/dates';
import { afficherMontant } from '@/noyau/montants';
import { NOMS_CRITERES, type Critere } from '@/noyau/score';
import { fiche } from '@/services/lecture';
import { avecSession } from '../../../session';
import { corriger, decider, noter } from './actions';

const lire = cache((id: string) => avecSession((c) => fiche(c, id)));
type P = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  return { title: (await lire((await params).id))?.a.titre ?? 'Avis introuvable' };
}

const NOMS_STATUT: Record<string, string> = { ouvert: 'Ouvert', ferme: 'Fermé', attribue: 'Attribué', annule: 'Annulé' };
const NOMS_CHAMPS: Record<string, string> = { ferme_le: 'Fermeture', questions_avant: 'Fin des questions', visite_le: 'Visite', statut: 'État', documents: 'Document ajouté', titre: 'Titre', valeur_estimee: 'Valeur estimée', debut_contrat: 'Début du contrat', fin_contrat: 'Fin du contrat', duree_mois: 'Durée (mois)', type_procedure: 'Procédure', description: 'Description', publie_le: 'Publication', lien_officiel: 'Lien officiel', nature: 'Nature' };
const lisible = (v: unknown) => (v === null || v === undefined ? 'rien' : typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) ? afficherMoment(new Date(v)) : (NOMS_STATUT[String(v)] ?? String(v).slice(0, 300)));

export default async function Page({ params }: P) {
  const { id } = await params;
  const f = await lire(id);
  if (!f) notFound();
  const { a } = f;
  const ouvert = a.statut === 'ouvert' && (!a.ferme_le || a.ferme_le > new Date());
  const suggestion = ouvert ? a.details?.decision : null;
  const total = f.attributions.reduce((s: number, x: { montant: number | null }) => s + (x.montant ?? 0), 0);

  return (
    <>
      <header className="titre-fiche">
        <Carreau publie={a.publie_le} ferme={a.ferme_le} ouvert={a.statut === 'ouvert'} />
        <div>
          <h1>{a.titre}</h1>
          <p><Link href={`/organismes/${a.organisme_id}`}>{a.organisme}</Link></p>
          <p className="rangee petit">
            <span className={`etiquette ${a.pertinence === 'a_verifier' ? 'attention' : a.pertinence === 'rejete' ? 'neutre' : ''}`}>{NOMS_PERTINENCE[a.pertinence]}{a.volet_vitres ? ' avec vitres' : ''}</span>
            {!ouvert && <span className="etiquette neutre">{a.statut === 'ouvert' ? 'Fermé' : NOMS_STATUT[a.statut]}</span>}
            <span>Numéro {a.numero}</span>
          </p>
        </div>
      </header>

      {!a.processus_public_verifie && <p className="note attention">Processus public à vérifier. Il manque : {a.preuve_manques.join(', ')}.</p>}

      <div className="reponses">
        <section>
          <h2>Est-ce pour nous ?</h2>
          {suggestion && <p><strong>{NOMS_DECISION[suggestion]}.</strong> Score {a.score} sur 100, établi avec {a.confiance} % des critères connus.</p>}
          <ul className="puces">{(suggestion ? a.details.raisons : a.motifs).map((r: string) => <li key={r}>{r}</li>)}</ul>
          {a.batiment_raison && a.pertinence !== 'secondaire' && a.pertinence !== 'rejete' && <p className={`note ${a.batiment === 'trop_haut' ? 'alerte' : a.batiment === 'a_confirmer' ? 'attention' : ''}`}>{a.batiment === 'trop_haut' ? 'Trop haut pour toi. ' : ''}{a.batiment_raison}.</p>}
          {suggestion && <p>Principal risque : {a.details.risque.charAt(0).toLowerCase() + a.details.risque.slice(1)}.</p>}
          {suggestion && a.admissibilite === 'information_manquante' && <p className="doux petit">Admissibilité inconnue : les exigences sont dans les documents, à lire sur le site officiel.</p>}
        </section>
        <section>
          <h2>Combien ?</h2>
          {total > 0 ? <p><strong>{afficherMontant(total)}</strong>, montant attribué</p> : <p><strong>{afficherMontant(a.valeur_estimee)}</strong>{a.valeur_estimee ? ', valeur estimée publiée' : ''}</p>}
          {(total > 0 || a.valeur_estimee) && <p className="doux petit">{a.taxes_incluses === null ? "La source ne précise pas si les taxes sont comprises." : a.taxes_incluses ? 'Taxes comprises.' : 'Avant taxes.'}</p>}
        </section>
        <section>
          <h2>Quand ?</h2>
          <dl className="paires">
            <dt>Publication</dt><dd>{a.publie_le ? afficherDate(a.publie_le) : 'Non précisé'}</dd>
            {a.visite_le && <><dt>Visite</dt><dd>{afficherMoment(a.visite_le)}</dd></>}
            {a.questions_avant && <><dt>Fin des questions</dt><dd>{afficherMoment(a.questions_avant)}</dd></>}
            <dt>Fermeture</dt><dd>{a.ferme_le ? afficherMoment(a.ferme_le) : 'Non précisé'}</dd>
            <dt>Contrat</dt><dd>{a.debut_contrat || a.fin_contrat ? `${a.debut_contrat ? `du ${afficherDate(a.debut_contrat)}` : ''} ${a.fin_contrat ? `au ${afficherDate(a.fin_contrat)}` : ''}` : a.duree_mois ? `${a.duree_mois} mois` : 'Non précisé'}</dd>
          </dl>
          {a.fenetre_debut && a.fenetre_fin > new Date() && <p>Prochain appel d'offres <strong>estimé</strong> entre {afficherMois(a.fenetre_debut)} et {afficherMois(a.fenetre_fin)}. <span className="doux petit">{a.methode}</span></p>}
        </section>
        <section>
          <h2>Que faut-il ?</h2>
          <p>{a.type_procedure ?? 'Procédure non précisée'}</p>
          {f.documents.length > 0 ? <ul className="puces">{f.documents.map((d) => <li key={d.adresse}>{/^https:\/\//.test(d.adresse) ? <a href={d.adresse} rel="noreferrer" target="_blank">{d.titre}</a> : d.titre}</li>)}</ul> : <p className="doux">Les documents et les exigences se consultent sur le site officiel.</p>}
          <p><Link href="/dossier">Vérifier mon dossier d'entreprise</Link></p>
        </section>
        <section>
          <h2>Quelle est la prochaine étape ?</h2>
          {ouvert ? (
            <>
              <p>{a.decision ? `Ta décision : ${(NOMS_DECISION[a.decision] ?? '').toLowerCase()}.` : "Lis l'avis officiel, puis choisis."}</p>
              <form action={decider.bind(null, id)}>
                <div className="boutons">{(['etudier', 'surveiller', 'passer'] as const).map((d) => <button key={d} className="bouton second" name="decision" value={d} aria-pressed={a.decision === d}>{{ etudier: 'Je l’étudie', surveiller: 'Je le surveille', passer: 'Je passe' }[d]}</button>)}</div>
              </form>
              <p className="doux petit">Les avis étudiés ou surveillés donnent des rappels 14, 7, 3 et 1 jour avant la fermeture.</p>
            </>
          ) : <p>{a.fenetre_debut ? "Prépare-toi pour le prochain appel d'offres." : 'Cet avis est terminé.'} Il reste utile pour connaître les prix et les concurrents.</p>}
        </section>
      </div>

      <div>
        {(f.attributions.length > 0 || f.soumissionnaires.length > 0) && (
          <details open>
            <summary>Résultat</summary>
            <div>
              <ul className="puces">{f.attributions.map((x, i) => <li key={i}>{x.fournisseur ?? 'Fournisseur non précisé'} : {afficherMontant(x.montant)}{x.fin ? `, jusqu'au ${afficherDate(x.fin)}` : ''}</li>)}</ul>
              {f.soumissionnaires.length > 0 && <><h3>{f.soumissionnaires.length} soumissionnaire{f.soumissionnaires.length > 1 ? 's' : ''}</h3><ul className="puces">{f.soumissionnaires.map((s) => <li key={s.nom}>{s.nom} : {afficherMontant(s.montant)}{s.gagnant ? ', retenu' : ''}</li>)}</ul></>}
            </div>
          </details>
        )}
        {f.lots.length > 0 && <details open><summary>Lots</summary><ul className="puces">{f.lots.map((l) => <li key={l.numero}>Lot {l.numero} : {l.titre}{l.valeur_estimee ? `, ${afficherMontant(l.valeur_estimee)}` : ''}</li>)}</ul></details>}
        {a.description && <details><summary>Description complète</summary><p className="texte">{a.description}</p></details>}
        {a.details?.criteres && ouvert && (
          <details>
            <summary>Détail du score</summary>
            <ul className="bareme">{a.details.criteres.map((c: { critere: Critere; poids: number; points: number | null; raison: string }) => <li key={c.critere}><strong>{NOMS_CRITERES[c.critere]}</strong><span>{c.points === null ? 'inconnu' : `${c.points} sur ${c.poids}`}</span><span className="doux petit">{c.raison}</span></li>)}</ul>
          </details>
        )}
        {f.contacts.length > 0 && <details><summary>Personne-ressource officielle</summary><div><p className="doux petit">Pendant l'appel d'offres, ne communique qu'avec cette personne.</p><ul className="puces">{f.contacts.map((k, i) => <li key={i}>{[k.nom, k.courriel, k.telephone].filter(Boolean).join(', ')}</li>)}</ul></div></details>}
        <details>
          <summary>Historique{f.versions.length > 0 ? ` (${f.versions.length})` : ''}</summary>
          <div>
            {f.versions.map((v, i) => <div key={i}><h3>{afficherMoment(v.vu_le)}{v.important ? ', important' : ''}</h3><ul className="puces">{Object.entries(v.changements as Record<string, { avant: unknown; apres: unknown }>).map(([k, x]) => <li key={k}>{NOMS_CHAMPS[k] ?? k} : {lisible(x.avant)} → {lisible(x.apres)}</li>)}</ul></div>)}
            <p className="doux petit">Repéré le {afficherMoment(a.detecte_le)} dans : {a.source_nom}. {a.alerte_le ? `Alerte envoyée le ${afficherMoment(a.alerte_le)}.` : ''}</p>
          </div>
        </details>
        <details>
          <summary>Mal classé ?</summary>
          <Formulaire action={corriger.bind(null, id)} bouton="Corriger le classement" second>
            <label className="champ">Cet avis est plutôt<select name="correction" defaultValue={a.correction_pertinence ?? ''} required><option value="" disabled>Choisir</option><option value="coeur">Lavage de vitres</option><option value="connexe">Service connexe</option><option value="secondaire">Entretien ménager</option><option value="rejete">Sans rapport</option></select><small>Tes corrections servent à évaluer et améliorer le filtre.</small></label>
          </Formulaire>
        </details>
        <details>
          <summary>Mes notes</summary>
          <Formulaire action={noter.bind(null, id)} bouton="Enregistrer la note" second>
            <label className="champ"><span className="masque">Note</span><textarea name="note" rows={4} defaultValue={a.note ?? ''} maxLength={5000} /></label>
          </Formulaire>
        </details>
      </div>

      {a.lien_officiel && <div className="barre"><a className="bouton" href={a.lien_officiel} target="_blank" rel="noreferrer">Ouvrir l'avis officiel</a></div>}
    </>
  );
}
