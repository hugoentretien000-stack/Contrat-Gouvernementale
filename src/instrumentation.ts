export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.DATABASE_URL) {
    const { migrer } = await import('@/bd/migrer');
    await migrer(process.env.DATABASE_URL);
  }
}
