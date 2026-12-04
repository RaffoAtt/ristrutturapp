// ===== UI COMPONENTS - MODALI, TOAST, SIDEBAR =====

import { sectionTitles } from '../utils/constants.js';

let toastTimer = null;
let confirmCallback = null;

// I messaggi arrivano spesso con un'emoji iniziale: il toast ha già il suo stile.
function cleanToast(msg) {
  return String(msg ?? '').replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u, '');
}

// Pila delle finestre aperte: Esc chiude l'ultima, il focus torna dove era.
const modalStack = [];

export function showModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  if (!el.classList.contains('hidden') && modalStack.some(m => m.id === id)) return;
  modalStack.push({ id, returnFocus: document.activeElement });
  el.classList.remove('hidden');
  el.setAttribute('role', el.getAttribute('role') || 'dialog');
  el.setAttribute('aria-modal', 'true');
  document.body.classList.add('has-modal');
  requestAnimationFrame(() => {
    const target = el.querySelector('[autofocus], .modal-body input:not([type=hidden]):not([type=checkbox]), .modal-body select, .modal-body textarea, .modal-footer .btn-primary, .modal-footer button');
    if (target && window.matchMedia('(hover: hover)').matches) target.focus({ preventScroll: true });
    else el.querySelector('.modal-sheet, .login-wrapper')?.setAttribute('tabindex', '-1');
  });
}

export function hideModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.add('hidden');
  const idx = modalStack.map(m => m.id).lastIndexOf(id);
  if (idx >= 0) {
    const [entry] = modalStack.splice(idx, 1);
    entry.returnFocus?.focus?.({ preventScroll: true });
  }
  if (!modalStack.length) document.body.classList.remove('has-modal');
}

document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !modalStack.length) return;
  const top = modalStack[modalStack.length - 1];
  if (top.id === 'confirm-overlay') hideConfirm(false);
  else if (top.id === 'login-container') window.hideLoginUI?.();
  else hideModal(top.id);
});

// Tocco sullo sfondo scuro = chiudi (come i fogli nativi)
document.addEventListener('click', e => {
  const t = e.target;
  if (!(t instanceof HTMLElement) || !t.classList.contains('modal-overlay')) return;
  if (t.id === 'confirm-overlay') hideConfirm(false);
  else hideModal(t.id);
});

export function showToast(msg, duration = 2500) {
  const t = document.getElementById('toast');
  t.textContent = cleanToast(msg);
  t.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), duration);
}

export function showToastPersistent(msg) {
  const t = document.getElementById('toast');
  t.textContent = cleanToast(msg);
  t.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = null;
}

export function hideToast() {
  const t = document.getElementById('toast');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = null;
  t.classList.add('hidden');
}

export function showConfirm(title, msg, icon, cb) {
  document.getElementById('confirm-title').textContent = title;
  document.getElementById('confirm-msg').textContent = msg;
  document.getElementById('confirm-icon').textContent = icon || '';
  // Il pulsante dice cosa succede: "Elimina" per le cancellazioni, altrimenti "Conferma"
  const ok = document.getElementById('confirm-ok-btn');
  const destructive = icon === '🗑️' || icon === '⚠️';
  ok.textContent = icon === '🗑️' ? 'Elimina' : 'Conferma';
  ok.className = destructive ? 'btn-danger' : 'btn-primary';
  confirmCallback = cb;
  showModal('confirm-overlay');
  requestAnimationFrame(() => document.getElementById('confirm-ok-btn')?.focus());
}

export function hideConfirm(confirmed) {
  hideModal('confirm-overlay');
  if (confirmed && confirmCallback) confirmCallback();
  confirmCallback = null;
}

export function toggleSidebar() {
  const sb = document.getElementById('sidebar');
  const ov = document.getElementById('sidebar-overlay');
  if (!sb) return;
  const isOpen = sb.classList.contains('open');
  if (isOpen) {
    sb.classList.remove('open');
    ov?.classList.add('hidden');
  } else {
    sb.classList.add('open');
    ov?.classList.remove('hidden');
  }
}

export function closeSidebar() {
  const sb = document.getElementById('sidebar');
  const ov = document.getElementById('sidebar-overlay');
  sb?.classList.remove('open');
  ov?.classList.add('hidden');
}

export function showSection(name) {
  // Sezioni riservate agli admin: blocca accesso a client e ospiti
  const isClient = window.roleService?.isClient?.();
  const isGuest = !window.roleService?.getCurrentRole?.() && !window.roleService?.getCurrentProfile?.();
  const adminOnly = ['impostazioni', 'computo', 'fornitori'];
  void isGuest; // gli ospiti possono modificare il proprio progetto locale
  if (isClient && adminOnly.includes(name)) { name = 'dashboard'; }

  // Nascondi tutte le sezioni
  document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
  // Rimuovi active da tutti i nav (bottom bar e sidebar)
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
  // Mostra la sezione selezionata
  const sec = document.getElementById('section-' + name);
  if (sec) {
    sec.classList.add('active');
    sec.querySelector('.section-scroll')?.scrollTo({ top: 0 });
  }
  document.querySelectorAll('[data-nav]').forEach(b => {
    const on = b.dataset.nav === name;
    b.classList.toggle('active', on);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  closeSidebar();
  window._updateBottomNav?.(name);
  // Aggiorna nav nella sidebar (ID formato: nav-dashboard-sidebar)
  const navSidebar = document.getElementById('nav-' + name + '-sidebar');
  if (navSidebar) navSidebar.classList.add('active');
  // Aggiorna page title se esiste
  const pageTitle = document.getElementById('page-title');
  if (pageTitle) pageTitle.textContent = sectionTitles[name] || name;

  // Azioni specifiche per sezione
  if (name === 'documenti') {
    setTimeout(() => window.renderDocumenti?.(), 100);
  }
  if (name === 'impostazioni') {
    setTimeout(() => {
      window.loadImpostazioni?.();
      window.renderGestioneClienti?.();
    }, 50);
  }
}
