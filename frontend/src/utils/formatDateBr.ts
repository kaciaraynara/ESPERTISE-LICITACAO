/**
 * Formata datas ISO (YYYY-MM-DD ou ISO-8601 completa) no padrão brasileiro DD/MM/AAAA
 * sem sofrer deslocamento de D-1 causado por conversão UTC -> America/Sao_Paulo.
 */
export function formatDateBrSafe(raw?: string | Date | null, fallback = '—'): string {
  if (!raw) return fallback;
  if (raw instanceof Date) {
    if (isNaN(raw.getTime())) return fallback;
    return raw.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  }
  const str = String(raw).trim();
  if (!str) return fallback;
  const isoDateOnly = str.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T00:00:00(?:\.000)?Z?$)/);
  if (isoDateOnly) {
    return `${isoDateOnly[3]}/${isoDateOnly[2]}/${isoDateOnly[1]}`;
  }
  const brDate = str.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (brDate) return str;
  const parsed = new Date(str);
  if (isNaN(parsed.getTime())) return str;
  return parsed.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}
