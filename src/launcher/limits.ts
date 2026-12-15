const MONTHS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
];
function valid(
  y: number,
  m: number,
  d: number,
  h: number,
  min: number,
  s = 0,
): boolean {
  const dt = new Date(Date.UTC(y, m - 1, d, h, min, s));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d &&
    h >= 0 &&
    h < 24 &&
    min >= 0 &&
    min < 60 &&
    s >= 0 &&
    s < 60
  );
}
export function isoTime(text: string): Date | null {
  const m =
    /^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)(?::(\d\d))?(?:\.\d+)?(?:Z|[+-]\d\d:?\d\d)?$/.exec(
      text,
    );
  if (!m || !valid(+m[1]!, +m[2]!, +m[3]!, +m[4]!, +m[5]!, +(m[6] || 0)))
    return null;
  const dt = new Date(
    text.replace(' ', 'T') + (/(?:Z|[+-]\d\d:?\d\d)$/.test(text) ? '' : 'Z'),
  );
  return Number.isFinite(+dt) ? dt : null;
}
function zoneName(name: string | undefined): string | undefined {
  if (!name) return undefined;
  try {
    new Intl.DateTimeFormat('en', { timeZone: name });
    return name;
  } catch {
    return 'UTC';
  }
}
function parts(date: Date, zone: string): number[] {
  const ps = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(date);
  return ['year', 'month', 'day', 'hour', 'minute', 'second'].map((k) =>
    Number(ps.find((p) => p.type === k)?.value),
  );
}
function offset(date: Date, zone: string): number {
  const p = parts(date, zone);
  return (
    Date.UTC(p[0]!, p[1]! - 1, p[2]!, p[3], p[4], p[5]) -
    Math.trunc(+date / 1000) * 1000
  );
}
function zoned(
  y: number,
  m: number,
  d: number,
  h: number,
  min: number,
  zone: string | undefined,
  now: Date,
  fold = 0,
): Date | null {
  if (!valid(y, m, d, h, min)) return null;
  const wall = Date.UTC(y, m - 1, d, h, min);
  if (!zone) return new Date(wall + now.getTimezoneOffset() * 60000);
  const offsets = [
    ...new Set(
      [-2, -1, 0, 1, 2].map((days) =>
        offset(new Date(wall + days * 86400000), zone),
      ),
    ),
  ];
  const matches = offsets
    .map((o) => new Date(wall - o))
    .filter((dt) => {
      const p = parts(dt, zone);
      return (
        p[0] === y && p[1] === m && p[2] === d && p[3] === h && p[4] === min
      );
    })
    .sort((a, b) => +a - +b);
  if (matches.length) return matches[Math.min(fold, matches.length - 1)]!;
  return new Date(wall - offset(new Date(wall - 86400000), zone));
}
const hour = (n: string, ampm?: string): number =>
  !ampm
    ? +n
    : +n < 1 || +n > 12
      ? -1
      : (+n % 12) + (ampm.toLowerCase() === 'pm' ? 12 : 0);
export function parseReset(text: string, now: Date = new Date()): Date | null {
  for (const m of text.matchAll(
    /\d{4}-\d\d-\d\d[T ]\d\d:\d\d(?::\d\d)?(?:\.\d+)?(?:Z|[+-]\d\d:?\d\d)?/g,
  )) {
    const d = isoTime(m[0]);
    if (d && d > now) return d;
  }
  const m =
    /(?:resets?|try again)(?: at| on)? +([A-Za-z]{3})[a-z]* +(\d{1,2})(?:st|nd|rd|th)?,?(?: +(\d{4}),?)? +(?:at +)?(\d{1,2})(?::(\d\d))? ?([ap]m)?(?: *\(([^)]+)\))?/i.exec(
      text,
    );
  if (m && MONTHS.includes(m[1]!.toLowerCase())) {
    const zone = zoneName(m[7]);
    let year = m[3] ? +m[3] : zone ? parts(now, zone)[0]! : now.getFullYear();
    const month = MONTHS.indexOf(m[1]!.toLowerCase()) + 1;
    const h = hour(m[4]!, m[6]);
    let d = zoned(year, month, +m[2]!, h, +(m[5] || 0), zone, now);
    if (d && !m[3] && +d < +now - 86400000)
      d = zoned(++year, month, +m[2]!, h, +(m[5] || 0), zone, now);
    if (d) return d;
  }
  for (const m of text.matchAll(/\b(?:in|after)\s+(?=\d)/gi)) {
    const tail = text
      .slice(m.index! + m[0].length, m.index! + m[0].length + 60)
      .split(/[;\n]|\.\s/)[0]!;
    let seconds = 0;
    for (const n of tail.matchAll(
      /(\d+(?:\.\d+)?)\s*(days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b/gi,
    ))
      seconds +=
        +n[1]! *
        { d: 86400, h: 3600, m: 60, s: 1 }[n[2]![0]!.toLowerCase() as 'd']!;
    if (
      seconds > 0 &&
      Number.isFinite(seconds) &&
      Number.isFinite(+new Date(+now + seconds * 1000))
    )
      return new Date(+now + seconds * 1000);
  }
  const c =
    /(?:resets?|try again)(?: at)? +(\d{1,2})(?::(\d\d))? ?([ap]m)(?: *\(([^)]+)\))?/i.exec(
      text,
    );
  if (c) {
    const zone = zoneName(c[4]);
    const p = zone
      ? parts(now, zone)
      : [now.getFullYear(), now.getMonth() + 1, now.getDate()];
    let fold = 0;
    if (zone) {
      const np = parts(now, zone);
      const first = zoned(np[0]!, np[1]!, np[2]!, np[3]!, np[4]!, zone, now);
      if (first && offset(now, zone) !== offset(first, zone)) fold = 1;
    }
    let result = zoned(
      p[0]!,
      p[1]!,
      p[2]!,
      hour(c[1]!, c[3]),
      +(c[2] || 0),
      zone,
      now,
      fold,
    );
    if (result && result <= now) {
      const day = new Date(Date.UTC(p[0]!, p[1]! - 1, p[2]! + 1));
      result = zoned(
        day.getUTCFullYear(),
        day.getUTCMonth() + 1,
        day.getUTCDate(),
        hour(c[1]!, c[3]),
        +(c[2] || 0),
        zone,
        now,
      );
    }
    return result;
  }
  return null;
}
export function parseAgyUsage(text: string): Date | null {
  const dates: Date[] = [];
  for (const line of text.split('\n')) {
    const p = line.split('\t').map((s) => s.trim());
    if (p.length < 4 || !/^gemini/i.test(p[0]!)) continue;
    const pct = /(\d+(?:\.\d+)?)%/.exec(p[2]!);
    const date = isoTime(p[3]!);
    if (pct && +pct[1]! <= 0 && date) dates.push(date);
  }
  return dates.length ? new Date(Math.max(...dates.map(Number))) : null;
}
