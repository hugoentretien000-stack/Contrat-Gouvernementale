import type { Metadata } from 'next';
import { Formulaire } from '@/composants/formulaire';
import { afficherDate } from '@/noyau/dates';
import { FAITS_INITIAUX } from '@/services/dossier';
import { avecSession } from '../../session';
import { enregistrerFait } from './actions';

export const metadata: Metadata = { title: "Dossier d'entreprise" };

export default async function Page() {
  const faits = (await avecSession((c) => c.query('select code, question, valeur, confirme_le, expire_le::text from faits_entreprise'))).rows;
  const ordre = new Map(FAITS_INITIAUX.map((f, i) => [f.code, i]));
  faits.sort((a, b) => (ordre.get(a.code) ?? 99) - (ordre.get(b.code) ?? 99));
  const confirmes = faits.filter((f) => f.confirme_le).length;
  return (
    <>
      <header className="entete">
        <h1>Dossier d'entreprise</h1>
        <p>{confirmes} élément{confirmes > 1 ? 's' : ''} confirmé{confirmes > 1 ? 's' : ''} sur {faits.length}. Le site n'invente rien : ce qui manque reste « À FOURNIR ».</p>
        <progress value={confirmes} max={faits.length} aria-label="Dossier rempli" />
      </header>
      <div>
        {faits.map((f) => (
          <details key={f.code}>
            <summary><span>{f.question}<br /><span className="petit">{f.valeur ? <span className="doux">{f.valeur}</span> : <span className="etiquette attention">À FOURNIR</span>}{f.valeur && !f.confirme_le && <> <span className="etiquette attention">À confirmer</span></>}</span></span></summary>
            <Formulaire action={enregistrerFait.bind(null, f.code)} bouton="Confirmer cette information">
              <label className="champ">Valeur exacte<input name="valeur" defaultValue={f.valeur ?? ''} maxLength={500} /><small>Laisse vide si tu ne le sais pas encore.</small></label>
              <label className="champ">Date d'expiration, s'il y en a une<input name="expire" type="date" defaultValue={f.expire_le ?? ''} /></label>
              {f.confirme_le && <p className="doux petit">Confirmé le {afficherDate(f.confirme_le)}</p>}
            </Formulaire>
          </details>
        ))}
      </div>
    </>
  );
}
