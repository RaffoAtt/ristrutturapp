// ===== HELPERS GENERICI =====

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, ch => HTML_ESCAPES[ch]);
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

// Formato italiano con separatore delle migliaia sempre presente (anche "€ 3.200,00")
export function fmtEur(n) {
  const v = Number(n) || 0;
  const [int, dec] = Math.abs(v).toFixed(2).split('.');
  return (v < 0 ? '−' : '') + '€\u00A0' + int.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + dec;
}

export function fmtData(d) {
  if (!d) return '—';
  const dt = parseDate(d);
  if (isNaN(dt)) return '—';
  return dt.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function daysDiff(dateStr) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const d = parseDate(dateStr); d.setHours(0, 0, 0, 0);
  return Math.round((d - today) / 86400000);
}

// "2026-12-04" va interpretata come data locale, non UTC (evita lo slittamento di un giorno)
export function parseDate(d) {
  if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
    const [y, m, day] = d.split('-').map(Number);
    return new Date(y, m - 1, day);
  }
  return new Date(d);
}

// Icona SVG dallo sprite definito in index.html
export function icon(name, cls = 'ic') {
  return `<svg class="${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}
