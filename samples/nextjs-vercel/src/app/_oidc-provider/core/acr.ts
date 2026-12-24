export function parseAcrValues(acrValues: string): string[] {
  return acrValues.split(' ').filter((value) => value.length > 0);
}
