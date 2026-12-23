import yauzl from 'yauzl';

export function extraire(chemin: string): Promise<Map<string, Buffer>> {
  return new Promise((ok, echec) => {
    const sortie = new Map<string, Buffer>();
    yauzl.open(chemin, { lazyEntries: true }, (e, zip) => {
      if (e || !zip) return echec(e);
      zip.on('entry', (entree) => {
        if (entree.fileName.endsWith('/')) return zip.readEntry();
        zip.openReadStream(entree, (e2, flux) => {
          if (e2 || !flux) return echec(e2);
          const blocs: Buffer[] = [];
          flux.on('data', (b) => blocs.push(b));
          flux.on('end', () => { sortie.set(entree.fileName, Buffer.concat(blocs)); zip.readEntry(); });
        });
      });
      zip.on('end', () => ok(sortie));
      zip.on('error', echec);
      zip.readEntry();
    });
  });
}
