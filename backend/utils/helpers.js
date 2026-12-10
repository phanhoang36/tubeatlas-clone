/**
 * Pause execution for a given number of milliseconds.
 * @param {number} ms
 * @returns {Promise<void>}
 */
export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Parse a compact localized number string into an integer.
 * Supports:
 * - Plain numbers: 12345, "1,234,567", "1.234.567"
 * - English suffixes: "1.2K", "4.5M", "1.1B"
 * - Vietnamese suffixes: "12,5 N", "1,23 Tr", "1,5 T", "nghìn", "triệu", "tỷ"
 * - Japanese suffixes: "12.5万", "1.2億", "3千"
 *
 * @param {string | number | null | undefined} value
 * @returns {number}
 */
export function parseCompactNumber(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? Math.round(value) : 0;
  }

  if (value === null || value === undefined) {
    return 0;
  }

  const normalized = String(value)
    .replace(/\u00a0/g, ' ')
    .trim();

  if (!normalized) {
    return 0;
  }

  // Japanese / CJK compact units (e.g., "12.5万人", "1.2億回視聴")
  const cjkMatch = normalized.match(/(\d+(?:[.,]\d+)?)\s*(億|万|千)/);
  if (cjkMatch) {
    const rawNum = cjkMatch[1];
    const unit = cjkMatch[2];
    const num = parseLocalizedFloat(rawNum);
    const multipliers = {
      '千': 1_000,
      '万': 10_000,
      '億': 100_000_000,
    };
    return Math.round(num * (multipliers[unit] || 1));
  }

  // English & Vietnamese compact units (e.g., "1.2M subscribers", "45,2 N người đăng ký", "1,23 Tr")
  const unitMatch = normalized.match(
    /(\d+(?:[.,]\d+)?)\s*(triệu|nghìn|ngàn|tỷ|tr|b|m|k|n|t)(?=\s|$|[^a-zA-ZÀ-ỹ])/i
  );
  if (unitMatch) {
    const rawNum = unitMatch[1];
    const unit = unitMatch[2].toLowerCase();
    const num = parseLocalizedFloat(rawNum);
    const multipliers = {
      k: 1_000,
      n: 1_000,
      'nghìn': 1_000,
      'ngàn': 1_000,
      m: 1_000_000,
      tr: 1_000_000,
      'triệu': 1_000_000,
      b: 1_000_000_000,
      t: 1_000_000_000,
      'tỷ': 1_000_000_000,
    };
    return Math.round(num * (multipliers[unit] || 1));
  }

  // Plain numbers with optional thousands separators (e.g., "1,234,567 views" or "1.234.567 lượt xem")
  const plainMatch = normalized.match(/(\d{1,3}(?:[.,\s]\d{3})+|\d+(?:[.,]\d+)?)/);
  if (plainMatch) {
    const token = plainMatch[1];
    if (/^\d{1,3}([.,\s]\d{3})+$/.test(token)) {
      return parseInt(token.replace(/[.,\s]/g, ''), 10) || 0;
    }
    const parsed = parseLocalizedFloat(token);
    return Number.isFinite(parsed) ? Math.round(parsed) : 0;
  }

  return 0;
}

/**
 * Parse a float string that might use comma or dot as decimal separator.
 * @param {string} raw
 * @returns {number}
 */
function parseLocalizedFloat(raw) {
  if (!raw) return 0;
  // If both dot and comma exist, determine which is decimal by last occurrence
  if (raw.includes('.') && raw.includes(',')) {
    if (raw.lastIndexOf(',') > raw.lastIndexOf('.')) {
      return parseFloat(raw.replace(/\./g, '').replace(',', '.')) || 0;
    }
    return parseFloat(raw.replace(/,/g, '')) || 0;
  }
  if (raw.includes(',')) {
    // e.g. "1,234" (3 digits after comma) vs "1,23" (decimal)
    if (/^\d{1,3}(,\d{3})+$/.test(raw)) {
      return parseFloat(raw.replace(/,/g, '')) || 0;
    }
    return parseFloat(raw.replace(',', '.')) || 0;
  }
  return parseFloat(raw) || 0;
}

/**
 * Format duration in seconds to "M:SS" or "H:MM:SS".
 * If an already formatted time string like "12:34" is passed, returns it as-is.
 *
 * @param {number | string | null | undefined} seconds
 * @returns {string}
 */
export function formatDuration(seconds) {
  if (typeof seconds === 'string') {
    const trimmed = seconds.trim();
    if (/^\d+:\d{2}(:\d{2})?$/.test(trimmed)) {
      return trimmed;
    }
    const numeric = Number(trimmed);
    if (!Number.isFinite(numeric)) {
      return '0:00';
    }
    seconds = numeric;
  }

  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) {
    return '0:00';
  }

  const totalSeconds = Math.floor(seconds);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${minutes}:${String(secs).padStart(2, '0')}`;
}

/**
 * Extract an 11-character YouTube video ID from a URL or raw ID string.
 * Supports standard watch URLs, youtu.be short links, shorts, embed, live, and raw IDs.
 *
 * @param {string | null | undefined} input
 * @returns {string | null}
 */
export function extractVideoId(input) {
  if (!input) return null;
  const trimmed = String(input).trim();
  if (!trimmed) return null;

  // Direct 11-character YouTube Video ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  // Try structured URL parsing first
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProtocol);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();

    if (host === 'youtu.be') {
      const seg = parsed.pathname.split('/').filter(Boolean)[0];
      if (seg && /^[a-zA-Z0-9_-]{11}$/.test(seg)) {
        return seg;
      }
    }

    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      const vParam = parsed.searchParams.get('v');
      if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) {
        return vParam;
      }

      const segments = parsed.pathname.split('/').filter(Boolean);
      const prefixIndex = segments.findIndex((s) =>
        ['shorts', 'embed', 'live', 'v'].includes(s.toLowerCase())
      );
      if (prefixIndex !== -1 && segments[prefixIndex + 1]) {
        const candidate = segments[prefixIndex + 1];
        if (/^[a-zA-Z0-9_-]{11}$/.test(candidate)) {
          return candidate;
        }
      }
    }
  } catch {
    // Fall through to regex extraction
  }

  // Fallback regex for messy or pasted strings
  const regexMatch = trimmed.match(
    /(?:[?&]v=|youtu\.be\/|\/(?:shorts|embed|live|v)\/)([a-zA-Z0-9_-]{11})/i
  );
  return regexMatch ? regexMatch[1] : null;
}
