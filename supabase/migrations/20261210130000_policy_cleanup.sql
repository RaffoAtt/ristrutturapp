-- =====================================================================
-- RistrutturaApp — Pulizia e ottimizzazione delle policy RLS (dicembre 2026)
-- Da eseguire DOPO 20261210120000_security_hardening.sql. IDEMPOTENTE.
--
-- Il database di produzione conteneva policy duplicate di versioni precedenti
-- (users_own_*, "Users can ... their own progetti", "Aggiornamento profilo
-- proprio") equivalenti a quelle principali. Le policy permissive si sommano,
-- quindi venivano valutate tutte a ogni query.
-- Questa migrazione:
--  - rimuove TUTTE le policy delle tabelle dell'app e ricrea un insieme unico,
--    una policy per tabella e operazione, riservato agli utenti autenticati;
--  - calcola l'utente e i progetti accessibili una sola volta per query
--    (initplan) invece che per ogni riga;
--  - impedisce di chiamare handle_new_user() come RPC;
--  - aggiunge gli indici mancanti sulle chiavi esterne.
-- Le regole di accesso restano le stesse.
-- =====================================================================

-- ─────────────────────────────────────────────
-- Funzioni di supporto (SECURITY DEFINER: niente ricorsione RLS)
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.my_project_ids()
RETURNS SETOF UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM public.progetti WHERE user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.my_client_project_id()
RETURNS UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT linked_project_id FROM public.profiles
  WHERE user_id = auth.uid() AND role = 'client'
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.my_project_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_client_project_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_project_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_client_project_id() TO authenticated;

-- La funzione del trigger di registrazione non deve essere un endpoint RPC.
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- ─────────────────────────────────────────────
-- Rimuove tutte le policy esistenti sulle tabelle dell'app
-- ─────────────────────────────────────────────
DO $$
DECLARE pol RECORD;
BEGIN
  FOR pol IN
    SELECT policyname, tablename FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('profiles','progetti','lavori','spese','scadenze',
                        'fornitori','documenti','note_cliente','invitations')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, pol.tablename);
  END LOOP;
END $$;

-- ─────────────────────────────────────────────
-- PROFILES (ruolo e collegamenti protetti dal trigger profiles_guard)
-- ─────────────────────────────────────────────
CREATE POLICY profiles_select ON public.profiles FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR admin_id = (SELECT auth.uid()));
CREATE POLICY profiles_insert ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY profiles_update ON public.profiles FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()) OR admin_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()) OR admin_id = (SELECT auth.uid()));

-- ─────────────────────────────────────────────
-- PROGETTI: il proprietario gestisce, il cliente legge il progetto collegato
-- ─────────────────────────────────────────────
CREATE POLICY progetti_select ON public.progetti FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR id = (SELECT public.my_client_project_id()));
CREATE POLICY progetti_insert ON public.progetti FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY progetti_update ON public.progetti FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY progetti_delete ON public.progetti FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- ─────────────────────────────────────────────
-- LAVORI: il cliente legge e aggiorna lo stato (limiti nel trigger lavori_client_guard)
-- ─────────────────────────────────────────────
CREATE POLICY lavori_select ON public.lavori FOR SELECT TO authenticated
  USING (progetto_id IN (SELECT public.my_project_ids())
         OR progetto_id = (SELECT public.my_client_project_id()));
CREATE POLICY lavori_insert ON public.lavori FOR INSERT TO authenticated
  WITH CHECK (progetto_id IN (SELECT public.my_project_ids()));
CREATE POLICY lavori_update ON public.lavori FOR UPDATE TO authenticated
  USING (progetto_id IN (SELECT public.my_project_ids())
         OR progetto_id = (SELECT public.my_client_project_id()))
  WITH CHECK (progetto_id IN (SELECT public.my_project_ids())
         OR progetto_id = (SELECT public.my_client_project_id()));
CREATE POLICY lavori_delete ON public.lavori FOR DELETE TO authenticated
  USING (progetto_id IN (SELECT public.my_project_ids()));

-- ─────────────────────────────────────────────
-- SPESE e SCADENZE: il cliente legge, il proprietario gestisce
-- ─────────────────────────────────────────────
CREATE POLICY spese_select ON public.spese FOR SELECT TO authenticated
  USING (progetto_id IN (SELECT public.my_project_ids())
         OR progetto_id = (SELECT public.my_client_project_id()));
CREATE POLICY spese_insert ON public.spese FOR INSERT TO authenticated
  WITH CHECK (progetto_id IN (SELECT public.my_project_ids()));
CREATE POLICY spese_update ON public.spese FOR UPDATE TO authenticated
  USING (progetto_id IN (SELECT public.my_project_ids()))
  WITH CHECK (progetto_id IN (SELECT public.my_project_ids()));
CREATE POLICY spese_delete ON public.spese FOR DELETE TO authenticated
  USING (progetto_id IN (SELECT public.my_project_ids()));

CREATE POLICY scadenze_select ON public.scadenze FOR SELECT TO authenticated
  USING (progetto_id IN (SELECT public.my_project_ids())
         OR progetto_id = (SELECT public.my_client_project_id()));
CREATE POLICY scadenze_insert ON public.scadenze FOR INSERT TO authenticated
  WITH CHECK (progetto_id IN (SELECT public.my_project_ids()));
CREATE POLICY scadenze_update ON public.scadenze FOR UPDATE TO authenticated
  USING (progetto_id IN (SELECT public.my_project_ids()))
  WITH CHECK (progetto_id IN (SELECT public.my_project_ids()));
CREATE POLICY scadenze_delete ON public.scadenze FOR DELETE TO authenticated
  USING (progetto_id IN (SELECT public.my_project_ids()));

-- ─────────────────────────────────────────────
-- FORNITORI: rubrica privata dell'impresa
-- ─────────────────────────────────────────────
CREATE POLICY fornitori_all ON public.fornitori FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

-- ─────────────────────────────────────────────
-- DOCUMENTI: il cliente vede solo quelli marcati visibili
-- ─────────────────────────────────────────────
CREATE POLICY documenti_select ON public.documenti FOR SELECT TO authenticated
  USING (progetto_id IN (SELECT public.my_project_ids())
         OR (visibile_cliente = true AND progetto_id = (SELECT public.my_client_project_id())));
CREATE POLICY documenti_insert ON public.documenti FOR INSERT TO authenticated
  WITH CHECK (progetto_id IN (SELECT public.my_project_ids()));
CREATE POLICY documenti_update ON public.documenti FOR UPDATE TO authenticated
  USING (progetto_id IN (SELECT public.my_project_ids()))
  WITH CHECK (progetto_id IN (SELECT public.my_project_ids()));
CREATE POLICY documenti_delete ON public.documenti FOR DELETE TO authenticated
  USING (progetto_id IN (SELECT public.my_project_ids()));

-- ─────────────────────────────────────────────
-- NOTE DEL CLIENTE: l'autore le gestisce, l'impresa le legge
-- ─────────────────────────────────────────────
CREATE POLICY note_cliente_select ON public.note_cliente FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid())
         OR lavoro_id IN (SELECT l.id FROM public.lavori l
                          WHERE l.progetto_id IN (SELECT public.my_project_ids())));
CREATE POLICY note_cliente_insert ON public.note_cliente FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid())
              AND lavoro_id IN (SELECT l.id FROM public.lavori l
                                WHERE l.progetto_id IN (SELECT public.my_project_ids())
                                   OR l.progetto_id = (SELECT public.my_client_project_id())));
CREATE POLICY note_cliente_update ON public.note_cliente FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY note_cliente_delete ON public.note_cliente FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- ─────────────────────────────────────────────
-- INVITI: solo l'impresa, solo per i propri progetti
-- (la validazione del link passa da get_invitation)
-- ─────────────────────────────────────────────
CREATE POLICY invitations_all ON public.invitations FOR ALL TO authenticated
  USING (admin_id = (SELECT auth.uid()))
  WITH CHECK (admin_id = (SELECT auth.uid()) AND project_id IN (SELECT public.my_project_ids()));

-- ─────────────────────────────────────────────
-- Indici mancanti sulle chiavi esterne
-- ─────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_note_cliente_user_id ON public.note_cliente (user_id);
CREATE INDEX IF NOT EXISTS idx_scadenze_lavoro_id   ON public.scadenze (lavoro_id);
CREATE INDEX IF NOT EXISTS idx_spese_lavoro_id      ON public.spese (lavoro_id);
