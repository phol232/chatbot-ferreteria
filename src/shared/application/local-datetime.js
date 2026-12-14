const pad = (value) => String(value).padStart(2, '0');

function parse(localDateTime) {
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(localDateTime);
  if (!match) throw new TypeError(`Fecha y hora local inválida: ${localDateTime}`);
  const [, year, month, day, hour, minute, second = '00'] = match;
  return new Date(Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second)));
}

export function toLocalDateTime(date, timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
      .formatToParts(date)
      .map((part) => [part.type, part.value])
  );
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
}

export function describeLocalDateTime(localDateTime) {
  const date = parse(localDateTime);
  const day = new Intl.DateTimeFormat('es-PE', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(date);
  const hours = date.getUTCHours();
  const suffix = hours < 12 ? 'a. m.' : 'p. m.';
  const displayHour = hours % 12 === 0 ? 12 : hours % 12;
  return `${day}, ${displayHour}:${pad(date.getUTCMinutes())} ${suffix}`;
}

export function describeOpening(localDateTime) {
  const date = parse(localDateTime);
  const day = new Intl.DateTimeFormat('es-PE', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(date);
  const hours = date.getUTCHours();
  const displayHour = hours % 12 === 0 ? 12 : hours % 12;
  return `el ${day} a partir de las ${displayHour}:${pad(date.getUTCMinutes())} ${hours < 12 ? 'a. m.' : 'p. m.'}`;
}
