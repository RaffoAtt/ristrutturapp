# Roadmap di miglioramento — RistrutturaApp

Roadmap operativa per un prodotto self-service già online (HTML/CSS con moduli ES, Supabase, Vercel e funzioni Gemini). L'obiettivo commerciale è arrivare a €500/mese netti senza vendite o configurazioni su misura per singola impresa. La strategia iniziale è attrarre traffico con strumenti e guide gratuiti sulla ristrutturazione, valutando annunci solo sulle pagine pubbliche.

## Quick wins — completati in questo intervento

- [x] Caricare XLSX e PDF solo quando l'utente importa quel formato, evitando di scaricare due librerie pesanti in ogni visita.
- [x] Limitare la cache offline del service worker agli asset statici; non memorizzare documenti HTML o risposte applicative che potrebbero contenere dati utente.
- [x] Versionare la cache del service worker per rimuovere le vecchie entry al prossimo aggiornamento.
- [x] Aggiungere contesto di progetto e area utente alla dashboard.
- [x] Dare alla dashboard desktop una gerarchia a due colonne e mantenere una lettura verticale compatta su mobile.
- [x] Rendere la navigazione cliente più diretta verso lavori, costi e documenti, nascondendo i comandi di gestione impresa e i grafici poco rilevanti.
- [x] Migliorare focus da tastiera, leggibilità dei progressi e rispetto della preferenza di movimento ridotto.
- [x] Aggiungere un calcolatore pubblico del budget, mobile-first, senza registrazione e senza invio o salvataggio dei valori.
- [x] Sostituire i richiami alla versione personalizzata con un posizionamento self-service e un accesso diretto alla risorsa gratuita.

## Prossime 1–2 settimane — misurare interesse e completare le basi

- [ ] Pubblicare una pagina editoriale utile per ciascuna esigenza ricorrente: preventivo, imprevisti, computo e confronto preventivi. Ogni pagina deve dare indicazioni originali e collegarsi allo strumento o all'app.
- [ ] Controllare Search Console: indicizzazione, query, impressioni, clic e pagine escluse; correggere canonical e metadati solo con evidenza.
- [ ] Osservare il percorso dal calcolatore all'app e il percorso impresa: primo accesso → progetto → computo/spese → invito cliente. Raccogliere feedback con un canale semplice.
- [ ] Stabilire un quadro di base mensile: visitatori organici, pagine viste, ritorni, signup, progetti creati e completamento del calcolatore. Non raccogliere importi o dati del computo nelle analytics.
- [ ] Completare le pagine legali e privacy per sito, strumenti, analytics e futura pubblicità; identificare una CMP certificata Google idonea al traffico SEE prima di attivare annunci personalizzati.
- [ ] Verificare accesso reale da smartphone e chiarezza di calcoli, errori e stati vuoti.

## Medio termine — contenuti e prodotto self-service

- [ ] Ampliare il calcolatore con link interni contestuali e creare una piccola libreria di guide basate su domande reali, con autorialità e fonti chiare.
- [ ] Migliorare il primo avvio: esempio facoltativo, import computo guidata, demo dei dati senza account e invito cliente dopo il primo valore.
- [ ] Migliorare l'import del computo con mappatura colonne, anteprima, verifica totali e correzione prima del salvataggio.
- [ ] Verificare policy RLS, Storage e isolamento tra progetti con account distinti; documentare le lacune da chiudere.
- [ ] Rendere solidi gli stati di caricamento, i feedback di salvataggio, gli errori recuperabili e l'uso mobile.
- [ ] Solo dopo approvazione AdSense: provare Auto ads o pochi posizionamenti manuali esclusivamente sulle pagine pubbliche informative; escludere login, dashboard, computi, documenti e portale cliente.
- [ ] Valutare le pagine per entrate pubblicitarie e comportamento (RPM, pagine/visita, ritorni), rimuovendo posizionamenti che peggiorino la lettura o l'uso.

## Lungo termine — raggiungere €500/mese netti e scalare con criterio

- [ ] Calcolare il target sulla base dei ricavi effettivi, dei costi ricorrenti e della fiscalità: le entrate pubblicitarie lorde non equivalgono a €500 netti.
- [ ] Come ordine di grandezza, con un RPM pagina ipotetico di €2 / €5 / €10 servirebbero circa 250.000 / 100.000 / 50.000 pagine monetizzate al mese per €500 lordi. Sono scenari matematici, non una previsione: il RPM reale va misurato in AdSense e cambia per contenuto, paese, stagione e inventario.
- [ ] Aumentare traffico organico e ritorni con contenuti utili, collegamenti interni e distribuzione; rivedere il modello se le visite necessarie non sono raggiungibili.
- [ ] Mantenere il gestionale utile e senza pubblicità invasiva; considerare ricavi complementari self-service solo dopo aver osservato uso e domanda, senza personalizzazioni ad hoc.
- [ ] Aggiungere cache, paginazione, indici e processi asincroni solo quando metriche di traffico, query e tempi lo giustificano; tenere i dati privati fuori dalla cache CDN.

## Indicatori per decidere le priorità

- Traffico organico, impressioni/clic Search Console e pagine effettivamente monetizzate.
- RPM pagina, entrate stimate e quota di visitatori di ritorno.
- Completamento del calcolatore e passaggio alla registrazione/app.
- Tempo mediano dal signup al primo progetto; importazioni completate e inviti cliente.
- Costi mensili di hosting, strumenti, IA e fiscalità da sottrarre al ricavo lordo.

La pubblicità da sola richiede volumi consistenti: con l'attuale traffico non si può assumere né promettere un raggiungimento rapido dei €500 netti. Prima si verifica l'idoneità del sito e si costruisce traffico qualificato; poi si decide se il rendimento reale giustifica la strategia.

## Intervento dicembre 2026 — affidabilità, sicurezza e nuova grafica

- [x] Sincronizzazione completa con Supabase: lavori, spese, fornitori, scadenze e impostazioni del progetto vengono creati, modificati ed eliminati anche online (prima solo i progetti venivano salvati e le altre modifiche andavano perse al login successivo). Gli ID locali vengono sostituiti con gli UUID remoti aggiornando i riferimenti incrociati.
- [x] I dati creati in modalità ospite vengono caricati sull'account al primo accesso, se l'account è vuoto.
- [x] `escHtml` non eseguiva alcun escape: corretto (protezione da HTML/script nei nomi inseriti dagli utenti). Rimossi gli `onclick` che incorporavano testi liberi (nomi di file, link, gruppi computo).
- [x] Proxy `/api/gemini` limitato al dominio del sito, ai soli modelli Gemini e a testi di dimensione ragionevole.
- [x] Nuovo design system "Cantiere" (Archivo, calce/grafite/blu progetto/giallo segnaletica), icone SVG, budget su carta da progetto con barra a tacche e strisce di pericolo oltre il budget.
- [x] UX: primo avvio guidato, stati vuoti con azione, validazione dei campi, finestre chiudibili con Esc o tocco sullo sfondo, conferme con testo specifico, indicatore di salvataggio online, trascinamento del computo, selezione voci con totale.
- [x] Date interpretate in ora locale (niente slittamento di un giorno), importi con separatore delle migliaia, scadenze in panoramica ordinate per urgenza.
- [x] Rimossi i file duplicati non usati alla radice del progetto; icone PWA ottimizzate (192/512 px) nel manifest.

Da verificare dopo il deploy: su Vercel, se il sito risponde anche da un dominio diverso da quello della richiesta, aggiungerlo in `ALLOWED_ORIGINS`.
