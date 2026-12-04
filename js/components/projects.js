// ===== GESTIONE PROGETTI =====

import { uid, escHtml, fmtEur, fmtData } from '../utils/helpers.js';
import { storageService } from '../services/storageService.js';
import { showModal, hideModal, showToast, showConfirm, closeSidebar } from './ui.js';
import { invalid } from './list.js';
import { deleteProgettoFromSupabase, syncUpsert } from '../services/syncService.js';

export function renderSidebar() {
  const list = document.getElementById('progetti-list');
  const prog = storageService.getProgetto();
  list.innerHTML = storageService.state.progetti.map(p => {
    const active = p.id === storageService.state.progettoAttivoId;
    return `<li data-id="${escHtml(p.id)}"><button type="button" class="project-item ${active ? 'active' : ''}" ${active ? 'aria-current="true"' : ''} onclick="selectProgetto('${escHtml(p.id)}')">
      <span class="project-item-name">${escHtml(p.nome)}</span>
      ${p.indirizzo ? `<span class="project-item-meta">${escHtml(p.indirizzo)}</span>` : ''}
    </button></li>`;
  }).join('') || '<li class="project-empty">Ancora nessun progetto</li>';
  const pill = document.getElementById('topbar-project');
  if (pill) pill.textContent = prog ? prog.nome : 'Nessun progetto';
  document.getElementById('progetto-attivo-name').textContent = prog ? prog.nome : 'Nessun progetto';
}

export function selectProgetto(id) {
  storageService.state.progettoAttivoId = id;
  storageService.saveData();
  closeSidebar();
  window.closeMoreSheet?.();
  window.renderAll();
}

export function salvaProgetto() {
  const nome = document.getElementById('prog-nome').value.trim();
  if (!nome) return invalid('prog-nome', 'Dai un nome al progetto');
  const obj = {
    id: uid(), nome,
    indirizzo: document.getElementById('prog-indirizzo').value.trim(),
    budget: parseFloat(document.getElementById('prog-budget').value) || 0,
    dataInizio: document.getElementById('prog-data-inizio').value,
    dataFine: document.getElementById('prog-data-fine').value,
    note: document.getElementById('prog-note').value.trim(),
    createdAt: Date.now()
  };
  storageService.state.progetti.push(obj);
  storageService.state.progettoAttivoId = obj.id;
  storageService.saveData();
  hideModal('modal-progetto');
  ['prog-nome', 'prog-indirizzo', 'prog-budget', 'prog-data-inizio', 'prog-data-fine', 'prog-note'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  window.renderAll();
  window.showSection?.('dashboard');
  showToast('✅ Progetto creato: ' + nome);

  // Salva su Supabase: l'ID locale viene sostituito con l'UUID remoto
  syncUpsert('progetti', obj.id);
}

export function loadImpostazioni() {
  const p = storageService.getProgetto();
  if (!p) return;
  document.getElementById('imp-nome').value = p.nome || '';
  document.getElementById('imp-indirizzo').value = p.indirizzo || '';
  document.getElementById('imp-budget').value = p.budget || '';
  document.getElementById('imp-data-inizio').value = p.dataInizio || '';
  document.getElementById('imp-data-fine').value = p.dataFine || '';
  document.getElementById('imp-note').value = p.note || '';
}

export function salvaImpostazioni() {
  const p = storageService.getProgetto();
  if (!p) { showToast('Crea prima un progetto'); showModal('modal-progetto'); return; }
  p.nome = document.getElementById('imp-nome').value.trim() || p.nome;
  p.indirizzo = document.getElementById('imp-indirizzo').value.trim();
  p.budget = parseFloat(document.getElementById('imp-budget').value) || 0;
  p.dataInizio = document.getElementById('imp-data-inizio').value;
  p.dataFine = document.getElementById('imp-data-fine').value;
  p.note = document.getElementById('imp-note').value.trim();
  storageService.saveData();
  syncUpsert('progetti', p.id);
  window.renderAll();
  showToast('✅ Impostazioni salvate');
}

export function eliminaProgettoCorrente() {
  const p = storageService.getProgetto();
  if (!p) return;
  showConfirm('Eliminare il progetto?', `"${p.nome}" verrà cancellato con tutti i suoi lavori, spese e scadenze. Non si può annullare.`, '🗑️', () => {
    const progettoId = p.id;

    // Rimuovi da localStorage
    storageService.state.progetti = storageService.state.progetti.filter(x => x.id !== progettoId);
    storageService.state.lavori = storageService.state.lavori.filter(l => l.progettoId !== progettoId);
    storageService.state.spese = storageService.state.spese.filter(s => s.progettoId !== progettoId);
    storageService.state.scadenze = storageService.state.scadenze.filter(s => s.progettoId !== progettoId);
    storageService.state.progettoAttivoId = storageService.state.progetti[0]?.id || null;
    storageService.saveData();

    window.renderAll();
    window.showSection('dashboard');
    showToast('🗑️ Eliminazione in corso...');

    // Elimina da Supabase (prima figli poi progetto, per RLS)
    console.log('[DELETE] ID progetto da eliminare:', progettoId);
    deleteProgettoFromSupabase(progettoId)
      .then(success => {
        if (success) {
          showToast('✅ Progetto eliminato da Supabase');
        } else {
          showToast('⚠️ Eliminato localmente ma errore Supabase (vedi console F12)');
          console.warn('[DELETE] Delete Supabase fallito. Potrebbe riapparire al prossimo reload.');
        }
      })
      .catch(e => {
        console.error('[DELETE] Eccezione:', e);
        showToast('⚠️ Errore eliminazione Supabase: ' + e.message);
      });
  });
}

export function resetApp() {
  showConfirm('Cancellare tutti i dati?', 'Tutti i progetti salvati su questo dispositivo verranno rimossi. I dati già salvati online restano sul tuo account.', '⚠️', () => {
    localStorage.removeItem('ristrutturaApp_v2');
    location.reload();
  });
}
