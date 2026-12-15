const holidayCache = new Map<number, Set<string>>();

function addUtcDays(date: Date, amount: number): Date {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + amount);
  return next;
}

function fmtYmd(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function calcularPascoaUtc(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

export function getFeriadosNacionaisBrasil(year: number): Set<string> {
  const cached = holidayCache.get(year);
  if (cached) return cached;
  const set = new Set<string>([
    `${year}-01-01`,
    `${year}-04-21`,
    `${year}-05-01`,
    `${year}-09-07`,
    `${year}-10-12`,
    `${year}-11-02`,
    `${year}-11-15`,
    `${year}-11-20`,
    `${year}-12-25`,
  ]);
  set.add(fmtYmd(addUtcDays(calcularPascoaUtc(year), -2)));
  holidayCache.set(year, set);
  return set;
}

export function isDiaUtilBrasilUtc(date: Date): boolean {
  const dow = date.getUTCDay();
  if (dow === 0 || dow === 6) return false;
  return !getFeriadosNacionaisBrasil(date.getUTCFullYear()).has(fmtYmd(date));
}

export function subtrairDiasUteisBrasil(baseDate: Date, diasUteis: number): Date {
  let cursor = new Date(Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth(), baseDate.getUTCDate()));
  let restantes = diasUteis;
  while (restantes > 0) {
    cursor = addUtcDays(cursor, -1);
    if (isDiaUtilBrasilUtc(cursor)) {
      restantes -= 1;
    }
  }
  return cursor;
}
