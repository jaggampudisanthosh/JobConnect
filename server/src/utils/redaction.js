import { AppError } from './AppError.js';

const SENSITIVE_KEY_PATTERN =
  /password|token|secret|hash|cookie|csrf|cloudinary|privateurl|signedurl|authorization|apikey|salt/i;

export const redactSensitiveData = (value, depth = 0) => {
  if (depth > 6) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => redactSensitiveData(item, depth + 1));
  }
  if (typeof value === 'object') {
    if (typeof value.toHexString === 'function') {
      return String(value);
    }
    const clean = {};
    for (const [key, val] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        clean[key] = '[REDACTED]';
      } else {
        clean[key] = redactSensitiveData(val, depth + 1);
      }
    }
    return clean;
  }
  return value;
};

export const escapeRegex = (input) => String(input || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const parsePagination = (query = {}, { defaultLimit = 20, maxLimit = 50 } = {}) => {
  const rawPage = query.page ?? '1';
  const rawLimit = query.limit ?? String(defaultLimit);

  const page = Number.parseInt(rawPage, 10);
  const limit = Number.parseInt(rawLimit, 10);

  if (!Number.isFinite(page) || page < 1 || String(page) !== String(rawPage).trim()) {
    throw new AppError('page must be a positive integer.', 400, 'VALIDATION_ERROR');
  }
  if (
    !Number.isFinite(limit) ||
    limit < 1 ||
    limit > maxLimit ||
    String(limit) !== String(rawLimit).trim()
  ) {
    throw new AppError(`limit must be an integer between 1 and ${maxLimit}.`, 400, 'VALIDATION_ERROR');
  }

  return { page, limit, offset: (page - 1) * limit };
};

export const parseDateRange = (
  query = {},
  { defaultDays = 30, maxDays = 365 } = {},
) => {
  const now = new Date();
  let toDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999));
  let fromDate;

  if (query.to) {
    const parsedTo = new Date(query.to);
    if (Number.isNaN(parsedTo.getTime())) {
      throw new AppError('Invalid "to" date parameter.', 400, 'VALIDATION_ERROR');
    }
    toDate = new Date(
      Date.UTC(
        parsedTo.getUTCFullYear(),
        parsedTo.getUTCMonth(),
        parsedTo.getUTCDate(),
        23,
        59,
        59,
        999,
      ),
    );
  }

  if (query.from) {
    const parsedFrom = new Date(query.from);
    if (Number.isNaN(parsedFrom.getTime())) {
      throw new AppError('Invalid "from" date parameter.', 400, 'VALIDATION_ERROR');
    }
    fromDate = new Date(
      Date.UTC(
        parsedFrom.getUTCFullYear(),
        parsedFrom.getUTCMonth(),
        parsedFrom.getUTCDate(),
        0,
        0,
        0,
        0,
      ),
    );
  } else {
    const daysRaw = query.days !== undefined ? Number.parseInt(query.days, 10) : defaultDays;
    if (!Number.isFinite(daysRaw) || daysRaw < 1 || daysRaw > maxDays) {
      throw new AppError(`days must be an integer between 1 and ${maxDays}.`, 400, 'VALIDATION_ERROR');
    }
    fromDate = new Date(
      Date.UTC(
        toDate.getUTCFullYear(),
        toDate.getUTCMonth(),
        toDate.getUTCDate() - (daysRaw - 1),
        0,
        0,
        0,
        0,
      ),
    );
  }

  if (fromDate > toDate) {
    throw new AppError('"from" date must be earlier than or equal to "to" date.', 400, 'VALIDATION_ERROR');
  }

  const totalDays = Math.round((toDate.getTime() - fromDate.getTime() + 1) / (24 * 60 * 60 * 1000));
  if (totalDays > maxDays) {
    throw new AppError(`Date range cannot exceed ${maxDays} days.`, 400, 'VALIDATION_ERROR');
  }

  const prevToDate = new Date(fromDate.getTime() - 1);
  const prevFromDate = new Date(prevToDate.getTime() - totalDays * 24 * 60 * 60 * 1000 + 1);

  const dayKeys = [];
  for (let i = 0; i < totalDays; i += 1) {
    const d = new Date(fromDate.getTime() + i * 24 * 60 * 60 * 1000);
    dayKeys.push(d.toISOString().slice(0, 10));
  }

  return {
    fromDate,
    toDate,
    prevFromDate,
    prevToDate,
    totalDays,
    dayKeys,
    fromIso: fromDate.toISOString().slice(0, 10),
    toIso: toDate.toISOString().slice(0, 10),
  };
};
