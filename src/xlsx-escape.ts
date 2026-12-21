// Only used on text for which XLSX encoding provenance was established.
export type LegacyRuleText = Record<number, Record<string, string>>;
export function decodeExcelEscapes(value: string): string {
  return value.replace(/_x([0-9a-f]{4})_/gi, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
}
