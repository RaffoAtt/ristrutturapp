// ===== DASHBOARD =====

import { escHtml, fmtEur, fmtData, daysDiff, parseDate } from '../utils/helpers.js';
import { catIcons, catColors, spesaIcons, spesaColors, spesaHex } from '../utils/constants.js';
import { storageService } from '../services/storageService.js';

let chartSpese = null;
let chartAndamento = null;

const $ = id => document.getElementById(id);
const setText = (id, v) => { const el = $(id); if (el) el.textContent = v; };
const cssVar = name => getComputedStyle(document.body).getPropertyValue(name).trim();

// Barra del budget: tacche ogni 10%, giallo cantiere, strisce di pericolo oltre il budget
function renderBudgetBar(budget, speso) {
  const fill = $('dash-bar-fill');
  const wrap = fill?.parentElement;
  const label = $('dash-bar-label');
  if (!fill || !wrap || !label) return;
  const raw = budget > 0 ? (speso / budget) * 100 : 0;
  fill.style.width = Math.min(100, raw).toFixed(1) + '%';
  wrap.classList.toggle('is-warn', raw > 75 && raw <= 100);
  wrap.classList.toggle('is-over', raw > 100);
  wrap.setAttribute('aria-valuenow', Math.round(raw));
  if (budget <= 0) {
    label.innerHTML = 'Budget non impostato — <button type="button" class="inline-link" onclick="showSection(\'impostazioni\')">impostalo</button>';
  } else if (raw > 100) {
    label.textContent = 'Budget superato di ' + fmtEur(speso - budget);
  } else {
    label.textContent = Math.round(raw) + '% del budget speso';
  }
}

function setKpi(i, value, labelText) {
  const ids = ['kpi-tot', 'kpi-corso', 'kpi-ok', 'kpi-spese-n'];
  setText(ids[i], value);
  const lbl = document.querySelector('#' + ids[i] + ' + .kpi-lbl');
  if (lbl && labelText) lbl.textContent = labelText;
}

// ── Dashboard semplificata per il cliente finale ──
function renderClientDashboard(prog, lavori, spese, scadenze) {
  const completati = lavori.filter(l => l.stato === 'completato').length;
  const inCorso = lavori.filter(l => l.stato === 'in_corso').length;
  const daFare = lavori.filter(l => l.stato === 'da_fare').length;
  const attesaAppr = lavori.filter(l => l.stato === 'attesa_approvazione').length;
  const pctAvanz = lavori.length > 0
    ? Math.round(lavori.reduce((s, l) => s + Number(l.avanzamento || 0), 0) / lavori.length)
    : 0;

  setKpi(0, lavori.length, 'Attività');
  setKpi(1, inCorso, 'In corso');
  setKpi(2, completati, 'Completate');
  setKpi(3, attesaAppr > 0 ? attesaAppr : daFare, attesaAppr > 0 ? 'Da approvare' : 'Da iniziare');

  const catProgressEl = $('dash-cat-progress');
  catProgressEl.innerHTML = `
    <div class="client-progress-summary">
      <div class="client-progress-value">${pctAvanz}<span>%</span></div>
      <div class="client-progress-label">dei lavori completato</div>
      <div class="client-progress-track" role="progressbar" aria-label="Avanzamento lavori" aria-valuenow="${pctAvanz}" aria-valuemin="0" aria-valuemax="100">
        <div class="client-progress-fill" style="width:${pctAvanz}%"></div>
      </div>
      <div class="client-progress-meta">${completati} completati, ${inCorso} in corso, ${daFare} da iniziare</div>
      ${attesaAppr > 0 ? `<button type="button" class="client-approval-notice" onclick="showSection('lavori')">${attesaAppr} ${attesaAppr === 1 ? 'lavoro aspetta' : 'lavori aspettano'} la tua approvazione</button>` : ''}
    </div>`;

  renderDashScadenze(scadenze);
  renderDashSpese(spese);
}

function projectMeta(prog) {
  if (!prog) return '';
  const parts = [];
  if (prog.indirizzo) parts.push(prog.indirizzo);
  if (prog.dataInizio && prog.dataFine) parts.push('dal ' + fmtData(prog.dataInizio) + ' al ' + fmtData(prog.dataFine));
  else if (prog.dataFine) parts.push('fine prevista il ' + fmtData(prog.dataFine));
  return parts.join(', ');
}

export function renderDashboard() {
  const prog = storageService.getProgetto();
  const lavori = storageService.getLavori();
  const spese = storageService.getSpese();
  const scadenze = storageService.getScadenze();
  const totSpeso = spese.reduce((s, x) => s + Number(x.importo || 0), 0);
  const budget = prog ? Number(prog.budget || 0) : 0;
  const preventivo = lavori.reduce((s, l) => s + Number(l.preventivo || 0), 0);
  const residuo = budget - totSpeso;
  const isClient = window.roleService?.isClient();

  document.body.classList.toggle('client-mode', Boolean(isClient));
  document.body.classList.toggle('no-project', !prog);

  setText('dashboard-project-title', prog?.nome || 'Nessun progetto');
  const meta = projectMeta(prog);
  setText('dashboard-subtitle', meta || (isClient
    ? 'Stato dei lavori, costi condivisi e decisioni che aspettano te.'
    : 'Budget, lavori e scadenze del cantiere.'));
  setText('dashboard-role-badge', isClient ? 'Area cliente' : 'Area impresa');

  setText('dash-budget-totale', fmtEur(budget));
  setText('dash-speso', fmtEur(totSpeso));
  setText('dash-residuo', fmtEur(residuo));
  $('dash-residuo')?.classList.toggle('is-negative', residuo < 0);
  setText('dash-preventivo', fmtEur(preventivo));
  renderBudgetBar(budget, totSpeso);

  const dashboardProgressTitle = document.querySelector('#dashboard-progress-card .card-title');
  if (dashboardProgressTitle) dashboardProgressTitle.textContent = isClient ? 'Avanzamento lavori' : 'Avanzamento per categoria';

  if (isClient) {
    renderClientDashboard(prog, lavori, spese, scadenze);
    return;
  }

  setKpi(0, lavori.length, 'Lavori');
  setKpi(1, lavori.filter(l => l.stato === 'in_corso').length, 'In corso');
  setKpi(2, lavori.filter(l => l.stato === 'completato').length, 'Completati');
  setKpi(3, spese.length, 'Spese');

  renderCatProgress(lavori);
  renderChartSpese(spese);
  renderChartAndamento(spese);
  renderDashScadenze(scadenze);
  renderDashSpese(spese);
}

export function renderCatProgress(lavori) {
  const el = $('dash-cat-progress');
  const cats = {};
  lavori.forEach(l => {
    const c = l.categoria || 'Altro';
    if (!cats[c]) cats[c] = { tot: 0, done: 0 };
    cats[c].tot++;
    cats[c].done += Number(l.avanzamento || 0);
  });
  const keys = Object.keys(cats);
  if (!keys.length) {
    el.innerHTML = '<div class="empty-inline"><p>Aggiungi i lavori o importa un computo per vedere l\'avanzamento.</p><button type="button" class="btn-secondary btn-sm" onclick="showSection(\'lavori\');openModalLavoro()">Aggiungi lavoro</button></div>';
    return;
  }
  el.innerHTML = keys.map(cat => {
    const avg = Math.round(cats[cat].done / cats[cat].tot);
    const color = catColors[cat] || catColors.Altro;
    return `<div class="cat-progress-item">
      <div class="cat-progress-top">
        <span class="cat-progress-name"><span class="cat-dot" style="background:${color}"></span>${escHtml(cat)} <span class="cat-count">${cats[cat].tot}</span></span>
        <span class="cat-progress-pct">${avg}%</span>
      </div>
      <div class="cat-bar-wrap"><div class="cat-bar-fill" style="width:${avg}%;background:${color}"></div></div>
    </div>`;
  }).join('');
}

function chartEmpty(canvas, show, text) {
  const wrap = canvas.parentElement;
  let msg = wrap.querySelector('.chart-empty');
  if (show) {
    if (!msg) { msg = document.createElement('p'); msg.className = 'chart-empty'; wrap.appendChild(msg); }
    msg.textContent = text;
  } else msg?.remove();
  canvas.style.visibility = show ? 'hidden' : '';
}

export function renderChartSpese(spese) {
  try {
    if (typeof Chart === 'undefined') return;
    const canvas = $('chart-spese-cat');
    if (!canvas) return;
    const period = $('chart-period')?.value || 'all';
    let filtered = spese;
    const now = new Date();
    if (period === 'month') filtered = spese.filter(s => {
      const d = parseDate(s.data); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    });
    if (period === 'week') {
      const weekAgo = new Date(now - 7 * 86400000);
      filtered = spese.filter(s => parseDate(s.data) >= weekAgo);
    }
    const cats = {};
    filtered.forEach(s => { cats[s.categoria] = (cats[s.categoria] || 0) + Number(s.importo || 0); });
    const labels = Object.keys(cats).sort((a, b) => cats[b] - cats[a]);
    const vals = labels.map(k => cats[k]);
    if (chartSpese) { chartSpese.destroy(); chartSpese = null; }
    chartEmpty(canvas, !labels.length, period === 'all' ? 'Nessuna spesa registrata.' : 'Nessuna spesa in questo periodo.');
    if (!labels.length) return;
    chartSpese = new Chart(canvas, {
      type: 'doughnut',
      data: { labels, datasets: [{ data: vals, backgroundColor: labels.map(k => spesaHex[k] || spesaHex.Altro), borderColor: cssVar('--surface'), borderWidth: 2 }] },
      options: {
        responsive: true, maintainAspectRatio: false, cutout: '62%',
        plugins: {
          legend: { position: 'right', labels: { color: cssVar('--ink-2'), font: { family: 'Archivo', size: 12 }, boxWidth: 10, boxHeight: 10, padding: 12 } },
          tooltip: { callbacks: { label: ctx => ' ' + ctx.label + ': ' + fmtEur(ctx.parsed) } }
        }
      }
    });
  } catch (e) {
    console.error('Errore renderChartSpese:', e);
  }
}

export function renderChartAndamento(spese) {
  try {
    if (typeof Chart === 'undefined') return;
    const canvas = $('chart-andamento');
    if (!canvas) return;
    const monthly = {};
    spese.forEach(s => {
      if (!s.data) return;
      const d = parseDate(s.data);
      const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
      monthly[key] = (monthly[key] || 0) + Number(s.importo || 0);
    });
    const labels = Object.keys(monthly).sort();
    const vals = labels.map(k => monthly[k]);
    if (chartAndamento) { chartAndamento.destroy(); chartAndamento = null; }
    chartEmpty(canvas, !labels.length, 'Le spese registrate compariranno qui, mese per mese.');
    if (!labels.length) return;
    const grid = cssVar('--line');
    const ink = cssVar('--ink-3');
    chartAndamento = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: labels.map(l => { const [y, m] = l.split('-'); return new Date(y, m - 1).toLocaleDateString('it-IT', { month: 'short', year: '2-digit' }); }),
        datasets: [{ data: vals, backgroundColor: cssVar('--brand'), borderRadius: 3, maxBarThickness: 36 }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => ' ' + fmtEur(ctx.parsed.y) } } },
        scales: {
          y: { ticks: { color: ink, font: { family: 'Archivo' }, callback: v => '€ ' + Number(v).toLocaleString('it-IT') }, grid: { color: grid }, border: { display: false } },
          x: { ticks: { color: ink, font: { family: 'Archivo' } }, grid: { display: false } }
        }
      }
    });
  } catch (e) {
    console.error('Errore renderChartAndamento:', e);
  }
}

function scadenzaBadge(diff) {
  if (diff < 0) return { cls: 'red', text: diff === -1 ? 'Scaduta ieri' : 'Scaduta da ' + -diff + ' gg' };
  if (diff === 0) return { cls: 'orange', text: 'Oggi' };
  if (diff === 1) return { cls: 'orange', text: 'Domani' };
  if (diff <= 3) return { cls: 'orange', text: 'Tra ' + diff + ' gg' };
  return { cls: 'green', text: 'Tra ' + diff + ' gg' };
}
export { scadenzaBadge };

export function renderDashScadenze(scadenze) {
  const el = $('dash-scadenze');
  const withDiff = scadenze.filter(s => s.data).map(s => ({ s, diff: daysDiff(s.data) }));
  // Prima quelle scadute (le più recenti), poi le prossime in ordine di data
  const scadute = withDiff.filter(x => x.diff < 0).sort((a, b) => b.diff - a.diff);
  const prossime = withDiff.filter(x => x.diff >= 0).sort((a, b) => a.diff - b.diff);
  const list = [...scadute.slice(0, 2), ...prossime].slice(0, 4);
  if (!list.length) {
    el.innerHTML = '<div class="empty-inline"><p>Nessuna scadenza. Segna consegne, pagamenti e collaudi per non perderli di vista.</p><button type="button" class="btn-secondary btn-sm" onclick="showSection(\'scadenze\');openModalScadenza()">Aggiungi scadenza</button></div>';
    return;
  }
  el.innerHTML = list.map(({ s, diff }) => {
    const b = scadenzaBadge(diff);
    return `<div class="scadenza-mini">
      <div class="scad-date-block ${b.cls}"><span>${parseDate(s.data).getDate()}</span>${parseDate(s.data).toLocaleDateString('it-IT', { month: 'short' })}</div>
      <div class="scad-info">
        <div class="scad-title">${escHtml(s.titolo)}</div>
        <div class="scad-date">${fmtData(s.data)}</div>
      </div>
      <span class="scad-badge ${b.cls}">${b.text}</span>
    </div>`;
  }).join('');
}

export function renderDashSpese(spese) {
  const el = $('dash-ultime-spese');
  const last = [...spese].sort((a, b) => parseDate(b.data) - parseDate(a.data)).slice(0, 5);
  if (!last.length) {
    el.innerHTML = '<div class="empty-inline"><p>Registra fatture e acquisti: il budget residuo si aggiorna da solo.</p><button type="button" class="btn-secondary btn-sm page-action" onclick="showSection(\'spese\');openModalSpesa()">Registra spesa</button></div>';
    return;
  }
  el.innerHTML = last.map(s => {
    const bg = spesaColors[s.categoria] || spesaColors.Altro;
    return `<div class="spesa-mini">
      <div class="spesa-cat-dot" style="background:${bg}">${spesaIcons[s.categoria] || '📦'}</div>
      <div class="spesa-info">
        <div class="spesa-desc">${escHtml(s.descrizione)}</div>
        <div class="spesa-meta">${escHtml(s.categoria)} — ${fmtData(s.data)}</div>
      </div>
      <div class="spesa-amount">${fmtEur(s.importo)}</div>
    </div>`;
  }).join('');
}
