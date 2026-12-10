// ===== VERCEL SERVERLESS FUNCTION =====
// Proxy per Gemini API - la chiave è nelle Environment Variables di Vercel.
//
// Il proxy accetta solo richieste dal sito stesso: senza questi controlli
// chiunque potrebbe usare la chiave (e il credito) dell'account da un altro sito.
//   ALLOWED_ORIGINS         (facoltativa) domini extra ammessi, separati da virgola
//                           es. "https://www.ristruttura.app,https://ristruttura.app"
//   GEMINI_ALLOWED_MODELS   (facoltativa) modelli ammessi, separati da virgola
//   GEMINI_FALLBACK_MODELS  (facoltativa) modelli da provare, in ordine, se quello
//                           richiesto è sovraccarico (503/429) o non esiste più (404)

const MAX_PROMPT_CHARS = 20000;   // il client invia al massimo ~16.000 caratteri
const MODEL_RE = /^gemini-[a-z0-9.\-]{1,40}$/i;
const DEFAULT_FALLBACKS = ['gemini-3.6-flash', 'gemini-3.5-flash-lite'];
const RETRY_STATUSES = [404, 429, 503];

// Limite di frequenza per IP (best effort: vale per ogni istanza della funzione).
// Evita che uno script consumi in pochi minuti il credito Gemini dell'account.
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX = Number(process.env.GEMINI_RATE_LIMIT_PER_MIN) || 12;
const hits = new Map();
function rateLimited(req) {
  const ip = String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim();
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter(t => now - t < RATE_WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > RATE_MAX;
}

function allowedOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return null; // richiesta non da browser: nessun header CORS
  const extra = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  let host = '';
  try { host = new URL(origin).host; } catch { return false; }
  const sameHost = host === req.headers.host || host === req.headers['x-forwarded-host'];
  const vercelPreview = process.env.VERCEL_URL && host === process.env.VERCEL_URL;
  return sameHost || vercelPreview || extra.includes(origin) ? origin : false;
}

module.exports = async function handler(req, res) {
  const origin = allowedOrigin(req);
  if (origin === false) return res.status(403).json({ error: 'Origine non autorizzata' });
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (rateLimited(req)) {
    res.setHeader('Retry-After', '60');
    return res.status(429).json({ error: 'Troppe richieste: riprova tra un minuto' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'GEMINI_API_KEY non configurata su Vercel > Settings > Environment Variables' });
  }

  try {
    const { model, prompt } = req.body || {};
    if (!model || !prompt) {
      return res.status(400).json({ error: 'Parametri mancanti: model e prompt richiesti' });
    }
    const allowedModels = (process.env.GEMINI_ALLOWED_MODELS || '').split(',').map(s => s.trim()).filter(Boolean);
    if (typeof model !== 'string' || !MODEL_RE.test(model) || (allowedModels.length && !allowedModels.includes(model))) {
      return res.status(400).json({ error: 'Modello non consentito' });
    }
    if (typeof prompt !== 'string' || prompt.length > MAX_PROMPT_CHARS) {
      return res.status(413).json({ error: 'Testo troppo lungo: massimo ' + MAX_PROMPT_CHARS + ' caratteri' });
    }

    const fallbacks = (process.env.GEMINI_FALLBACK_MODELS || '').split(',').map(s => s.trim()).filter(Boolean);
    const candidates = [...new Set([model, ...(fallbacks.length ? fallbacks : DEFAULT_FALLBACKS)])]
      .filter(m => MODEL_RE.test(m));

    // Prova il modello richiesto; se Google è sovraccarico o il modello è stato
    // ritirato, passa al successivo. Le risposte 503/429 arrivano in pochi istanti.
    let status = 502, data = { error: { message: 'Nessun modello disponibile' } };
    for (const m of candidates) {
      // Endpoint Gemini generateContent — chiave passata come query param
      // (più compatibile rispetto all'header x-goog-api-key in alcuni ambienti)
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
      });
      status = response.status;
      data = await response.json().catch(() => ({}));
      if (!RETRY_STATUSES.includes(status)) {
        res.setHeader('X-Gemini-Model', m);
        break;
      }
      console.warn(`gemini proxy: ${m} ha risposto ${status}, provo il modello successivo`);
    }
    return res.status(status).json(data);
  } catch (err) {
    console.error('gemini proxy:', err);
    return res.status(500).json({ error: 'Errore nella chiamata al servizio AI' });
  }
};
