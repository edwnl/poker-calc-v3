const day = new Intl.DateTimeFormat("en-AU", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Australia/Sydney",
});

export const formatDate = (date: Date) => day.format(date);

const isoDay = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: "Australia/Sydney",
});

/** As yyyy-mm-dd. */
export const formatDay = (date: Date) => isoDay.format(date);

const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Australia/Sydney",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export const formatClock = (date: Date) => clock.format(date);

export function playedFields(date: Date) {
  return {
    day: formatDay(date),
    time: formatClock(date),
    playedAt: date.toISOString(),
  };
}

// Preserve seconds and the exact DST occurrence for imported and edited games.
export function gameTime(
  day: string,
  time: string,
  source?: string,
  now = new Date(),
) {
  const value = time || formatClock(now);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(value))
    return null;
  const matches = (d: Date) =>
    Number.isFinite(d.getTime()) &&
    formatDay(d) === day &&
    formatClock(d) === value;
  if (!time && matches(now)) return now;
  if (source && time) {
    const original = new Date(source);
    if (matches(original)) return original;
  }
  // Try daylight then standard time. A skipped spring-forward time matches neither.
  for (const offset of ["+11:00", "+10:00"]) {
    const date = new Date(`${day}T${value}:00${offset}`);
    if (matches(date)) return date;
  }
  return null;
}
