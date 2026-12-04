// ===== LIST COMPONENTS =====
// Rendering di Lavori, Spese, Fornitori, Scadenze

import { storageService } from '../services/storageService.js';
import { escHtml, fmtEur, fmtData, uid, daysDiff, icon, parseDate } from '../utils/helpers.js';
import { scadenzaBadge } from './dashboard.js';
import { catIcons, catColors, spesaIcons, spesaColors, statoLabel } from '../utils/constants.js';
import { showToast, showConfirm, hideModal, showModal } from './ui.js';
import { syncUpsert, syncDelete } from '../services/syncService.js';

// Evidenzia il campo da correggere invece di un messaggio generico
export function invalid(id, msg) {
  const el = document.getElementById(id);
  if (el) {
    el.classList.add('is-invalid');
    el.setAttribute('aria-invalid', 'true');
    el.focus();
    el.addEventListener('input', () => { el.classList.remove('is-invalid'); el.removeAttribute('aria-invalid'); }, { once: true });
  }
  showToast(msg);
}

// ===== LAVORI =====

let lavoriFilter = 'all';

export function setLavoriFilter(val, btn) {
  lavoriFilter = val;
  document.querySelectorAll('#section-lavori .chip').forEach(c => c.classList.remove('active'));
  if (btn) btn.classList.add('active');
  renderLavori();
}

export function renderLavori() {
  const search = (document.getElementById('lavori-search')?.value || '').toLowerCase();
  let lavori = storageService.getLavori();
  if (lavoriFilter !== 'all') lavori = lavori.filter(l => l.stato === lavoriFilter);
  if (search) lavori = lavori.filter(l => l.nome.toLowerCase().includes(search));

  const el = document.getElementById('lavori-list');
  if (!el) return;

  if (!lavori.length) {
    const filtered = lavoriFilter !== 'all' || search;
    el.innerHTML = filtered
      ? '<div class="empty-state"><h3>Nessun lavoro corrisponde</h3><p>Prova a cambiare filtro o testo di ricerca.</p></div>'
      : '<div class="empty-state"><h3>Nessun lavoro in questo progetto</h3><p>Aggiungi le lavorazioni una per una, oppure importa il computo metrico e crea tutto in un passaggio.</p><button type="button" class="btn-primary page-action" onclick="openModalLavoro()">Aggiungi lavoro</button></div>';
    return;
  }

  const renderCard = (l) => {
    const color = catColors[l.categoria] || '#8E8E93';
    const catIcon = catIcons[l.categoria] || '📦';
    const stato = statoLabel[l.stato] || l.stato;
    const avz = Number(l.avanzamento) || 0;
    const quick = [];
    if (l.stato !== 'in_corso' && l.stato !== 'completato') quick.push(`<button type="button" class="quick-btn" onclick="event.stopPropagation();setLavoroStato('${l.id}','in_corso')">${icon('play')}Avvia</button>`);
    if (avz < 100 && l.stato !== 'completato') quick.push(`<button type="button" class="quick-btn" onclick="event.stopPropagation();avanzaLavoro('${l.id}',10)">+10%</button>`);
    if (l.stato !== 'completato') quick.push(`<button type="button" class="quick-btn ok" onclick="event.stopPropagation();setLavoroStato('${l.id}','completato')">${icon('check')}Completa</button>`);
    return `<article class="lavoro-card" tabindex="0" role="button" aria-label="Apri ${escHtml(l.nome)}" onclick="openDettaglioLavoro('${l.id}')" onkeydown="if(event.key==='Enter')openDettaglioLavoro('${l.id}')">
      <div class="lavoro-card-top">
        <div class="lavoro-card-icon" style="--cat:${color}">${catIcon}</div>
        <div class="lavoro-card-info">
          <h3 class="lavoro-card-name">${escHtml(l.nome)}</h3>
          <div class="lavoro-card-cat">${escHtml(l.categoria || 'Altro')}${l.priorita === 'alta' ? ' <span class="prio-alta">Priorità alta</span>' : ''}</div>
        </div>
        <span class="stato-badge ${l.stato}">${stato}</span>
      </div>
      <div class="lavoro-progress-row">
        <div class="lavoro-prog-bar" role="progressbar" aria-label="Avanzamento" aria-valuenow="${avz}" aria-valuemin="0" aria-valuemax="100"><div class="lavoro-prog-fill" style="width:${avz}%;background:${color}"></div></div>
        <div class="lavoro-prog-pct">${avz}%</div>
      </div>
      <div class="lavoro-card-footer">
        <div class="lavoro-preventivo">${fmtEur(l.preventivo)}${l.dataFine ? `<span> — fine ${fmtData(l.dataFine)}</span>` : ''}</div>
        <div class="lavoro-actions" onclick="event.stopPropagation()">
          ${quick.length ? `<div class="lavoro-quick">${quick.join('')}</div>` : ''}
          <button type="button" class="action-btn" aria-label="Modifica" onclick="event.stopPropagation();editLavoro('${l.id}')">${icon('edit')}</button>
          <button type="button" class="action-btn danger" aria-label="Elimina" onclick="event.stopPropagation();deleteLavoroConfirm('${l.id}')">${icon('trash')}</button>
        </div>
      </div>
    </article>`;
  };

  // Raggruppa per computo
  const lavoriManuali = lavori.filter(l => !l.computoId);
  const gruppiComputo = {};
  lavori.filter(l => l.computoId).forEach(l => {
    if (!gruppiComputo[l.computoId]) gruppiComputo[l.computoId] = { nome: l.computoNome || 'Computo', lavori: [] };
    gruppiComputo[l.computoId].lavori.push(l);
  });

  let html = '';

  Object.entries(gruppiComputo).forEach(([computoId, gruppo]) => {
    const totGruppo = gruppo.lavori.reduce((s, l) => s + Number(l.preventivo || 0), 0);
    html += `<section class="computo-group">
      <header class="computo-group-head">
        <div>
          <h2 class="group-title">${escHtml(gruppo.nome)}</h2>
          <div class="group-meta">Da computo — ${gruppo.lavori.length} voci, ${fmtEur(totGruppo)}</div>
        </div>
        <button type="button" class="btn-ghost btn-sm danger page-action" onclick="deleteComputoGroupConfirm('${computoId}')">${icon('trash')}<span>Elimina gruppo</span></button>
      </header>
      <div class="card-list grid-2">${gruppo.lavori.map(renderCard).join('')}</div>
    </section>`;
  });

  if (lavoriManuali.length) {
    if (Object.keys(gruppiComputo).length) {
      html += `<h2 class="group-title list-subhead">Altri lavori</h2>`;
    }
    html += `<div class="card-list grid-2">${lavoriManuali.map(renderCard).join('')}</div>`;
  }

  el.innerHTML = html;
}

export function deleteComputoGroupConfirm(computoId) {
  const nomeComputo = storageService.state.lavori.find(l => l.computoId === computoId)?.computoNome || 'computo';
  showConfirm(
    'Eliminare il gruppo?',
    'Tutti i lavori importati da "' + nomeComputo + '" verranno rimossi dal progetto.',
    '📄',
    () => {
      storageService.state.lavori.filter(l => l.computoId === computoId).forEach(l => syncDelete('lavori', l.id));
      storageService.state.lavori = storageService.state.lavori.filter(l => l.computoId !== computoId);
      storageService.saveData();
      renderLavori();
      window.renderDashboard?.();
      showToast('🗑️ Gruppo lavori eliminato');
    }
  );
}

export function openModalLavoro(id) {
  const l = id ? storageService.state.lavori.find(x => x.id === id) : null;
  document.getElementById('modal-lavoro-title').textContent = l ? 'Modifica lavoro' : 'Nuovo lavoro';
  document.getElementById('lav-nome').value = l?.nome || '';
  document.getElementById('lav-categoria').value = l?.categoria || 'Muratura';
  document.getElementById('lav-stato').value = l?.stato || 'da_fare';
  document.getElementById('lav-preventivo').value = l?.preventivo || '';
  document.getElementById('lav-avanzamento').value = l?.avanzamento || '0';
  document.getElementById('lav-data-inizio').value = l?.dataInizio || '';
  document.getElementById('lav-data-fine').value = l?.dataFine || '';
  document.getElementById('lav-priorita').value = l?.priorita || 'normale';
  document.getElementById('lav-note').value = l?.note || '';
  document.getElementById('lav-id').value = l?.id || '';
  const sel = document.getElementById('lav-fornitore');
  if (sel) {
    const forn = storageService.getFornitori();
    sel.innerHTML = '<option value="">Nessuno</option>' + forn.map(f =>
      `<option value="${f.id}" ${l?.fornitoreId === f.id ? 'selected' : ''}>${escHtml(f.nome)}</option>`
    ).join('');
  }
  showModal('modal-lavoro');
}

export function salvaLavoro() {
  const prog = storageService.getProgetto();
  if (!prog) { showToast('⚠️ Nessun progetto attivo'); return; }
  const id = document.getElementById('lav-id').value;
  const nome = document.getElementById('lav-nome').value.trim();
  if (!nome) return invalid('lav-nome', 'Inserisci il nome del lavoro');
  const obj = {
    id: id || uid(), progettoId: prog.id, nome,
    categoria: document.getElementById('lav-categoria').value,
    stato: document.getElementById('lav-stato').value,
    preventivo: parseFloat(document.getElementById('lav-preventivo').value) || 0,
    avanzamento: Math.max(0, Math.min(100, parseInt(document.getElementById('lav-avanzamento').value) || 0)),
    dataInizio: document.getElementById('lav-data-inizio').value,
    dataFine: document.getElementById('lav-data-fine').value,
    fornitoreId: document.getElementById('lav-fornitore').value,
    priorita: document.getElementById('lav-priorita').value,
    note: document.getElementById('lav-note').value.trim()
  };
  if (id) {
    const idx = storageService.state.lavori.findIndex(l => l.id === id);
    if (idx >= 0) storageService.state.lavori[idx] = obj;
  } else {
    storageService.state.lavori.push(obj);
  }
  storageService.saveData();
  syncUpsert('lavori', obj.id);
  hideModal('modal-lavoro');
  renderLavori();
  window.renderDashboard?.();
  showToast(id ? '✅ Lavoro aggiornato' : '✅ Lavoro aggiunto');
}

export function setLavoroStato(id, stato) {
  const idx = storageService.state.lavori.findIndex(l => l.id === id);
  if (idx < 0) return;
  storageService.state.lavori[idx].stato = stato;
  if (stato === 'completato') storageService.state.lavori[idx].avanzamento = 100;
  if (stato === 'in_corso' && !Number(storageService.state.lavori[idx].avanzamento)) {
    storageService.state.lavori[idx].avanzamento = 10;
  }
  storageService.saveData();
  syncUpsert('lavori', id);
  renderLavori();
  window.renderDashboard?.();
  const msg = { in_corso: '🔄 Lavoro avviato', completato: '✅ Lavoro completato', sospeso: '⏸️ Lavoro sospeso' };
  showToast(msg[stato] || '✅ Stato aggiornato');
}

export function avanzaLavoro(id, step) {
  const idx = storageService.state.lavori.findIndex(l => l.id === id);
  if (idx < 0) return;
  const nuovoAvz = Math.min(100, (Number(storageService.state.lavori[idx].avanzamento) || 0) + step);
  storageService.state.lavori[idx].avanzamento = nuovoAvz;
  if (nuovoAvz >= 100) {
    storageService.state.lavori[idx].stato = 'completato';
    showToast('✅ Lavoro completato al 100%!');
  } else {
    if (storageService.state.lavori[idx].stato === 'da_fare') storageService.state.lavori[idx].stato = 'in_corso';
    showToast('Avanzamento: ' + nuovoAvz + '%');
  }
  storageService.saveData();
  syncUpsert('lavori', id);
  renderLavori();
  window.renderDashboard?.();
}

export function editLavoro(id) { openModalLavoro(id); }

export function deleteLavoroConfirm(id) {
  const nomeLav = storageService.state.lavori.find(l => l.id === id)?.nome || 'Questo lavoro';
  showConfirm('Eliminare il lavoro?', '"' + nomeLav + '" verrà rimosso dal progetto. Le spese collegate restano.', '🗑️', () => {
    storageService.state.lavori = storageService.state.lavori.filter(l => l.id !== id);
    syncDelete('lavori', id);
    storageService.saveData();
    renderLavori();
    window.renderDashboard?.();
    showToast('🗑️ Lavoro eliminato');
  });
}

export function openDettaglioLavoro(id) {
  const l = storageService.state.lavori.find(x => x.id === id);
  if (!l) return;
  document.getElementById('det-lav-title').textContent = 'Dettaglio lavoro';

  // Inietta il contenuto principale nel body (NON sovrascrivere il body intero
  // perché client-features-container è un child che viene gestito da app.js)
  const body = document.getElementById('det-lav-body');
  // Aggiorna solo il contenuto principale lasciando il container delle feature client
  const existingContainer = body.querySelector('#client-features-container');
  const mainContent = `
    <div class="det-lav-header">
      <div class="det-lav-ico" style="--cat:${catColors[l.categoria] || '#7D8783'}">${catIcons[l.categoria] || '📦'}</div>
      <div><div class="det-lav-name">${escHtml(l.nome)}</div><div class="det-lav-cat">${escHtml(l.categoria || '')}</div></div>
    </div>
    <div class="det-info-grid">
      <div class="det-info-item"><div class="det-info-label">Stato</div><div class="det-info-val"><span class="stato-badge ${l.stato}">${statoLabel[l.stato] || l.stato}</span></div></div>
      <div class="det-info-item"><div class="det-info-label">Avanzamento</div><div class="det-info-val">${l.avanzamento || 0}%</div></div>
      <div class="det-info-item"><div class="det-info-label">Preventivo</div><div class="det-info-val">${fmtEur(l.preventivo)}</div></div>
      <div class="det-info-item"><div class="det-info-label">Priorità</div><div class="det-info-val">${({ alta: 'Alta', normale: 'Normale', bassa: 'Bassa' })[l.priorita] || 'Normale'}</div></div>
      ${l.fornitoreId ? `<div class="det-info-item"><div class="det-info-label">Fornitore</div><div class="det-info-val">${escHtml(storageService.state.fornitori.find(f => f.id === l.fornitoreId)?.nome || '—')}</div></div>` : ''}
      ${l.dataInizio ? `<div class="det-info-item"><div class="det-info-label">Inizio</div><div class="det-info-val">${fmtData(l.dataInizio)}</div></div>` : ''}
      ${l.dataFine ? `<div class="det-info-item"><div class="det-info-label">Fine prevista</div><div class="det-info-val">${fmtData(l.dataFine)}</div></div>` : ''}
    </div>
    ${l.note ? `<div class="det-section-title">Note</div><div class="det-note">${escHtml(l.note)}</div>` : ''}
    <div id="client-features-container"></div>`;

  body.innerHTML = mainContent;

  document.getElementById('det-lav-edit-btn').onclick = () => {
    hideModal('modal-dettaglio-lavoro');
    openModalLavoro(id);
  };
  showModal('modal-dettaglio-lavoro');

  // Carica note e pulsanti approvazione (async, non blocca l'apertura del modal)
  setTimeout(() => {
    window.loadClientFeatures?.(id, l.stato);
  }, 50);
}

// ===== SPESE =====

let speseFilter = 'all';

export function setSpeseFilter(val, btn) {
  speseFilter = val;
  document.querySelectorAll('#section-spese .chip').forEach(c => c.classList.remove('active'));
  if (btn) btn.classList.add('active');
  renderSpese();
}

export function renderSpese() {
  const search = (document.getElementById('spese-search')?.value || '').toLowerCase();
  let spese = storageService.getSpese();
  if (speseFilter !== 'all') spese = spese.filter(s => s.categoria === speseFilter);
  if (search) spese = spese.filter(s => s.descrizione.toLowerCase().includes(search));
  spese = [...spese].sort((a, b) => (parseDate(b.data) || 0) - (parseDate(a.data) || 0));

  const el = document.getElementById('spese-summary');
  if (el) {
    const tot = spese.reduce((s, x) => s + Number(x.importo || 0), 0);
    const senzaRicevuta = spese.filter(x => !x.ricevuta).length;
    el.innerHTML = `
      <div class="spese-sum-item"><div class="spese-sum-label">${speseFilter === 'all' ? 'Totale speso' : 'Totale ' + escHtml(speseFilter)}</div><div class="spese-sum-val">${fmtEur(tot)}</div></div>
      <div class="spese-sum-item"><div class="spese-sum-label">Registrazioni</div><div class="spese-sum-val">${spese.length}</div></div>
      <div class="spese-sum-item"><div class="spese-sum-label">Senza ricevuta</div><div class="spese-sum-val ${senzaRicevuta ? 'warn' : ''}">${senzaRicevuta}</div></div>
    `;
  }

  const list = document.getElementById('spese-list');
  if (!list) return;

  if (!spese.length) {
    list.innerHTML = (speseFilter !== 'all' || search)
      ? '<div class="empty-state"><h3>Nessuna spesa corrisponde</h3><p>Prova a cambiare categoria o testo di ricerca.</p></div>'
      : '<div class="empty-state"><h3>Nessuna spesa registrata</h3><p>Registra fatture, acconti e acquisti: il residuo del budget si aggiorna da solo.</p><button type="button" class="btn-primary page-action" onclick="openModalSpesa()">Registra spesa</button></div>';
    return;
  }

  list.innerHTML = '<div class="card-list">' + spese.map(s => {
    const bg = spesaColors[s.categoria] || 'rgba(142,142,147,.15)';
    return `<div class="spesa-card">
      <div class="spesa-card-top">
        <div class="spesa-card-icon" style="background:${bg}">${spesaIcons[s.categoria] || '📦'}</div>
        <div class="spesa-card-info">
          <div class="spesa-card-desc">${escHtml(s.descrizione)}</div>
          <div class="spesa-card-meta">${escHtml(s.categoria)} — ${fmtData(s.data)}</div>
        </div>
        <div class="spesa-card-amount">${fmtEur(s.importo)}</div>
      </div>
      <div class="spesa-card-footer">
        <div class="spesa-card-tags">
          ${s.pagamento ? `<span class="tag">${escHtml(s.pagamento)}</span>` : ''}
          ${s.ricevuta ? '<span class="tag ricevuta">Ricevuta presente</span>' : '<span class="tag manca">Manca ricevuta</span>'}
        </div>
        <div class="spesa-card-actions">
          <button type="button" class="action-btn" aria-label="Modifica spesa" onclick="editSpesa('${s.id}')">${icon('edit')}</button>
          <button type="button" class="action-btn danger" aria-label="Elimina spesa" onclick="deleteSpesaConfirm('${s.id}')">${icon('trash')}</button>
        </div>
      </div>
    </div>`;
  }).join('') + '</div>';
}

export function openModalSpesa(id) {
  const s = id ? storageService.state.spese.find(x => x.id === id) : null;
  document.getElementById('modal-spesa-title').textContent = s ? 'Modifica spesa' : 'Nuova spesa';
  document.getElementById('sp-desc').value = s?.descrizione || '';
  document.getElementById('sp-importo').value = s?.importo || '';
  document.getElementById('sp-categoria').value = s?.categoria || 'Materiali';
  document.getElementById('sp-data').value = s?.data || new Date().toISOString().split('T')[0];
  document.getElementById('sp-pagamento').value = s?.pagamento || 'Bonifico';
  document.getElementById('sp-ricevuta').checked = s?.ricevuta || false;
  document.getElementById('sp-note').value = s?.note || '';
  document.getElementById('sp-id').value = s?.id || '';
  const lavori = storageService.getLavori();
  const lavSel = document.getElementById('sp-lavoro');
  if (lavSel) lavSel.innerHTML = '<option value="">Nessuno</option>' + lavori.map(l =>
    `<option value="${l.id}" ${s?.lavoroId === l.id ? 'selected' : ''}>${escHtml(l.nome)}</option>`
  ).join('');
  const forn = storageService.getFornitori();
  const fornSel = document.getElementById('sp-fornitore');
  if (fornSel) fornSel.innerHTML = '<option value="">Nessuno</option>' + forn.map(f =>
    `<option value="${f.id}" ${s?.fornitoreId === f.id ? 'selected' : ''}>${escHtml(f.nome)}</option>`
  ).join('');
  showModal('modal-spesa');
}

export function salvaSpesa() {
  const prog = storageService.getProgetto();
  if (!prog) { showToast('⚠️ Nessun progetto attivo'); return; }
  const id = document.getElementById('sp-id').value;
  const descrizione = document.getElementById('sp-desc').value.trim();
  const importo = parseFloat(document.getElementById('sp-importo').value);
  if (!descrizione) return invalid('sp-desc', 'Scrivi cosa hai pagato');
  if (!(importo > 0)) return invalid('sp-importo', 'Inserisci un importo maggiore di zero');
  const obj = {
    id: id || uid(), progettoId: prog.id, descrizione, importo,
    categoria: document.getElementById('sp-categoria').value,
    data: document.getElementById('sp-data').value,
    lavoroId: document.getElementById('sp-lavoro').value,
    fornitoreId: document.getElementById('sp-fornitore').value,
    pagamento: document.getElementById('sp-pagamento').value,
    ricevuta: document.getElementById('sp-ricevuta').checked,
    note: document.getElementById('sp-note').value.trim()
  };
  if (id) {
    const idx = storageService.state.spese.findIndex(s => s.id === id);
    if (idx >= 0) storageService.state.spese[idx] = obj;
  } else {
    storageService.state.spese.push(obj);
  }
  storageService.saveData();
  syncUpsert('spese', obj.id);
  hideModal('modal-spesa');
  renderSpese();
  window.renderDashboard?.();
  showToast(id ? '✅ Spesa aggiornata' : '✅ Spesa aggiunta');
}

export function editSpesa(id) { openModalSpesa(id); }

export function deleteSpesaConfirm(id) {
  const sp = storageService.state.spese.find(x => x.id === id);
  showConfirm('Eliminare la spesa?', sp ? '"' + sp.descrizione + '" (' + fmtEur(sp.importo) + ') non verrà più conteggiata nel budget.' : 'La spesa non verrà più conteggiata nel budget.', '🗑️', () => {
    storageService.state.spese = storageService.state.spese.filter(s => s.id !== id);
    syncDelete('spese', id);
    storageService.saveData();
    renderSpese();
    window.renderDashboard?.();
    showToast('🗑️ Spesa eliminata');
  });
}

// ===== FORNITORI =====

let fornitoriFilter = 'all';

export function setFornitoriFilter(val, btn) {
  fornitoriFilter = val;
  document.querySelectorAll('#section-fornitori .chip').forEach(c => c.classList.remove('active'));
  if (btn) btn.classList.add('active');
  renderFornitori();
}

export function renderFornitori() {
  const search = (document.getElementById('fornitori-search')?.value || '').toLowerCase();
  let forn = storageService.getFornitori();
  if (fornitoriFilter !== 'all') forn = forn.filter(f => f.tipo === fornitoriFilter);
  if (search) forn = forn.filter(f => f.nome.toLowerCase().includes(search));
  const el = document.getElementById('fornitori-list');
  if (!el) return;
  if (!forn.length) {
    el.innerHTML = (fornitoriFilter !== 'all' || search)
      ? '<div class="empty-state"><h3>Nessun fornitore corrisponde</h3><p>Prova a cambiare filtro o testo di ricerca.</p></div>'
      : '<div class="empty-state"><h3>Nessun fornitore in rubrica</h3><p>Salva artigiani e imprese con cui lavori: li potrai collegare a lavori e spese.</p><button type="button" class="btn-primary page-action" onclick="openModalFornitore()">Aggiungi fornitore</button></div>';
    return;
  }
  el.innerHTML = '<div class="card-list grid-2">' + forn.map(f => {
    const initials = f.nome.split(/\s+/).slice(0, 2).map(w => w.charAt(0)).join('').toUpperCase();
    const tel = (f.tel || '').replace(/[^\d+]/g, '');
    return `<div class="fornitore-card">
      <div class="forn-top">
        <div class="forn-avatar" aria-hidden="true">${escHtml(initials)}</div>
        <div class="forn-info">
          <h3 class="forn-nome">${escHtml(f.nome)}</h3>
          <div class="forn-tipo">${escHtml(f.tipo || '')}${f.rating ? ` <span class="forn-rating" aria-label="Valutazione ${f.rating} su 5">${'★'.repeat(f.rating)}<span class="off">${'★'.repeat(5 - f.rating)}</span></span>` : ''}</div>
        </div>
        <div class="forn-actions">
          <button type="button" class="action-btn" aria-label="Modifica fornitore" onclick="editFornitore('${f.id}')">${icon('edit')}</button>
          <button type="button" class="action-btn danger" aria-label="Elimina fornitore" onclick="deleteFornitoreConfirm('${f.id}')">${icon('trash')}</button>
        </div>
      </div>
      ${(f.tel || f.email) ? `<div class="forn-footer">
        ${f.tel ? `<a class="contact-chip" href="tel:${escHtml(tel)}">${icon('phone')}${escHtml(f.tel)}</a>` : ''}
        ${f.email ? `<a class="contact-chip" href="mailto:${escHtml(f.email)}">${icon('mail')}${escHtml(f.email)}</a>` : ''}
      </div>` : ''}
    </div>`;
  }).join('') + '</div>';
}

export function openModalFornitore(id) {
  const f = id ? storageService.state.fornitori.find(x => x.id === id) : null;
  document.getElementById('modal-fornitore-title').textContent = f ? 'Modifica fornitore' : 'Nuovo fornitore';
  document.getElementById('forn-nome').value = f?.nome || '';
  document.getElementById('forn-tipo').value = f?.tipo || 'Muratore';
  document.getElementById('forn-tel').value = f?.tel || '';
  document.getElementById('forn-email').value = f?.email || '';
  document.getElementById('forn-piva').value = f?.piva || '';
  document.getElementById('forn-note').value = f?.note || '';
  document.getElementById('forn-rating').value = f?.rating || '0';
  document.getElementById('forn-id').value = f?.id || '';
  setRating(f?.rating || 0);
  showModal('modal-fornitore');
}

export function setRating(val) {
  document.getElementById('forn-rating').value = val;
  document.querySelectorAll('#forn-rating-wrap .star').forEach((s, i) => {
    s.classList.toggle('on', i < val);
  });
}

export function salvaFornitore() {
  const id = document.getElementById('forn-id').value;
  const nome = document.getElementById('forn-nome').value.trim();
  if (!nome) return invalid('forn-nome', 'Inserisci il nome del fornitore');
  const obj = {
    id: id || uid(), nome,
    tipo: document.getElementById('forn-tipo').value,
    tel: document.getElementById('forn-tel').value.trim(),
    email: document.getElementById('forn-email').value.trim(),
    piva: document.getElementById('forn-piva').value.trim(),
    rating: parseInt(document.getElementById('forn-rating').value) || 0,
    note: document.getElementById('forn-note').value.trim()
  };
  if (id) {
    const idx = storageService.state.fornitori.findIndex(f => f.id === id);
    if (idx >= 0) storageService.state.fornitori[idx] = obj;
  } else {
    storageService.state.fornitori.push(obj);
  }
  storageService.saveData();
  syncUpsert('fornitori', obj.id);
  hideModal('modal-fornitore');
  renderFornitori();
  showToast(id ? '✅ Fornitore aggiornato' : '✅ Fornitore aggiunto');
}

export function editFornitore(id) { openModalFornitore(id); }

export function deleteFornitoreConfirm(id) {
  const fo = storageService.state.fornitori.find(x => x.id === id);
  showConfirm('Eliminare il fornitore?', (fo ? '"' + fo.nome + '"' : 'Il fornitore') + ' verrà tolto dalla rubrica. Lavori e spese collegati restano.', '🗑️', () => {
    storageService.state.fornitori = storageService.state.fornitori.filter(f => f.id !== id);
    syncDelete('fornitori', id);
    storageService.saveData();
    renderFornitori();
    showToast('🗑️ Fornitore eliminato');
  });
}

// ===== SCADENZE =====

let scadenzeFilter = 'all';

export function setScadenzeFilter(val, btn) {
  scadenzeFilter = val;
  document.querySelectorAll('#section-scadenze .chip').forEach(c => c.classList.remove('active'));
  if (btn) btn.classList.add('active');
  renderScadenze();
}

export function renderScadenze() {
  let scadenze = storageService.getScadenze();
  if (scadenzeFilter === 'upcoming') scadenze = scadenze.filter(s => { const d = daysDiff(s.data); return d >= 0 && d <= 7; });
  else if (scadenzeFilter === 'scaduta') scadenze = scadenze.filter(s => daysDiff(s.data) < 0);
  scadenze.sort((a, b) => new Date(a.data) - new Date(b.data));
  const el = document.getElementById('scadenze-list');
  if (!el) return;
  if (!scadenze.length) {
    el.innerHTML = scadenzeFilter !== 'all'
      ? '<div class="empty-state"><h3>Niente in questo elenco</h3><p>' + (scadenzeFilter === 'scaduta' ? 'Nessuna scadenza passata.' : 'Nessuna scadenza nei prossimi 7 giorni.') + '</p></div>'
      : '<div class="empty-state"><h3>Nessuna scadenza</h3><p>Segna consegne di materiali, pagamenti, collaudi e pratiche: le vedrai anche in panoramica.</p><button type="button" class="btn-primary page-action" onclick="openModalScadenza()">Aggiungi scadenza</button></div>';
    return;
  }
  const tipoLabel = { lavoro: 'Lavoro', pagamento: 'Pagamento', consegna: 'Consegna materiali', collaudo: 'Collaudo', pratica: 'Pratica', altro: 'Altro' };
  el.innerHTML = '<div class="card-list">' + scadenze.map(s => {
    const diff = daysDiff(s.data);
    const b = scadenzaBadge(diff);
    const d = parseDate(s.data);
    return `<div class="scadenza-card ${diff < 0 ? 'scaduta' : diff === 0 ? 'oggi' : ''}">
      <div class="scad-date-block ${b.cls}"><span>${d.getDate()}</span>${d.toLocaleDateString('it-IT', { month: 'short' })}</div>
      <div class="scad-card-info">
        <h3 class="scad-card-title">${escHtml(s.titolo)}</h3>
        <div class="scad-card-sub">${escHtml(tipoLabel[s.tipo] || s.tipo || '')}${s.note ? ' — ' + escHtml(s.note) : ''}</div>
      </div>
      <span class="scad-badge ${b.cls}">${b.text}</span>
      <div class="scad-actions">
        <button type="button" class="action-btn" aria-label="Modifica scadenza" onclick="editScadenza('${s.id}')">${icon('edit')}</button>
        <button type="button" class="action-btn danger" aria-label="Elimina scadenza" onclick="deleteScadenzaConfirm('${s.id}')">${icon('trash')}</button>
      </div>
    </div>`;
  }).join('') + '</div>';
}

export function openModalScadenza(id) {
  const s = id ? storageService.state.scadenze.find(x => x.id === id) : null;
  document.getElementById('modal-scadenza-title').textContent = s ? 'Modifica scadenza' : 'Nuova scadenza';
  document.getElementById('sc-titolo').value = s?.titolo || '';
  document.getElementById('sc-data').value = s?.data || '';
  document.getElementById('sc-tipo').value = s?.tipo || 'lavoro';
  document.getElementById('sc-note').value = s?.note || '';
  document.getElementById('sc-id').value = s?.id || '';
  const lavori = storageService.getLavori();
  const sel = document.getElementById('sc-lavoro');
  if (sel) sel.innerHTML = '<option value="">Nessuno</option>' + lavori.map(l =>
    `<option value="${l.id}" ${s?.lavoroId === l.id ? 'selected' : ''}>${escHtml(l.nome)}</option>`
  ).join('');
  showModal('modal-scadenza');
}

export function salvaScadenza() {
  const prog = storageService.getProgetto();
  if (!prog) { showToast('⚠️ Nessun progetto attivo'); return; }
  const id = document.getElementById('sc-id').value;
  const titolo = document.getElementById('sc-titolo').value.trim();
  const data = document.getElementById('sc-data').value;
  if (!titolo) return invalid('sc-titolo', 'Inserisci un titolo');
  if (!data) return invalid('sc-data', 'Scegli la data della scadenza');
  const obj = {
    id: id || uid(), progettoId: prog.id, titolo, data,
    tipo: document.getElementById('sc-tipo').value,
    lavoroId: document.getElementById('sc-lavoro').value,
    note: document.getElementById('sc-note').value.trim()
  };
  if (id) {
    const idx = storageService.state.scadenze.findIndex(s => s.id === id);
    if (idx >= 0) storageService.state.scadenze[idx] = obj;
  } else {
    storageService.state.scadenze.push(obj);
  }
  storageService.saveData();
  syncUpsert('scadenze', obj.id);
  hideModal('modal-scadenza');
  renderScadenze();
  window.renderDashboard?.();
  showToast(id ? '✅ Scadenza aggiornata' : '✅ Scadenza aggiunta');
}

export function editScadenza(id) { openModalScadenza(id); }

export function deleteScadenzaConfirm(id) {
  const sc = storageService.state.scadenze.find(x => x.id === id);
  showConfirm('Eliminare la scadenza?', (sc ? '"' + sc.titolo + '"' : 'La scadenza') + ' non comparirà più in panoramica.', '🗑️', () => {
    storageService.state.scadenze = storageService.state.scadenze.filter(s => s.id !== id);
    syncDelete('scadenze', id);
    storageService.saveData();
    renderScadenze();
    window.renderDashboard?.();
    showToast('🗑️ Scadenza eliminata');
  });
}
