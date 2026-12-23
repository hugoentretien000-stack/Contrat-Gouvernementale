import nodemailer from 'nodemailer';

export interface Message {
  a: string;
  objet: string;
  texte: string;
  html: string;
}
export type Expediteur = (m: Message) => Promise<void>;

/** N'importe quel fournisseur SMTP convient : on change de fournisseur dans .env. */
export function creerExpediteur(env: Record<string, string | undefined> = process.env): Expediteur {
  return async (m) => {
    if (!env.SMTP_HOTE) throw new Error("Le courriel n'est pas configuré : SMTP_HOTE est absent.");
    const port = Number(env.SMTP_PORT ?? 587);
    const transport = nodemailer.createTransport({
      host: env.SMTP_HOTE,
      port,
      secure: port === 465,
      auth: env.SMTP_UTILISATEUR ? { user: env.SMTP_UTILISATEUR, pass: env.SMTP_MOT_DE_PASSE } : undefined,
      connectionTimeout: 15_000,
    });
    try {
      await transport.sendMail({ from: env.COURRIEL_EXPEDITEUR ?? env.SMTP_UTILISATEUR, to: m.a, subject: m.objet, text: m.texte, html: m.html });
    } finally {
      transport.close();
    }
  };
}
