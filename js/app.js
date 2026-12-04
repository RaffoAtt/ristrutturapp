// ===== MAIN APP ENTRY POINT =====
// Importa tutti i moduli e li espone su window per gli onclick inline HTML

import { APP_CONFIG } from './config/appConfig.js';
import { roleService, createInvitation, getInvitations, deleteInvitation } from './services/roleService.js';
import { clientService } from './services/clientService.js';
import { escHtml, uid, fmtEur, fmtData, daysDiff, icon } from './utils/helpers.js';
import { catIcons, catColors, spesaIcons, spesaColors, statoLabel, sectionTitles, tipoScadenzaIcons } from './utils/constants.js';
import { storageService } from './services/storageService.js';
import { onSyncState } from './services/syncService.js';
import {
  showModal, hideModal, showToast, showToastPersistent, showConfirm, hideConfirm,
  toggleSidebar, closeSidebar, showSection
} from './components/ui.js';
import {
  renderDashboard, renderCatProgress, renderChartSpese, renderChartAndamento,
  renderDashScadenze, renderDashSpese
} from './components/dashboard.js';
import {
  salvaProgetto, loadImpostazioni, salvaImpostazioni, eliminaProgettoCorrente,
  resetApp, renderSidebar, selectProgetto
} from './components/projects.js';
import {
  initAuth, handleSignUp, handleSignIn, handleSignOut, toggleAuthMode,
  showAuthUI, showLoginUI, hideLoginUI, showSignUpUI
} from './components/auth.js';
import {
  importComputo, clearComputo, toggleVoce, toggleSelectAll, importVociSelezionate
} from './components/computo.js';
import {
  renderLavori, setLavoriFilter, openModalLavoro, salvaLavoro, editLavoro,
  deleteLavoroConfirm, openDettaglioLavoro, deleteComputoGroupConfirm,
  setLavoroStato, avanzaLavoro,
  renderSpese, setSpeseFilter, openModalSpesa, salvaSpesa, editSpesa, deleteSpesaConfirm,
  renderFornitori, setFornitoriFilter, openModalFornitore, salvaFornitore, editFornitore,
  deleteFornitoreConfirm, setRating,
  renderScadenze, setScadenzeFilter, openModalScadenza, salvaScadenza, editScadenza,
  deleteScadenzaConfirm
} from './components/list.js';

// ===== RENDER PRINCIPALE =====
function renderAll() {
  renderSidebar();
  renderDashboard();
  renderLavori();
  renderSpese();
  renderFornitori();
  renderScadenze();
}

// ===== PULSANTE FAB CONTESTUALE =====
function handleAddBtn() {
  const active = document.querySelector('.section.active');
  if (!active) return;
  const id = active.id;
  if (!storageService.getProgetto() && id !== 'section-impostazioni') {
    showToast('Crea prima un progetto');
    showModal('modal-progetto');
    return;
  }
  if (id === 'section-lavori') openModalLavoro();
  else if (id === 'section-spese') openModalSpesa();
  else if (id === 'section-fornitori') openModalFornitore();
  else if (id === 'section-scadenze') openModalScadenza();
  else if (id === 'section-computo') document.getElementById('computo-file-input')?.click();
  else if (id === 'section-dashboard') openModalSpesa();
  else if (id === 'section-documenti' && roleService.isAdmin()) document.getElementById('doc-file-input')?.click();
  else showModal('modal-progetto');
}

// ===== THEME TOGGLE (dark/light manuale, persistito in localStorage) =====
const THEME_STORAGE_KEY = 'ristrutturapp_theme';

function applyTheme(theme) {
  document.body.classList.remove('theme-dark', 'theme-light');
  if (theme === 'dark') document.body.classList.add('theme-dark');
  else if (theme === 'light') document.body.classList.add('theme-light');
  const icon = document.getElementById('theme-toggle-icon');
  const label = document.getElementById('theme-toggle-label');
  const isDark = theme === 'dark' || (theme !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  if (icon) icon.innerHTML = '<use href="#i-' + (isDark ? 'sun' : 'moon') + '"/>';
  if (label) label.textContent = isDark ? 'Tema chiaro' : 'Tema scuro';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', isDark ? '#161B19' : '#1C2321');
}

function initTheme() {
  let saved = null;
  try { saved = localStorage.getItem(THEME_STORAGE_KEY); } catch {}
  applyTheme(saved || 'auto');
}

window.toggleThemeManual = function () {
  const current = document.body.classList.contains('theme-dark')
    ? 'dark'
    : document.body.classList.contains('theme-light')
      ? 'light'
      : (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const next = current === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem(THEME_STORAGE_KEY, next); } catch {}
  applyTheme(next);
  renderDashboard(); // i grafici leggono i colori del tema
};

// ===== APPLICA WHITE-LABEL CONFIG AL DOM =====
function applyAppConfig() {
  const cfg = APP_CONFIG;

  // Colore personalizzato solo nel tema chiaro: quello scuro ha una variante leggibile propria
  if (cfg.primaryColor && cfg.primaryColor.toUpperCase() !== '#1F4E8C') document.documentElement.style.setProperty('--brand', cfg.primaryColor);

  // Il nome dell'app sostituisce i testi; i loghi immagine restano (l'emoji serve solo se manca il logo)
  const setText = (sel, val) => { if (val) document.querySelectorAll(sel).forEach(el => { el.textContent = val; }); };
  setText('[data-app-name]', cfg.appName);
  setText('[data-app-subtitle]', cfg.appSubtitle);
  setText('.login-footer p', cfg.loginFooterNote);
  document.querySelectorAll('[data-app-logo]').forEach(img => {
    img.addEventListener('error', () => { img.replaceWith(Object.assign(document.createElement('span'), { className: 'logo-fallback', textContent: cfg.appIcon })); }, { once: true });
  });

  const docNav = document.querySelectorAll('[data-nav="documenti"]');
  docNav.forEach(el => { el.style.display = cfg.showDocumenti ? '' : 'none'; });

  if (cfg.clientName && !document.getElementById('client-name-badge')) {
    const brand = document.querySelector('.sidebar-brand-text');
    if (brand) {
      const badge = document.createElement('p');
      badge.id = 'client-name-badge';
      badge.className = 'sidebar-sub';
      badge.textContent = 'Powered by ' + cfg.clientName;
      brand.appendChild(badge);
    }
  }
}

// ===== BACKUP / EXPORT =====

window.exportAllData = function () {
  try {
    const data = storageService.getState();
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ristrutturapp_backup_' + new Date().toISOString().split('T')[0] + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Backup esportato');
  } catch (e) {
    showToast('Errore esportazione: ' + e.message);
  }
};

window.triggerImportBackup = function () {
  document.getElementById('import-backup-input')?.click();
};

window.importBackup = function (event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function (e) {
    try {
      const data = JSON.parse(e.target.result);
      if (!Array.isArray(data.progetti)) throw new Error('il file non è un backup di RistrutturaApp');
      const n = data.progetti.length;
      showConfirm('Importa backup', 'I dati attuali su questo dispositivo verranno sostituiti con ' + n + (n === 1 ? ' progetto' : ' progetti') + ' dal file.', '📥', () => {
        storageService.setState(data);
        renderAll();
        showToast('Backup importato');
      });
    } catch (err) {
      showToast('Errore importazione: ' + err.message);
    }
  };
  reader.readAsText(file);
  event.target.value = '';
};

// ===== LEGAL MODAL =====

window.showLegalModal = function (type) {
  const title = document.getElementById('modal-legal-title');
  const body = document.getElementById('modal-legal-body');
  if (!title || !body) return;
  const cfg = APP_CONFIG;
  if (type === 'privacy') {
    title.textContent = 'Privacy Policy';
    body.innerHTML =
      '<h4>Informativa sulla Privacy</h4>' +
      '<p><strong>In vigore dal:</strong> Agosto 2026</p>' +
      '<h4>Dati che raccogliamo</h4>' +
      '<ul>' +
        '<li>Email e password (autenticazione)</li>' +
        '<li>Dati di progetto: nome, indirizzo, budget</li>' +
        '<li>Dati di lavoro, spese, fornitori, scadenze</li>' +
        '<li>Statistiche aggregate di visita tramite Vercel Web Analytics (Vercel dichiara che non usa cookie)</li>' +
      '</ul>' +
      '<h4>Come usiamo i dati</h4>' +
      '<ul>' +
        '<li>Per fornire e migliorare il servizio</li>' +
        '<li>Per sincronizzare i dati tra dispositivi</li>' +
        '<li>Per comprendere le visite al sito tramite statistiche aggregate di Vercel Web Analytics</li>' +
        '<li>Non vendiamo i tuoi dati a terzi</li>' +
      '</ul>' +
      '<h4>Archiviazione</h4>' +
      '<p>I dati sono archiviati su <strong>Supabase</strong> (server UE, conforme GDPR).</p>' +
      '<p>Contatti: <strong>' + cfg.privacyEmail + '</strong></p>';
  } else {
    title.textContent = 'Termini di Servizio';
    body.innerHTML =
      '<h4>Termini di Servizio</h4>' +
      '<p><strong>In vigore dal:</strong> Agosto 2026</p>' +
      '<h4>Il Servizio</h4>' +
      '<p>' + cfg.appName + ' e\' un\'app per la gestione di progetti di ristrutturazione.</p>' +
      '<h4>Account</h4>' +
      '<ul>' +
        '<li>Sei responsabile della sicurezza delle credenziali</li>' +
        '<li>Account inattivi da 12 mesi possono essere rimossi</li>' +
      '</ul>' +
      '<p>Contatti: <strong>' + cfg.contactEmail + '</strong></p>';
  }
  showModal('modal-legal');
};

// ===== DOCUMENTI =====

async function renderDocumenti() {
  const prog = storageService.getProgetto();
  const el = document.getElementById('documenti-list');
  const uploadArea = document.getElementById('doc-upload-area');
  if (!el) return;

  if (uploadArea) {
    uploadArea.style.display = roleService.isAdmin() ? 'block' : 'none';
  }

  if (!prog) {
    el.innerHTML = '<div class="empty-state"><h3>Nessun progetto selezionato</h3><p>Scegli un progetto per vedere i suoi documenti.</p></div>';
    return;
  }
  el.innerHTML = '<div class="skeleton-list"><div></div><div></div></div>';

  const docs = await clientService.getDocumenti(prog.id);
  if (!docs.length) {
    const msg = roleService.isAdmin() ? 'Carica preventivi, contratti e SAL: il cliente li troverà qui.' : 'L\'impresa non ha ancora condiviso documenti.';
    el.innerHTML = '<div class="empty-state"><h3>Nessun documento</h3><p>' + msg + '</p></div>';
    return;
  }

  const tipoLabel = { preventivo: 'Preventivo', contratto: 'Contratto', sal: 'SAL', fattura: 'Fattura', altro: 'Documento' };
  docsCache = new Map(docs.map(d => [String(d.id), d]));
  const isAdm = roleService.isAdmin();
  el.innerHTML = docs.map(function (d) {
    const vis = d.visibile_cliente ? 'Visibile al cliente' : 'Solo impresa';
    const id = escHtml(String(d.id));
    return '<div class="doc-card">' +
      '<div class="doc-icon">' + icon('file') + '</div>' +
      '<div class="doc-info">' +
        '<div class="doc-nome">' + escHtml(d.nome) + '</div>' +
        '<div class="doc-meta">' + escHtml(tipoLabel[d.tipo] || d.tipo) + (isAdm ? ' — ' + vis : '') + '</div>' +
      '</div>' +
      '<button type="button" class="btn-secondary btn-sm" onclick="scaricaDocumento(\'' + id + '\')">' + icon('download') + '<span>Scarica</span></button>' +
      (isAdm ? '<button type="button" class="icon-btn danger" aria-label="Elimina documento" onclick="eliminaDocumento(\'' + id + '\')">' + icon('trash') + '</button>' : '') +
    '</div>';
  }).join('');
}

let docsCache = new Map();

window.handleDocUpload = async function (event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const prog = storageService.getProgetto();
  if (!prog) { showToast('Seleziona prima un progetto'); return; }
  const tipo = document.getElementById('doc-tipo')?.value || 'altro';
  const visibile = document.getElementById('doc-visibile-cliente')?.checked ?? true;
  showToastPersistent('Caricamento di ' + file.name + '…');
  const result = await clientService.uploadDocumento(prog.id, file, tipo, visibile);
  if (result.success) { showToast('Documento caricato'); renderDocumenti(); }
  else showToast('Errore: ' + result.error);
  event.target.value = '';
};

window.scaricaDocumento = async function (docId) {
  const doc = docsCache.get(String(docId));
  if (!doc) return;
  const storagePath = doc.storage_path, nome = doc.nome;
  const url = await clientService.getDocumentoUrl(storagePath);
  if (!url) { showToast('Impossibile scaricare il file'); return; }
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.target = '_blank';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
};

window.eliminaDocumento = function (docId) {
  const doc = docsCache.get(String(docId));
  if (!doc) return;
  showConfirm('Elimina documento', '"' + doc.nome + '" non sarà più disponibile né per te né per il cliente.', '🗑️', async function () {
    const result = await clientService.deleteDocumento(doc.id, doc.storage_path);
    if (result.success) { showToast('Documento eliminato'); renderDocumenti(); }
    else showToast('Errore: ' + result.error);
  });
};

// ===== APPROVAZIONE LAVORI =====

window.approvaLavoroClient = async function (lavoroId) {
  const result = await clientService.approvaLavoro(lavoroId);
  if (result.success) { showToast('Lavoro approvato'); renderAll(); hideModal('modal-dettaglio-lavoro'); }
  else showToast('Errore: ' + result.error);
};

window.richiediModificaClient = async function (lavoroId) {
  const result = await clientService.richiediModificaLavoro(lavoroId);
  if (result.success) { showToast('Modifica richiesta'); renderAll(); hideModal('modal-dettaglio-lavoro'); }
  else showToast('Errore: ' + result.error);
};

window.richiediApprovazioneAdmin = async function (lavoroId) {
  const result = await clientService.richiediApprovazione(lavoroId);
  if (result.success) { showToast('Inviato al cliente per approvazione'); renderAll(); }
  else showToast('Errore: ' + result.error);
};

// ===== NOTE CLIENTE =====

window.aggiungiNotaCliente = async function (lavoroId) {
  const input = document.getElementById('nota-cliente-input');
  const testo = input?.value?.trim();
  if (!testo) { showToast('Scrivi una nota prima'); return; }
  const result = await clientService.addNotaCliente(lavoroId, testo);
  if (result.success) {
    showToast('Nota aggiunta');
    input.value = '';
    const noteEl = document.getElementById('note-cliente-list');
    if (noteEl) {
      const note = await clientService.getNoteCliente(lavoroId);
      noteEl.innerHTML = renderNoteList(note, lavoroId);
    }
  } else showToast('Errore: ' + result.error);
};

window.eliminaNotaCliente = async function (notaId, lavoroId) {
  const result = await clientService.deleteNotaCliente(notaId);
  if (result.success) {
    const noteEl = document.getElementById('note-cliente-list');
    if (noteEl) {
      const note = await clientService.getNoteCliente(lavoroId);
      noteEl.innerHTML = renderNoteList(note, lavoroId);
    }
  }
};

function renderNoteList(note, lavoroId) {
  if (!note.length) return '<p class="muted-small">Ancora nessuna nota su questo lavoro.</p>';
  return note.map(function (n) {
    return '<div class="nota-cliente-item">' +
      '<div class="nota-cliente-meta">' + new Date(n.created_at).toLocaleString('it-IT', { dateStyle: 'medium', timeStyle: 'short' }) + '</div>' +
      '<div class="nota-cliente-row"><div class="nota-cliente-testo">' + escHtml(n.testo) + '</div>' +
      '<button type="button" class="icon-btn" aria-label="Elimina nota" onclick="eliminaNotaCliente(\'' + escHtml(String(n.id)) + '\',\'' + escHtml(String(lavoroId)) + '\')">' + icon('x') + '</button>' +
      '</div></div>';
  }).join('');
}

// ===== CARICA FEATURE CLIENT NEL MODAL DETTAGLIO LAVORO =====

window.loadClientFeatures = async function (lavoroId, statoLavoro) {
  const container = document.getElementById('client-features-container');
  if (!container) return;

  const note = await clientService.getNoteCliente(lavoroId);
  const isClient = roleService.isClient();
  const isAdmin = roleService.isAdmin();

  let html = '';

  const lid = escHtml(String(lavoroId));
  if (isClient && statoLavoro === 'attesa_approvazione') {
    html += '<div class="det-block approval-block">' +
      '<div class="det-section-title">La tua approvazione</div>' +
      '<p class="muted-small">L\'impresa ti chiede di approvare questo lavoro prima di procedere.</p>' +
      '<div class="approval-buttons">' +
      '<button type="button" class="btn-approva" onclick="approvaLavoroClient(\'' + lid + '\')">' + icon('check') + 'Approvo</button>' +
      '<button type="button" class="btn-modifica-richiesta" onclick="richiediModificaClient(\'' + lid + '\')">Chiedi modifiche</button>' +
      '</div></div>';
  }

  if (isAdmin && (statoLavoro === 'da_fare' || statoLavoro === 'in_corso')) {
    html += '<div class="det-block"><button type="button" class="btn-secondary full-btn" onclick="richiediApprovazioneAdmin(\'' + lid + '\')">' + icon('send') + 'Chiedi approvazione al cliente</button></div>';
  }

  html += '<div class="det-block">' +
    '<div class="det-section-title">Note con il cliente</div>' +
    '<div id="note-cliente-list">' + renderNoteList(note, lavoroId) + '</div>' +
    '<form class="nota-form" onsubmit="event.preventDefault();aggiungiNotaCliente(\'' + lid + '\')">' +
    '<label class="sr-only" for="nota-cliente-input">Nuova nota</label>' +
    '<input id="nota-cliente-input" type="text" class="form-input" placeholder="Scrivi una nota…" autocomplete="off" />' +
    '<button type="submit" class="btn-primary">Invia</button>' +
    '</form></div>';

  container.innerHTML = html;
};

window.renderDocumenti = renderDocumenti;

// ===== GESTIONE CLIENTI E INVITI (solo admin) =====

async function renderGestioneClienti() {
  const el = document.getElementById('gestione-clienti-body');
  if (!el) return;
  const loggedIn = !!(roleService.getCurrentRole?.() || roleService.getCurrentProfile?.());
  if (!loggedIn) { el.innerHTML = '<p class="muted-small">Accedi per invitare il cliente a seguire il cantiere.</p>'; return; }
  if (!roleService.isAdmin()) { el.style.display = 'none'; return; }
  el.style.display = '';
  const prog = storageService.getProgetto();
  const inviti = await getInvitations();
  const pendenti = inviti.filter(function(i) { return !i.used_at && new Date(i.expires_at) > new Date(); });
  linksCache = new Map();
  let html = '';
  if (prog) {
    html += '<p class="card-intro">Invia al cliente un link personale: potrà seguire avanzamento, costi e documenti di <b>' + escHtml(prog.nome) + '</b> senza modificare nulla.</p>';
    html += '<div class="form-group"><label for="invite-display-name">Nome del cliente <span class="optional">facoltativo</span></label>';
    html += '<input type="text" id="invite-display-name" class="form-input" placeholder="Es. Mario Rossi" autocomplete="off" /></div>';
    html += '<button type="button" class="btn-primary full-btn" onclick="generaInvito()">' + icon('link') + 'Crea link di invito</button>';
    html += '<div id="invite-link-box"></div>';
  } else {
    html += '<p class="muted-small">Seleziona un progetto per invitare il cliente.</p>';
  }
  if (pendenti.length) {
    html += '<div class="subhead">In attesa di registrazione (' + pendenti.length + ')</div>';
    pendenti.forEach(function(inv) {
      const scade = new Date(inv.expires_at).toLocaleDateString('it-IT');
      const key = String(inv.id);
      linksCache.set(key, window.location.origin + window.location.pathname + '?invite=' + inv.token);
      html += '<div class="invite-row">' +
        '<div class="invite-row-info"><div class="invite-row-name">' + escHtml(inv.display_name || 'Cliente') + '</div>' +
        '<div class="invite-row-meta">' + escHtml(inv.progetti?.nome || '') + ' — scade il ' + scade + '</div></div>' +
        '<button type="button" class="btn-secondary btn-sm" onclick="copiaLink(\'' + escHtml(key) + '\')">' + icon('copy') + '<span>Copia</span></button>' +
        '<button type="button" class="icon-btn danger" aria-label="Annulla invito" onclick="eliminaInvito(\'' + escHtml(key) + '\')">' + icon('x') + '</button>' +
        '</div>';
    });
  }
  el.innerHTML = html;
}

window.generaInvito = async function() {
  const prog = storageService.getProgetto();
  if (!prog) { showToast('Seleziona prima un progetto'); return; }
  const displayName = document.getElementById('invite-display-name')?.value?.trim() || '';
  showToastPersistent('Creazione del link…');
  const result = await createInvitation(prog.id, displayName);
  if (!result.success) { showToast('Errore: ' + result.error); return; }
  const link = window.location.origin + window.location.pathname + '?invite=' + result.token;
  await renderGestioneClienti();
  linksCache.set('new', link);
  const box = document.getElementById('invite-link-box');
  if (box) {
    box.innerHTML =
      '<div class="invite-result">' +
      '<div class="invite-result-label">Link pronto — valido 7 giorni</div>' +
      '<div class="invite-result-url">' + escHtml(link) + '</div>' +
      '<button type="button" onclick="copiaLink(\'new\')" class="btn-primary full-btn">' + icon('copy') + 'Copia link</button>' +
      '</div>';
  }
  showToast('Link di invito creato');
};

let linksCache = new Map();

window.copiaLink = async function(key) {
  const link = linksCache.get(String(key)) || key;
  try {
    await navigator.clipboard.writeText(link);
    showToast('Link copiato');
  } catch(e) {
    showToast('Copia manuale: ' + link);
  }
};

window.eliminaInvito = async function(id) {
  const result = await deleteInvitation(id);
  if (result.success) { showToast('Invito eliminato'); renderGestioneClienti(); }
  else showToast('Errore: ' + result.error);
};

window.renderGestioneClienti = renderGestioneClienti;

// ===== TRASCINA & RILASCIA COMPUTO =====
function initComputoDropZone() {
  const zone = document.getElementById('computo-drop-zone');
  if (!zone) return;
  ['dragenter', 'dragover'].forEach(ev => zone.addEventListener(ev, e => { e.preventDefault(); zone.classList.add('is-dragging'); }));
  ['dragleave', 'drop'].forEach(ev => zone.addEventListener(ev, e => { e.preventDefault(); zone.classList.remove('is-dragging'); }));
  zone.addEventListener('drop', e => {
    const files = e.dataTransfer?.files;
    if (files?.length) importComputo({ target: { files, value: '' } });
  });
}

// ===== STATO SINCRONIZZAZIONE =====
function initSyncIndicator() {
  const el = document.getElementById('sync-status');
  if (!el) return;
  let errTimer = null;
  onSyncState(({ pending, error }) => {
    if (error) {
      el.dataset.state = 'error';
      el.textContent = 'Modifica non salvata online';
      el.title = error;
      clearTimeout(errTimer);
      errTimer = setTimeout(() => { el.dataset.state = 'idle'; el.textContent = ''; }, 6000);
      return;
    }
    if (el.dataset.state === 'error') return;
    el.dataset.state = pending > 0 ? 'saving' : 'saved';
    el.textContent = pending > 0 ? 'Salvataggio…' : 'Salvato online';
  });
}

// ===== INIT =====

window.addEventListener('DOMContentLoaded', function () {
  try {
    initTheme();
    applyAppConfig();
    storageService.loadData();
    renderAll();
    initComputoDropZone();
    initSyncIndicator();

    initAuth();

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
  } catch (e) {
    console.error('Errore init:', e);
  }
});

// ===== ESPONE FUNZIONI SU WINDOW =====

window.APP_CONFIG = APP_CONFIG;
window.roleService = roleService;
window.clientService = clientService;

// Auth
window.initAuth = initAuth;
window.handleSignUp = handleSignUp;
window.handleSignIn = handleSignIn;
window.handleSignOut = handleSignOut;
window.toggleAuthMode = toggleAuthMode;
window.showAuthUI = showAuthUI;
window.showLoginUI = showLoginUI;
window.hideLoginUI = hideLoginUI;
window.showSignUpUI = showSignUpUI;

// UI
window.showModal = showModal;
window.hideModal = hideModal;
window.showToast = showToast;
window.showConfirm = showConfirm;
window.hideConfirm = hideConfirm;
window.toggleSidebar = toggleSidebar;
window.closeSidebar = closeSidebar;
window.showSection = showSection;

// Render
window.renderAll = renderAll;
window.renderDashboard = renderDashboard;
window.renderCatProgress = renderCatProgress;
window.renderChartSpese = renderChartSpese;

// Progetti
window.salvaProgetto = salvaProgetto;
window.loadImpostazioni = loadImpostazioni;
window.salvaImpostazioni = salvaImpostazioni;
window.eliminaProgettoCorrente = eliminaProgettoCorrente;
window.resetApp = resetApp;
window.selectProgetto = selectProgetto;

// Helpers / costanti
window.escHtml = escHtml;
window.uid = uid;
window.fmtEur = fmtEur;
window.fmtData = fmtData;
window.daysDiff = daysDiff;
window.catIcons = catIcons;
window.catColors = catColors;
window.spesaIcons = spesaIcons;
window.spesaColors = spesaColors;
window.statoLabel = statoLabel;
window.tipoScadenzaIcons = tipoScadenzaIcons;

// Storage
window.storageService = storageService;

// FAB
window.handleAddBtn = handleAddBtn;

// Computo
window.importComputo = importComputo;
window.clearComputo = clearComputo;
window.toggleVoce = toggleVoce;
window.toggleSelectAll = toggleSelectAll;
window.importVociSelezionate = importVociSelezionate;

// Lavori
window.renderLavori = renderLavori;
window.setLavoriFilter = setLavoriFilter;
window.openModalLavoro = openModalLavoro;
window.salvaLavoro = salvaLavoro;
window.editLavoro = editLavoro;
window.deleteLavoroConfirm = deleteLavoroConfirm;
window.openDettaglioLavoro = openDettaglioLavoro;
window.deleteComputoGroupConfirm = deleteComputoGroupConfirm;
window.setLavoroStato = setLavoroStato;
window.avanzaLavoro = avanzaLavoro;

// Spese
window.renderSpese = renderSpese;
window.setSpeseFilter = setSpeseFilter;
window.openModalSpesa = openModalSpesa;
window.salvaSpesa = salvaSpesa;
window.editSpesa = editSpesa;
window.deleteSpesaConfirm = deleteSpesaConfirm;

// Fornitori
window.renderFornitori = renderFornitori;
window.setFornitoriFilter = setFornitoriFilter;
window.openModalFornitore = openModalFornitore;
window.salvaFornitore = salvaFornitore;
window.editFornitore = editFornitore;
window.deleteFornitoreConfirm = deleteFornitoreConfirm;
window.setRating = setRating;

// Scadenze
window.renderScadenze = renderScadenze;
window.setScadenzeFilter = setScadenzeFilter;
window.openModalScadenza = openModalScadenza;
window.salvaScadenza = salvaScadenza;
window.editScadenza = editScadenza;
window.deleteScadenzaConfirm = deleteScadenzaConfirm;
