// ===== ROLE SERVICE =====
// Gestisce i ruoli admin/client e il sistema di inviti

import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../config/supabaseConfig.js';

let _supabase = null;
let _currentRole = null;
let _currentProfile = null;

function getSupabase() {
  if (_supabase) return _supabase;
  if (typeof window.supabase !== 'undefined') {
    _supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
  return _supabase;
}

// ── Recupera il profilo dell'utente ──────────────────────────────────────────
export async function fetchUserProfile(userId) {
  try {
    const sb = getSupabase();
    if (!sb) return null;
    const { data, error } = await sb
      .from('profiles')
      .select('*')
      .eq('user_id', userId)
      .single();
    if (error) return null;
    _currentProfile = data;
    _currentRole = data?.role || 'admin';
    return data;
  } catch {
    return null;
  }
}

// ── Getters ───────────────────────────────────────────────────────────────────
export function getCurrentRole() { return _currentRole; }
export function getCurrentProfile() { return _currentProfile; }
export function isAdmin() { return !_currentRole || _currentRole === 'admin'; }
export function isClient() { return _currentRole === 'client'; }
export function resetRole() { _currentRole = null; _currentProfile = null; }

// ── CSS client-mode ───────────────────────────────────────────────────────────
function injectClientModeStyles() {
  if (document.getElementById('client-mode-css')) return;
  const style = document.createElement('style');
  style.id = 'client-mode-css';
  style.textContent = `
    body.client-mode #bn-fornitori { display: none !important; }
    body.client-mode #bn-client-documents { display: flex !important; }
    body.client-mode #dashboard-category-chart-card,
    body.client-mode #dashboard-trend-card { display: none !important; }
    #fab-add { display: none !important; }
    .top-bar-action, .page-action, .lavoro-quick { display: none !important; }
    .sidebar-new-btn { display: none !important; }
    .spesa-card-actions { display: none !important; }
    .forn-actions .action-btn { display: none !important; }
    .action-btn { display: none !important; }
    #det-lav-edit-btn { display: none !important; }
    .danger-zone-card { display: none !important; }
    #section-computo .card-import { display: none !important; }
    #nav-fornitori-sidebar { display: none !important; }
    #nav-computo-sidebar { display: none !important; }
    #nav-impostazioni-sidebar { display: none !important; }
    #sidebar-project-list-section,
    #more-new-project-nav,
    .more-new-project-btn,
    .more-project-selector,
    #more-progetti-list { display: none !important; }
    #section-impostazioni { display: none !important; }
    #card-gestione-clienti { display: none !important; }
  `;
  document.head.appendChild(style);
}

export function applyClientMode(profile) {
  injectClientModeStyles();
  document.body.classList.add('client-mode');
  const primaryNav = document.getElementById('bn-fornitori');
  if (primaryNav) {
    primaryNav.id = 'bn-client-documents';
    primaryNav.setAttribute('aria-label', 'Documenti');
    primaryNav.setAttribute('onclick', "mobileNav('documenti')");
    primaryNav.dataset.nav = 'documenti';
    primaryNav.innerHTML = '<span class="bn-icon-wrap"><svg class="bn-ic" aria-hidden="true"><use href="#i-folder"/></svg></span><span class="bn-label">Documenti</span>';
  }
  const costsLabel = document.querySelector('#nav-spese-sidebar .nav-label');
  if (costsLabel) costsLabel.textContent = 'Costi';
  // Auto-seleziona il progetto collegato
  if (profile?.linked_project_id) {
    setTimeout(() => {
      window.selectProgetto?.(profile.linked_project_id);
    }, 300);
  }
}

export function removeClientMode() {
  document.getElementById('client-mode-css')?.remove();
  document.body.classList.remove('client-mode');
  const primaryNav = document.getElementById('bn-client-documents');
  if (primaryNav) {
    primaryNav.id = 'bn-fornitori';
    primaryNav.setAttribute('aria-label', 'Fornitori');
    primaryNav.setAttribute('onclick', "mobileNav('fornitori')");
    primaryNav.dataset.nav = 'fornitori';
    primaryNav.innerHTML = '<span class="bn-icon-wrap"><svg class="bn-ic" aria-hidden="true"><use href="#i-hardhat"/></svg></span><span class="bn-label">Fornitori</span>';
  }
  const costsLabel = document.querySelector('#nav-spese-sidebar .nav-label');
  if (costsLabel) costsLabel.textContent = 'Spese';
}

// ── GESTIONE INVITI ───────────────────────────────────────────────────────────

// Crea un nuovo invito per un progetto
export async function createInvitation(projectId, displayName) {
  try {
    const sb = getSupabase();
    if (!sb) return { success: false, error: 'Supabase non disponibile' };
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return { success: false, error: 'Non autenticato' };

    const { data, error } = await sb
      .from('invitations')
      .insert([{
        admin_id: user.id,
        project_id: projectId,
        display_name: displayName || ''
      }])
      .select()
      .single();

    if (error) throw error;
    return { success: true, token: data.token, id: data.id };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

// Lista tutti gli inviti dell'admin
export async function getInvitations() {
  try {
    const sb = getSupabase();
    if (!sb) return [];
    const { data, error } = await sb
      .from('invitations')
      .select('*, progetti(nome)')
      .order('created_at', { ascending: false });
    if (error) return [];
    return data || [];
  } catch {
    return [];
  }
}

// Elimina un invito
export async function deleteInvitation(id) {
  try {
    const sb = getSupabase();
    if (!sb) return { success: false };
    const { error } = await sb.from('invitations').delete().eq('id', id);
    if (error) throw error;
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

// Valida un token di invito (senza consumarlo)
// Usa la funzione get_invitation (SECURITY DEFINER): la tabella invitations non
// è più leggibile da utenti anonimi. Se il database non è ancora stato
// aggiornato con la migrazione di sicurezza, ripiega sulla query diretta.
export async function validateInvitation(token) {
  try {
    const sb = getSupabase();
    if (!sb) { console.error('validateInvitation: Supabase non disponibile'); return null; }
    if (typeof token !== 'string' || !/^[a-f0-9]{32,128}$/i.test(token)) return null;

    const { data: rpcData, error: rpcError } = await sb.rpc('get_invitation', { p_token: token });
    if (!rpcError) return rpcData || null;
    if (rpcError.code !== 'PGRST202' && rpcError.code !== '42883') {
      console.error('validateInvitation error:', rpcError.message);
      return null;
    }

    // Fallback per database non ancora migrato
    const { data, error } = await sb
      .from('invitations')
      .select('id, admin_id, project_id, display_name, expires_at, used_at')
      .eq('token', token)
      .is('used_at', null)
      .single();
    if (error || !data) return null;
    if (new Date(data.expires_at) < new Date()) return null;
    try {
      const { data: proj } = await sb.from('progetti').select('nome').eq('id', data.project_id).single();
      if (proj) data.progetti = proj;
    } catch {}
    return data;
  } catch (e) {
    console.error('validateInvitation exception:', e);
    return null;
  }
}

// Processa l'invito dopo la registrazione del cliente
export async function processInvitation(token, userId) {
  try {
    const sb = getSupabase();
    if (!sb) return { success: false, error: 'Supabase non disponibile' };

    const { data, error } = await sb.rpc('process_invitation', {
      p_token: token,
      p_user_id: userId
    });

    if (error) throw error;
    if (!data.success) return { success: false, error: data.error };
    return { success: true, projectId: data.project_id };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

// ── Recupera lista clienti dell'admin ─────────────────────────────────────────
export async function getClientiByAdmin(adminId) {
  try {
    const sb = getSupabase();
    if (!sb) return [];
    const { data, error } = await sb
      .from('profiles')
      .select('*, progetti(nome)')
      .eq('admin_id', adminId)
      .eq('role', 'client');
    if (error) return [];
    return data || [];
  } catch {
    return [];
  }
}

// ── Crea profilo client direttamente (da SQL admin) ───────────────────────────
export async function createClientProfile(userId, adminId, linkedProjectId, displayName) {
  try {
    const sb = getSupabase();
    if (!sb) return { success: false, error: 'Supabase non disponibile' };
    const { data, error } = await sb
      .from('profiles')
      .upsert([{
        user_id: userId,
        role: 'client',
        admin_id: adminId,
        linked_project_id: linkedProjectId,
        display_name: displayName || ''
      }])
      .select();
    if (error) throw error;
    return { success: true, data: data[0] };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

export const roleService = {
  fetchUserProfile,
  getCurrentRole,
  getCurrentProfile,
  isAdmin,
  isClient,
  resetRole,
  applyClientMode,
  removeClientMode,
  createInvitation,
  getInvitations,
  deleteInvitation,
  validateInvitation,
  processInvitation,
  getClientiByAdmin,
  createClientProfile,
};
