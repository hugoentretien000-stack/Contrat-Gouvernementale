import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { Readable } from 'node:stream';
import { avecOrganisation, bassin } from '@/bd/connexion';
import { estUuid } from '@/services/lecture';
import { utilisateurCourant } from '../../../session';

export async function GET(_q: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await utilisateurCourant();
  if (u?.role !== 'proprietaire') return new Response('Réservé au propriétaire.', { status: 403 });
  const e = estUuid(id) ? (await avecOrganisation(bassin(), u.organisationId, (c) => c.query("select fichier from exports where id = $1 and etat = 'pret'", [id]))).rows[0] : null;
  const chemin = e && join(process.cwd(), 'donnees', 'exports', basename(e.fichier));
  const taille = chemin && (await stat(/*turbopackIgnore: true*/ chemin).catch(() => null))?.size;
  if (!chemin || !taille) return new Response("Cette archive n'existe plus. Prépare-en une nouvelle.", { status: 404 });
  await avecOrganisation(bassin(), u.organisationId, (c) => c.query("insert into journal_audit (organisation_id, utilisateur_id, action, details) values ($1, $2, 'export_telecharge', $3)", [u.organisationId, u.id, { fichier: e.fichier }]));
  return new Response(Readable.toWeb(createReadStream(/*turbopackIgnore: true*/ chemin)) as ReadableStream, {
    headers: { 'content-type': 'application/zip', 'content-length': String(taille), 'content-disposition': `attachment; filename="${basename(e.fichier)}"`, 'cache-control': 'private, no-store' },
  });
}
