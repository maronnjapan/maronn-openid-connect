export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  if (process.env['MARONN_REACH'] === '1') {
    const { startReach } = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ '@maronn-openid-connect/test-reach/op');
    await startReach({ target: 'nextjs', accessLog: true });
  }
  const { registerDevelopmentData } = await import('./dev-data');
  await registerDevelopmentData();
}
