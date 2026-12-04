// ===== COSTANTI E MAPPATURE =====

export const catIcons = {
  'Muratura': '🧱',
  'Impianti Elettrici': '⚡',
  'Impianti Idraulici': '🔧',
  'Pavimenti e Rivestimenti': '🪵',
  'Serramenti': '🪟',
  'Pittura e Intonaci': '🎨',
  'Strutture': '🏗️',
  'Coperture': '🏠',
  'Altro': '📦'
};

export const catColors = {
  'Muratura': '#B8622B',
  'Impianti Elettrici': '#D19A00',
  'Impianti Idraulici': '#2F6FB3',
  'Pavimenti e Rivestimenti': '#3C8A5F',
  'Serramenti': '#3E8C99',
  'Pittura e Intonaci': '#8A5DA8',
  'Strutture': '#B23A33',
  'Coperture': '#9A6B3F',
  'Altro': '#7D8783'
};

export const spesaIcons = {
  'Materiali': '🧱',
  'Manodopera': '👷',
  'Noleggio': '🚜',
  'Progettazione': '📐',
  'Permessi': '📋',
  'Altro': '📦'
};

// Colori pieni per i grafici; le versioni tenui servono per lo sfondo delle icone
export const spesaHex = {
  'Materiali': '#C27A1A',
  'Manodopera': '#1F4E8C',
  'Noleggio': '#3C8A5F',
  'Progettazione': '#7A5BA6',
  'Permessi': '#B23A33',
  'Altro': '#7D8783'
};

export const spesaColors = Object.fromEntries(Object.entries(spesaHex).map(([k, v]) => [k, v + '24']));

export const statoLabel = {
  da_fare: 'Da fare',
  in_corso: 'In corso',
  completato: 'Completato',
  sospeso: 'Sospeso',
  attesa_approvazione: 'Approvazione richiesta',
  approvato_cliente: 'Approvato dal cliente',
  modifica_richiesta: 'Modifica richiesta'
};

export const sectionTitles = {
  dashboard: 'Panoramica',
  lavori: 'Lavori',
  spese: 'Spese',
  computo: 'Computo Metrico',
  fornitori: 'Fornitori',
  scadenze: 'Scadenze',
  documenti: 'Documenti',
  impostazioni: 'Impostazioni',
  contatti: 'Contatti'
};

export const tipoScadenzaIcons = {
  lavoro: '🔨',
  pagamento: '💰',
  consegna: '📦',
  collaudo: '🔍',
  pratica: '📋',
  altro: '📌'
};
