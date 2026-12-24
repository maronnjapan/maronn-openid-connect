export function isHttpsCallback(uri: string | undefined): boolean {
  if (!uri || !/^https:\/\/[^/?#]/i.test(uri) || /[^\x21-\x7e]|[\\<>"`{}|^#]|%(?![\da-f]{2})/i.test(uri) || !URL.canParse(uri)) return false;
  const url = new URL(uri);
  if (url.username || url.password || ['code', 'state', 'iss', 'response', 'error'].some(name => url.searchParams.has(name))) return false;
  return true;
}
