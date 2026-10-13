// Windows runner process-tree shutdown can hang on the Vite child. Close ONLY our verified local helper.
export default async function teardown() {
  if (process.platform !== 'win32') return;
  const response = await fetch('http://127.0.0.1:4175/__baseline/identity', { signal: AbortSignal.timeout(2000) }).catch(() => undefined);
  if (!response?.ok) return;
  const identity: unknown = await response.json();
  if (!identity || typeof identity !== 'object' || !('purpose' in identity) || identity.purpose !== 'FE-BASELINE-01'
    || !('pid' in identity) || typeof identity.pid !== 'number' || !Number.isSafeInteger(identity.pid) || identity.pid <= 0) {
    throw new Error('Refusing to stop unverified baseline helper');
  }
  try { process.kill(identity.pid); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error; }
}
