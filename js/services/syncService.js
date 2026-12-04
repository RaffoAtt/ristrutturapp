// ===== SYNC SERVICE =====
// Sincronizza i dati tra localStorage e Supabase
// NOTA: Non passiamo mai l'id locale a Supabase (non è UUID)
// Supabase genera automaticamente il proprio UUID per ogni record

import { supabaseService, deleteLavoriByProgetto, deleteSpesaByProgetto, deleteScadenzeByProgetto } from './supabaseService.js';
import { storageService } from './storageService.js';

// ===== CARICA DA SUPABASE AL LOGIN =====
export async function loadFromSupabase() {
  try {
    const user = await supabaseService.getCurrentUser();
    if (!user) return false;

    console.log('Caricamento dati da Supabase per:', user.email);

    const progettiRes = await supabaseService.getProjetti();
    const progetti = progettiRes.success ? progettiRes.data.map(p => ({
      id: p.id, nome: p.nome,
      indirizzo: p.indirizzo || '', budget: p.budget || 0,
      dataInizio: p.data_inizio || '', dataFine: p.data_fine || '',
      note: p.note || '', createdAt: new Date(p.created_at).getTime()
    })) : [];

    if (progetti.length === 0) {
      // Account vuoto: se ci sono dati creati in modalità ospite, li carichiamo sull'account
      const locali = storageService.state.progetti || [];
      if (locali.some(p => !isRemoteId(p.id))) {
        await pushLocalToSupabase();
        return true;
      }
      return false;
    }

    const currentActive = storageService.state.progettoAttivoId;
    const progettoAttivoId = progetti.some(p => p.id === currentActive) ? currentActive : (progetti[0]?.id || null);
    // Conserva i metadati solo locali (es. gruppo computo di provenienza)
    const localLavori = new Map((storageService.state.lavori || []).map(l => [l.id, l]));
    let lavori = [], spese = [], scadenze = [];

    for (const p of progetti) {
      const [lavoriRes, speseRes, scadenzeRes] = await Promise.all([
        supabaseService.getLavori(p.id),
        supabaseService.getSpese(p.id),
        supabaseService.getScadenze(p.id)
      ]);
      if (lavoriRes.success) lavori = lavori.concat(lavoriRes.data.map(l => ({
        id: l.id, progettoId: l.progetto_id, nome: l.nome,
        categoria: l.categoria || 'Altro', stato: l.stato || 'da_fare',
        preventivo: l.preventivo || 0, avanzamento: l.avanzamento || 0,
        priorita: l.priorita || 'normale', note: l.note || '',
        dataInizio: l.data_inizio || '', dataFine: l.data_fine || '',
        fornitoreId: l.fornitore_id || '',
        computoId: localLavori.get(l.id)?.computoId,
        computoNome: localLavori.get(l.id)?.computoNome
      })));
      if (speseRes.success) spese = spese.concat(speseRes.data.map(s => ({
        id: s.id, progettoId: s.progetto_id, descrizione: s.descrizione,
        importo: s.importo || 0, categoria: s.categoria || 'Altro',
        data: s.data || '', lavoroId: s.lavoro_id || '',
        fornitoreId: s.fornitore_id || '', pagamento: s.pagamento || 'Altro',
        ricevuta: s.ricevuta || false, note: s.note || ''
      })));
      if (scadenzeRes.success) scadenze = scadenze.concat(scadenzeRes.data.map(s => ({
        id: s.id, progettoId: s.progetto_id, titolo: s.titolo,
        data: s.data || '', tipo: s.tipo || 'altro',
        lavoroId: s.lavoro_id || '', note: s.note || ''
      })));
    }

    const fornitoriRes = await supabaseService.getFornitori();
    const fornitori = fornitoriRes.success ? fornitoriRes.data.map(f => ({
      id: f.id, nome: f.nome, tipo: f.tipo || 'Altro',
      tel: f.tel || '', email: f.email || '',
      piva: f.piva || '', rating: f.rating || 0, note: f.note || ''
    })) : [];

    storageService.state.progetti = progetti;
    storageService.state.progettoAttivoId = progettoAttivoId;
    storageService.state.lavori = lavori;
    storageService.state.spese = spese;
    storageService.state.fornitori = fornitori;
    storageService.state.scadenze = scadenze;
    storageService.saveData();

    console.log('Sync completato:', { progetti: progetti.length, lavori: lavori.length });
    return true;
  } catch (err) {
    console.error('loadFromSupabase error:', err);
    return false;
  }
}

// ===== ELIMINA PROGETTO DA SUPABASE (con tutti i dati collegati) =====
// IMPORTANTE: eliminare prima i figli (lavori/spese/scadenze per progetto_id),
// poi il progetto. Se si elimina prima il progetto, la RLS policy su lavori
// ("progetto_id IN (SELECT id FROM progetti WHERE user_id = auth.uid())")
// fallisce perché il progetto non esiste più → CASCADE viene bloccato → rollback.
export async function deleteProgettoFromSupabase(progettoId) {
  console.log('[DELETE] Avvio eliminazione progetto:', progettoId);

  try {
    const user = await supabaseService.getCurrentUser();
    console.log('[DELETE] Utente autenticato:', user ? user.email : 'NON AUTENTICATO');
    if (!user) {
      console.error('[DELETE] ERRORE: utente non autenticato');
      return false;
    }

    // Step 1: elimina PRIMA i figli per progetto_id (mentre il progetto esiste ancora)
    const rLavori = await deleteLavoriByProgetto(progettoId);
    console.log('[DELETE] Lavori eliminati →', rLavori.success ? 'OK' : 'ERRORE: ' + rLavori.error);

    const rSpese = await deleteSpesaByProgetto(progettoId);
    console.log('[DELETE] Spese eliminate →', rSpese.success ? 'OK' : 'ERRORE: ' + rSpese.error);

    const rScadenze = await deleteScadenzeByProgetto(progettoId);
    console.log('[DELETE] Scadenze eliminate →', rScadenze.success ? 'OK' : 'ERRORE: ' + rScadenze.error);

    // Step 2: elimina il progetto DOPO i figli
    const res = await supabaseService.deleteProgetto(progettoId);
    console.log('[DELETE] Progetto', progettoId, '→', res.success ? 'ELIMINATO DA SUPABASE ✅' : 'ERRORE: ' + res.error);
    return res.success;
  } catch (err) {
    console.error('[DELETE] Eccezione:', err);
    return false;
  }
}

// ===== SALVA PROGETTO SU SUPABASE =====
// Restituisce l'oggetto Supabase (con UUID reale) o null
export async function saveProgettoToSupabase(progetto) {
  try {
    const user = await supabaseService.getCurrentUser();
    if (!user) return null;
    // Niente campo 'id': Supabase genera UUID automaticamente
    const res = await supabaseService.createProgetto({
      nome: progetto.nome,
      indirizzo: progetto.indirizzo || null,
      budget: progetto.budget || 0,
      data_inizio: progetto.dataInizio || null,
      data_fine: progetto.dataFine || null,
      note: progetto.note || null
    });
    return res.success ? res.data : null;
  } catch (err) {
    console.error('saveProgettoToSupabase error:', err);
    return null;
  }
}

// ===== SALVA LAVORO SU SUPABASE =====
export async function saveLavoroToSupabase(lavoro) {
  try {
    const user = await supabaseService.getCurrentUser();
    if (!user) return false;
    const res = await supabaseService.createLavoro({
      progetto_id: lavoro.progettoId, nome: lavoro.nome,
      categoria: lavoro.categoria, stato: lavoro.stato,
      preventivo: lavoro.preventivo, avanzamento: lavoro.avanzamento,
      priorita: lavoro.priorita, note: lavoro.note,
      data_inizio: lavoro.dataInizio || null,
      data_fine: lavoro.dataFine || null,
      fornitore_id: lavoro.fornitoreId || null
    });
    return res.success;
  } catch (err) {
    console.error('saveLavoroToSupabase error:', err);
    return false;
  }
}

// ===== SALVA SPESA SU SUPABASE =====
export async function saveSpesaToSupabase(spesa) {
  try {
    const user = await supabaseService.getCurrentUser();
    if (!user) return false;
    const res = await supabaseService.createSpesa({
      progetto_id: spesa.progettoId, descrizione: spesa.descrizione,
      importo: spesa.importo, categoria: spesa.categoria,
      data: spesa.data || null, lavoro_id: spesa.lavoroId || null,
      fornitore_id: spesa.fornitoreId || null, pagamento: spesa.pagamento,
      ricevuta: spesa.ricevuta || false, note: spesa.note || null
    });
    return res.success;
  } catch (err) {
    console.error('saveSpesaToSupabase error:', err);
    return false;
  }
}

// ===== SALVA FORNITORE SU SUPABASE =====
export async function saveFornitoreToSupabase(fornitore) {
  try {
    const user = await supabaseService.getCurrentUser();
    if (!user) return false;
    const res = await supabaseService.createFornitore({
      nome: fornitore.nome, tipo: fornitore.tipo,
      tel: fornitore.tel || null, email: fornitore.email || null,
      piva: fornitore.piva || null, rating: fornitore.rating || 0,
      note: fornitore.note || null
    });
    return res.success;
  } catch (err) {
    console.error('saveFornitoreToSupabase error:', err);
    return false;
  }
}

// ===== SALVA SCADENZA SU SUPABASE =====
export async function saveScadenzaToSupabase(scadenza) {
  try {
    const user = await supabaseService.getCurrentUser();
    if (!user) return false;
    const res = await supabaseService.createScadenza({
      progetto_id: scadenza.progettoId, titolo: scadenza.titolo,
      data: scadenza.data || null, tipo: scadenza.tipo,
      lavoro_id: scadenza.lavoroId || null, note: scadenza.note || null
    });
    return res.success;
  } catch (err) {
    console.error('saveScadenzaToSupabase error:', err);
    return false;
  }
}


// ===== SINCRONIZZAZIONE INCREMENTALE =====
// Ogni modifica locale viene replicata su Supabase quando l'utente è autenticato.
// Gli ID locali (non UUID) vengono sostituiti con l'UUID generato da Supabase,
// aggiornando anche i riferimenti incrociati (lavoroId, fornitoreId, progettoId).

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isRemoteId = id => UUID_RE.test(String(id || ''));
const uuidOrNull = id => (isRemoteId(id) ? id : null);
const numOr0 = n => Number(n) || 0;

const ENTITIES = {
  progetti: {
    create: r => supabaseService.createProgetto(r),
    update: (id, r) => supabaseService.updateProgetto(id, r),
    remove: id => supabaseService.deleteProgetto(id),
    toRow: p => ({
      nome: p.nome, indirizzo: p.indirizzo || null, budget: numOr0(p.budget),
      data_inizio: p.dataInizio || null, data_fine: p.dataFine || null, note: p.note || null
    })
  },
  lavori: {
    create: r => supabaseService.createLavoro(r),
    update: (id, r) => supabaseService.updateLavoro(id, r),
    remove: id => supabaseService.deleteLavoro(id),
    toRow: l => ({
      progetto_id: l.progettoId, nome: l.nome, categoria: l.categoria, stato: l.stato,
      preventivo: numOr0(l.preventivo), avanzamento: numOr0(l.avanzamento),
      priorita: l.priorita || 'normale', note: l.note || null,
      data_inizio: l.dataInizio || null, data_fine: l.dataFine || null,
      fornitore_id: uuidOrNull(l.fornitoreId)
    })
  },
  spese: {
    create: r => supabaseService.createSpesa(r),
    update: (id, r) => supabaseService.updateSpesa(id, r),
    remove: id => supabaseService.deleteSpesa(id),
    toRow: s => ({
      progetto_id: s.progettoId, descrizione: s.descrizione, importo: numOr0(s.importo),
      categoria: s.categoria, data: s.data || null, lavoro_id: uuidOrNull(s.lavoroId),
      fornitore_id: uuidOrNull(s.fornitoreId), pagamento: s.pagamento,
      ricevuta: !!s.ricevuta, note: s.note || null
    })
  },
  fornitori: {
    create: r => supabaseService.createFornitore(r),
    update: (id, r) => supabaseService.updateFornitore(id, r),
    remove: id => supabaseService.deleteFornitore(id),
    toRow: f => ({
      nome: f.nome, tipo: f.tipo, tel: f.tel || null, email: f.email || null,
      piva: f.piva || null, rating: numOr0(f.rating), note: f.note || null
    })
  },
  scadenze: {
    create: r => supabaseService.createScadenza(r),
    update: (id, r) => supabaseService.updateScadenza(id, r),
    remove: id => supabaseService.deleteScadenza(id),
    toRow: s => ({
      progetto_id: s.progettoId, titolo: s.titolo, data: s.data || null,
      tipo: s.tipo, lavoro_id: uuidOrNull(s.lavoroId), note: s.note || null
    })
  }
};

// Riferimenti da aggiornare quando un ID locale diventa UUID
const REFERENCES = {
  progetti: [['lavori', 'progettoId'], ['spese', 'progettoId'], ['scadenze', 'progettoId']],
  lavori: [['spese', 'lavoroId'], ['scadenze', 'lavoroId']],
  fornitori: [['lavori', 'fornitoreId'], ['spese', 'fornitoreId']],
  spese: [],
  scadenze: []
};

const idAliases = new Map();   // idLocale -> UUID
const queues = new Map();      // coda per record, evita create duplicati
let syncListeners = [];

export function onSyncState(fn) { syncListeners.push(fn); }
let pendingOps = 0;
function notify(extra) { syncListeners.forEach(fn => { try { fn({ pending: pendingOps, ...extra }); } catch {} }); }

let cachedUser = { value: null, at: 0 };
async function getUserCached() {
  if (Date.now() - cachedUser.at < 30000) return cachedUser.value;
  const user = await supabaseService.getCurrentUser();
  cachedUser = { value: user, at: Date.now() };
  return user;
}
export function resetSyncUserCache() { cachedUser = { value: null, at: 0 }; }

function resolveId(id) {
  let cur = id;
  while (idAliases.has(cur)) cur = idAliases.get(cur);
  return cur;
}

function swapId(kind, oldId, newId) {
  const st = storageService.state;
  idAliases.set(oldId, newId);
  const rec = (st[kind] || []).find(x => x.id === oldId);
  if (rec) rec.id = newId;
  if (kind === 'progetti' && st.progettoAttivoId === oldId) st.progettoAttivoId = newId;
  REFERENCES[kind].forEach(([coll, field]) => {
    (st[coll] || []).forEach(r => { if (r[field] === oldId) r[field] = newId; });
  });
  storageService.saveData();
}

function enqueue(key, task) {
  const prev = queues.get(key) || Promise.resolve();
  pendingOps++; notify();
  const next = prev.then(task).catch(err => {
    console.warn('[sync]', err);
    notify({ error: err?.message || String(err) });
  }).finally(() => { pendingOps--; notify(); });
  queues.set(key, next);
  return next;
}

/** Crea o aggiorna su Supabase il record locale con questo id. */
export function syncUpsert(kind, id) {
  const cfg = ENTITIES[kind];
  if (!cfg || !id) return Promise.resolve();
  return enqueue(kind + ':' + id, async () => {
    const user = await getUserCached();
    if (!user) return;
    const curId = resolveId(id);
    const rec = (storageService.state[kind] || []).find(x => x.id === curId);
    if (!rec) return;
    // I figli possono essere sincronizzati solo se il progetto è già su Supabase
    if (rec.progettoId !== undefined && !isRemoteId(rec.progettoId)) return;
    const row = cfg.toRow(rec);
    if (isRemoteId(curId)) {
      const res = await cfg.update(curId, row);
      if (!res.success) throw new Error(res.error);
    } else {
      const res = await cfg.create(row);
      if (!res.success) throw new Error(res.error);
      if (res.data?.id) {
        swapId(kind, curId, res.data.id);
        window.renderAll?.();
      }
    }
  });
}

/** Elimina da Supabase un record (solo se ha già un UUID remoto). */
export function syncDelete(kind, id) {
  const cfg = ENTITIES[kind];
  if (!cfg || !id) return Promise.resolve();
  return enqueue(kind + ':' + id, async () => {
    const curId = resolveId(id);
    if (!isRemoteId(curId)) return;
    const user = await getUserCached();
    if (!user) return;
    const res = await cfg.remove(curId);
    if (!res.success) throw new Error(res.error);
  });
}

/** Carica sull'account i dati creati in modalità ospite. */
export async function pushLocalToSupabase() {
  const st = storageService.state;
  for (const f of [...(st.fornitori || [])]) await syncUpsert('fornitori', f.id);
  for (const p of [...(st.progetti || [])]) {
    await syncUpsert('progetti', p.id);
    const pid = resolveId(p.id);
    for (const l of st.lavori.filter(x => x.progettoId === pid)) await syncUpsert('lavori', l.id);
    for (const s of st.spese.filter(x => x.progettoId === pid)) await syncUpsert('spese', s.id);
    for (const s of st.scadenze.filter(x => x.progettoId === pid)) await syncUpsert('scadenze', s.id);
  }
}
