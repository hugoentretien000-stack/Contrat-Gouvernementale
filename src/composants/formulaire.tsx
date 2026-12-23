'use client';
import { useActionState, type ReactNode } from 'react';

export type Reponse = { ok: boolean; message: string } | null;

/** Formulaire qui dit toujours ce qui s'est passé. */
export function Formulaire({ action, bouton, enCours, second, children }: { action: (avant: Reponse, d: FormData) => Promise<Reponse>; bouton: string; enCours?: string; second?: boolean; children?: ReactNode }) {
  const [reponse, envoyer, attente] = useActionState(action, null);
  return (
    <form action={envoyer}>
      {children}
      <div className="boutons">
        <button className={second ? 'bouton second' : 'bouton'} disabled={attente}>{attente ? (enCours ?? 'Un instant…') : bouton}</button>
      </div>
      <p role="status" className={reponse ? `note ${reponse.ok ? '' : 'alerte'}` : 'masque'}>{reponse?.message ?? ''}</p>
    </form>
  );
}
