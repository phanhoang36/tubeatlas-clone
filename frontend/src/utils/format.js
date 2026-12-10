export function formatNumber(num) {
  if (num === null || num === undefined || Number.isNaN(Number(num))) return '0';
  return new Intl.NumberFormat('en-US').format(Math.round(Number(num)));
}

export function formatCompact(num) {
  if (num === null || num === undefined || Number.isNaN(Number(num))) return '0';
  return new Intl.NumberFormat('en-US', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(Number(num));
}

export function formatCurrency(amount) {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) return '$0.00';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(amount));
}

export function slugifyFilename(text) {
  return String(text || 'export')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u00C0-\u024F\u1E00-\u1EFF\u3040-\u30FF\u4E00-\u9FFF]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'export';
}
