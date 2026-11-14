# Roadmap di miglioramento — RistrutturaApp

Roadmap operativa basata sull'architettura presente nel repository (app HTML/CSS con moduli ES, Supabase, Vercel e funzioni Gemini). Le priorità puntano prima al flusso impresa: creare un progetto, importare il computo, controllare spese e avanzamento, condividere aggiornamenti con il cliente.

## Quick wins — completati in questo intervento

- [x] Caricare XLSX e PDF solo quando l'utente importa quel formato, evitando di scaricare due librerie pesanti in ogni visita.
- [x] Limitare la cache offline del service worker agli asset statici; non memorizzare documenti HTML o risposte applicative che potrebbero contenere dati utente.
- [x] Versionare la cache del service worker per rimuovere le vecchie entry al prossimo aggiornamento.
- [x] Aggiungere contesto di progetto e area utente alla dashboard.
- [x] Dare alla dashboard desktop una gerarchia a due colonne e mantenere una lettura verticale compatta su mobile.
- [x] Rendere la navigazione cliente più diretta verso lavori, costi e documenti, nascondendo i comandi di gestione impresa e i grafici poco rilevanti.
- [x] Migliorare focus da tastiera, leggibilità dei progressi e rispetto della preferenza di movimento ridotto.

## Prossime 1–2 settimane — validazione e attrito

- [ ] Seguire con 5–8 imprese il percorso: primo accesso → nuovo progetto → import del computo → aggiornamento di costi/lavori → invito cliente.
- [ ] Registrare gli eventi essenziali e i punti di abbandono: `project_created`, `computo_imported`, `client_invited`, `weekly_update`; associare un identificativo pseudonimo, non dati del computo.
- [ ] Correggere le frizioni riscontrate nel percorso, con particolare attenzione a importazione e uso da smartphone.
- [ ] Aggiungere stati vuoti con una singola azione primaria e chiarire i passaggi necessari per arrivare al primo valore.
- [ ] Misurare caricamento iniziale e schermate principali su mobile prima di pianificare ulteriore ottimizzazione.

## Medio termine — prodotto core e affidabilità

- [ ] Definire una dashboard impresa con scostamenti di budget, lavori in ritardo e decisioni del cliente in attesa.
- [ ] Rendere il portale cliente focalizzato su avanzamento, documenti, spese condivise e approvazioni.
- [ ] Migliorare l'import del computo con mappatura colonne, anteprima, controlli dei totali e correzione prima del salvataggio.
- [ ] Verificare policy RLS, Storage e isolamento tra progetti con account distinti; documentare i risultati e le lacune da chiudere.
- [ ] Analizzare query Supabase reali e aggiungere indici soltanto per filtri e ordinamenti misurati.
- [ ] Introdurre monitoraggio degli errori e dei costi/consumi Gemini; mostrare errori recuperabili e permettere di riprovare senza perdere i dati inseriti.
- [ ] Rendere coerenti conferme, stati di caricamento, feedback di salvataggio e navigazione mobile.

## Lungo termine — ricavi e scala

- [ ] Validare con imprese pilota un piano SaaS per impresa con collaboratori e clienti invitati inclusi.
- [ ] Provare pricing e limiti per numero di progetti attivi prima di implementare abbonamenti e billing.
- [ ] Introdurre crediti o limiti espliciti per elaborazioni IA, dopo aver misurato costo medio per importazione.
- [ ] Valutare onboarding assistito come servizio e integrazioni contabili solo in presenza di richieste ripetute.
- [ ] Progettare code e processi asincroni per elaborazioni IA/file quando la durata o i volumi reali lo richiedono.
- [ ] Rivedere cache, paginazione e scaling a partire da traffico e dataset reali, mantenendo dati privati esclusi dalla cache CDN.

## Indicatori per decidere le priorità

- Tempo mediano dal signup al primo progetto con dati.
- Quota di imprese che importano un computo e invitano almeno un cliente.
- Quota di progetti con un aggiornamento nella settimana successiva.
- Errori e durata di importazioni e operazioni principali.
- Disponibilità a pagare dichiarata con un'offerta pilota concreta; costo IA medio per impresa attiva.

Non avviare un restyling completo, marketplace o architettura offline estesa finché osservazioni e misure non indicano che sbloccano adozione o ritorno d'uso.
