export const COMMON_TIMEZONES = [
  'Asia/Kolkata',
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Singapore',
  'Australia/Sydney',
];

export const getLocalTimezone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
};

export const formatDateTimeInZone = (isoDate, timeZone) => {
  if (!isoDate) return '—';
  const dt = new Date(isoDate);
  if (Number.isNaN(dt.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: timeZone || 'UTC',
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZoneName: 'short',
    }).format(dt);
  } catch {
    return dt.toLocaleString();
  }
};

export const toDateTimeLocalInputs = (isoDate, timeZone) => {
  const dt = isoDate ? new Date(isoDate) : null;
  if (!dt || Number.isNaN(dt.getTime())) {
    return { date: '', time: '' };
  }
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(dt);
    const get = (type) => parts.find((p) => p.type === type)?.value || '';
    const hour = get('hour') === '24' ? '00' : get('hour');
    return {
      date: `${get('year')}-${get('month')}-${get('day')}`,
      time: `${hour}:${get('minute')}`,
    };
  } catch {
    return { date: '', time: '' };
  }
};

export const zonedDateTimeToIso = (dateStr, timeStr, timeZone) => {
  if (!dateStr || !timeStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  if (![y, m, d, hh, mm].every(Number.isFinite)) return '';

  // Iterative fixed-point adjustment so wall-clock in `timeZone` resolves accurately to UTC ISO
  let utcMs = Date.UTC(y, m - 1, d, hh, mm, 0);
  for (let i = 0; i < 2; i += 1) {
    const probe = new Date(utcMs);
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(probe);
    const getNum = (type) => Number(parts.find((p) => p.type === type)?.value || 0);
    const zpHour = getNum('hour') === 24 ? 0 : getNum('hour');
    const renderedMs = Date.UTC(
      getNum('year'),
      getNum('month') - 1,
      getNum('day'),
      zpHour,
      getNum('minute'),
      getNum('second'),
    );
    const desiredMs = Date.UTC(y, m - 1, d, hh, mm, 0);
    utcMs += desiredMs - renderedMs;
  }
  return new Date(utcMs).toISOString();
};
