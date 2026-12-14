export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { ensureStrapiLoopback } = await import('@/lib/redaction/cms-loopback');
    ensureStrapiLoopback();
  }
}
