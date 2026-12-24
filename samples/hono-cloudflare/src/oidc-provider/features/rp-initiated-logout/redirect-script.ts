const SCRIPT_UNSAFE_SCHEMES = new Set(['javascript:', 'data:', 'file:', 'vbscript:', 'blob:']);

export function scriptRedirectTargetOf(location: string): string | undefined {
  let protocol: string;
  try {
    protocol = new URL(location).protocol;
  } catch {
    return undefined;
  }
  return SCRIPT_UNSAFE_SCHEMES.has(protocol) ? undefined : location;
}

export function postLogoutRedirectScript(redirectTo: string): string {
  const target = JSON.stringify(redirectTo)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  return (
    '<script>(function () {' +
    ' var done = false;' +
    ' function go() { if (done) { return; } done = true; window.location.replace(' + target + '); }' +
    " window.addEventListener('load', go);" +
    ' window.setTimeout(go, 5000);' +
    ' })();</script>'
  );
}
