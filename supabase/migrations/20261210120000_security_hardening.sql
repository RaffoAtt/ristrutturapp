-- =====================================================================
-- RistrutturaApp — Hardening di sicurezza (dicembre 2026)
-- Esegui nel SQL Editor di Supabase DOPO SUPABASE_SCHEMA_RUOLI.sql.
-- IDEMPOTENTE: può essere rieseguito senza errori.
--
-- Chiude queste falle:
--  1. Tabella invitations leggibile da chiunque (anche anonimo): era possibile
--     elencare tutti i token e "rubare" gli inviti dei clienti.
--  2. process_invitation() accettava un user_id arbitrario: chiunque poteva
--     trasformare l'account di un altro utente in "cliente".
--  3. Un utente poteva modificare il proprio profilo impostando role='client'
--     e linked_project_id = progetto altrui, ottenendo l'accesso in lettura.
--  4. Il cliente poteva modificare qualsiasi colonna dei lavori (importi,
--     note, date), non solo approvare o chiedere modifiche.
--  5. Bucket "documenti" pubblico: chi conosceva il percorso scaricava il file.
--  6. Funzioni SECURITY DEFINER senza search_path fisso.
-- Aggiunge inoltre indici sulle chiavi esterne usate dalle policy RLS.
-- =====================================================================

-- ─────────────────────────────────────────────
-- 0. Funzioni di supporto per le policy (evitano ricorsione RLS)
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.is_project_owner(p_project_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.progetti
    WHERE id = p_project_id AND user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_project_client(p_project_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE user_id = auth.uid() AND role = 'client' AND linked_project_id = p_project_id
  );
$$;

REVOKE ALL ON FUNCTION public.is_project_owner(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_project_client(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_project_owner(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_project_client(UUID) TO authenticated;

-- ─────────────────────────────────────────────
-- 1. INVITI: niente più lettura pubblica, validazione via RPC
-- ─────────────────────────────────────────────
DROP POLICY IF EXISTS "Lettura pubblica inviti per validazione" ON public.invitations;
REVOKE SELECT ON public.invitations FROM anon;
REVOKE SELECT ON public.progetti FROM anon;

-- Restituisce solo i dati necessari alla schermata di registrazione,
-- e solo a chi conosce già il token (64 caratteri esadecimali casuali).
CREATE OR REPLACE FUNCTION public.get_invitation(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  inv RECORD;
BEGIN
  IF p_token IS NULL OR length(p_token) < 32 THEN
    RETURN NULL;
  END IF;

  SELECT i.id, i.project_id, i.display_name, i.expires_at, p.nome AS progetto_nome
    INTO inv
  FROM public.invitations i
  LEFT JOIN public.progetti p ON p.id = i.project_id
  WHERE i.token = p_token AND i.used_at IS NULL AND i.expires_at > now();

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'id', inv.id,
    'project_id', inv.project_id,
    'display_name', inv.display_name,
    'expires_at', inv.expires_at,
    'progetti', jsonb_build_object('nome', inv.progetto_nome)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_invitation(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_invitation(TEXT) TO anon, authenticated;

-- ─────────────────────────────────────────────
-- 2. PROFILI: ruolo e collegamenti modificabili solo dal sistema
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.guard_profile_changes()
RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  -- Le funzioni di sistema (trigger di signup, process_invitation) e il
  -- service_role possono modificare tutto.
  IF current_setting('app.profile_guard_bypass', true) = 'on'
     OR auth.role() = 'service_role'
     OR auth.uid() IS NULL AND current_user IN ('postgres', 'supabase_admin') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.role := 'admin';
    NEW.admin_id := NULL;
    NEW.linked_project_id := NULL;
    RETURN NEW;
  END IF;

  IF NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.role IS DISTINCT FROM OLD.role
     OR NEW.admin_id IS DISTINCT FROM OLD.admin_id THEN
    RAISE EXCEPTION 'Non è consentito modificare ruolo o amministratore del profilo'
      USING ERRCODE = '42501';
  END IF;

  -- L'admin può spostare un proprio cliente solo su un proprio progetto.
  IF NEW.linked_project_id IS DISTINCT FROM OLD.linked_project_id THEN
    IF NOT (auth.uid() = OLD.admin_id
            AND (NEW.linked_project_id IS NULL OR public.is_project_owner(NEW.linked_project_id))) THEN
      RAISE EXCEPTION 'Non è consentito modificare il progetto collegato'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_guard ON public.profiles;
CREATE TRIGGER profiles_guard
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_changes();

-- ─────────────────────────────────────────────
-- 3. INVITI: elaborazione sicura
-- ─────────────────────────────────────────────
-- Logica comune: collega l'utente al progetto dell'invito.
CREATE OR REPLACE FUNCTION public._apply_invitation(p_token TEXT, p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  invite RECORD;
  prof RECORD;
BEGIN
  SELECT * INTO invite
  FROM public.invitations
  WHERE token = p_token
  FOR UPDATE;

  -- Già applicato a questo stesso utente (es. dal trigger di registrazione):
  -- rispondi con successo, così l'app non mostra un falso errore.
  IF FOUND AND invite.used_at IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.profiles
    WHERE user_id = p_user_id AND role = 'client'
      AND admin_id = invite.admin_id AND linked_project_id = invite.project_id
  ) THEN
    RETURN jsonb_build_object('success', true, 'project_id', invite.project_id);
  END IF;

  IF NOT FOUND OR invite.used_at IS NOT NULL OR invite.expires_at <= now() THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invito non valido o scaduto');
  END IF;

  SELECT * INTO prof FROM public.profiles WHERE user_id = p_user_id;

  -- Un'impresa (admin) con progetti propri non viene mai convertita in cliente.
  IF FOUND AND prof.role = 'admin'
     AND EXISTS (SELECT 1 FROM public.progetti WHERE user_id = p_user_id) THEN
    RETURN jsonb_build_object('success', false,
      'error', 'Questo account è già un account impresa con progetti propri');
  END IF;

  PERFORM set_config('app.profile_guard_bypass', 'on', true);

  INSERT INTO public.profiles (user_id, role, admin_id, linked_project_id, display_name)
  VALUES (p_user_id, 'client', invite.admin_id, invite.project_id, COALESCE(invite.display_name, ''))
  ON CONFLICT (user_id) DO UPDATE SET
    role = 'client',
    admin_id = invite.admin_id,
    linked_project_id = invite.project_id,
    display_name = CASE WHEN invite.display_name <> '' THEN invite.display_name
                        ELSE public.profiles.display_name END;

  PERFORM set_config('app.profile_guard_bypass', 'off', true);

  UPDATE public.invitations SET used_at = now() WHERE id = invite.id;

  RETURN jsonb_build_object('success', true, 'project_id', invite.project_id);
END;
$$;

REVOKE ALL ON FUNCTION public._apply_invitation(TEXT, UUID) FROM PUBLIC, anon, authenticated;

-- RPC pubblica. Usa SEMPRE l'utente della sessione; p_user_id resta nella
-- firma solo per compatibilità con le versioni precedenti dell'app ed è
-- accettato senza sessione esclusivamente per un account appena creato
-- (registrazione con conferma email, quando non c'è ancora una sessione).
CREATE OR REPLACE FUNCTION public.process_invitation(p_token TEXT, p_user_id UUID DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  target UUID := auth.uid();
BEGIN
  IF target IS NULL THEN
    IF p_user_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM auth.users
      WHERE id = p_user_id
        AND created_at > now() - interval '15 minutes'
        AND last_sign_in_at IS NULL
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'Accedi per accettare l''invito');
    END IF;
    target := p_user_id;
  END IF;

  RETURN public._apply_invitation(p_token, target);
END;
$$;

REVOKE ALL ON FUNCTION public.process_invitation(TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.process_invitation(TEXT, UUID) TO anon, authenticated;

-- Il trigger di registrazione applica l'invito passato nei metadati
-- (options.data.invite_token in supabase.auth.signUp).
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_token TEXT := NEW.raw_user_meta_data->>'invite_token';
BEGIN
  PERFORM set_config('app.profile_guard_bypass', 'on', true);
  INSERT INTO public.profiles (user_id, role, display_name)
  VALUES (NEW.id, 'admin', COALESCE(NEW.raw_user_meta_data->>'display_name', ''))
  ON CONFLICT (user_id) DO NOTHING;
  PERFORM set_config('app.profile_guard_bypass', 'off', true);

  IF v_token IS NOT NULL AND v_token <> '' THEN
    PERFORM public._apply_invitation(v_token, NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ─────────────────────────────────────────────
-- 4. LAVORI: il cliente può solo approvare o chiedere modifiche
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.guard_client_lavori_update()
RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR public.is_project_owner(OLD.progetto_id) THEN
    RETURN NEW;
  END IF;

  -- Utente non proprietario (cliente): consentito solo il cambio di stato
  -- da "in attesa di approvazione" ad approvato / modifica richiesta.
  IF NEW.stato NOT IN ('approvato_cliente', 'modifica_richiesta')
     OR OLD.stato NOT IN ('attesa_approvazione', 'approvato_cliente', 'modifica_richiesta')
     OR (to_jsonb(NEW) - 'stato' - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'stato' - 'updated_at') THEN
    RAISE EXCEPTION 'Il cliente può solo approvare un lavoro o richiederne la modifica'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS lavori_client_guard ON public.lavori;
CREATE TRIGGER lavori_client_guard
  BEFORE UPDATE ON public.lavori
  FOR EACH ROW EXECUTE FUNCTION public.guard_client_lavori_update();

DROP POLICY IF EXISTS "Client aggiorna stato lavori per approvazione" ON public.lavori;
CREATE POLICY "Client aggiorna stato lavori per approvazione" ON public.lavori
  FOR UPDATE
  USING (public.is_project_client(progetto_id))
  WITH CHECK (public.is_project_client(progetto_id));

-- Le policy "FOR ALL" dell'admin non avevano WITH CHECK esplicito: lo rendiamo
-- esplicito perché un admin non possa spostare righe su progetti altrui.
DROP POLICY IF EXISTS "Admin accesso completo ai lavori" ON public.lavori;
CREATE POLICY "Admin accesso completo ai lavori" ON public.lavori
  FOR ALL USING (public.is_project_owner(progetto_id))
  WITH CHECK (public.is_project_owner(progetto_id));

DROP POLICY IF EXISTS "Admin accesso completo alle spese" ON public.spese;
CREATE POLICY "Admin accesso completo alle spese" ON public.spese
  FOR ALL USING (public.is_project_owner(progetto_id))
  WITH CHECK (public.is_project_owner(progetto_id));

DROP POLICY IF EXISTS "Admin accesso completo alle scadenze" ON public.scadenze;
CREATE POLICY "Admin accesso completo alle scadenze" ON public.scadenze
  FOR ALL USING (public.is_project_owner(progetto_id))
  WITH CHECK (public.is_project_owner(progetto_id));

DROP POLICY IF EXISTS "Admin gestisce documenti dei propri progetti" ON public.documenti;
CREATE POLICY "Admin gestisce documenti dei propri progetti" ON public.documenti
  FOR ALL USING (public.is_project_owner(progetto_id))
  WITH CHECK (public.is_project_owner(progetto_id));

DROP POLICY IF EXISTS "Admin gestisce i propri inviti" ON public.invitations;
CREATE POLICY "Admin gestisce i propri inviti" ON public.invitations
  FOR ALL USING (auth.uid() = admin_id)
  WITH CHECK (auth.uid() = admin_id AND public.is_project_owner(project_id));

-- Le note del cliente possono riguardare solo lavori del suo progetto.
DROP POLICY IF EXISTS "Utenti gestiscono le proprie note" ON public.note_cliente;
CREATE POLICY "Utenti gestiscono le proprie note" ON public.note_cliente
  FOR ALL USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id AND EXISTS (
      SELECT 1 FROM public.lavori l
      WHERE l.id = lavoro_id
        AND (public.is_project_client(l.progetto_id) OR public.is_project_owner(l.progetto_id))
    )
  );

-- ─────────────────────────────────────────────
-- 5. STORAGE: bucket documenti privato, accesso per progetto
--    Percorso file: <progetto_id>/<timestamp>_<nome>
-- ─────────────────────────────────────────────
INSERT INTO storage.buckets (id, name, public)
VALUES ('documenti', 'documenti', false)
ON CONFLICT (id) DO UPDATE SET public = false;

CREATE OR REPLACE FUNCTION public.storage_project_id(p_name TEXT)
RETURNS UUID
LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
BEGIN
  RETURN split_part(p_name, '/', 1)::uuid;
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$$;

DROP POLICY IF EXISTS "Documenti: admin gestisce i file dei propri progetti" ON storage.objects;
CREATE POLICY "Documenti: admin gestisce i file dei propri progetti" ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'documenti' AND public.is_project_owner(public.storage_project_id(name)))
  WITH CHECK (bucket_id = 'documenti' AND public.is_project_owner(public.storage_project_id(name)));

DROP POLICY IF EXISTS "Documenti: cliente legge i file visibili" ON storage.objects;
CREATE POLICY "Documenti: cliente legge i file visibili" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'documenti'
    AND public.is_project_client(public.storage_project_id(name))
    AND EXISTS (
      SELECT 1 FROM public.documenti d
      WHERE d.storage_path = storage.objects.name AND d.visibile_cliente = true
    )
  );

-- ─────────────────────────────────────────────
-- 6. INDICI per le colonne usate da RLS e join
-- ─────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_profiles_admin_id        ON public.profiles (admin_id);
CREATE INDEX IF NOT EXISTS idx_profiles_linked_project  ON public.profiles (linked_project_id);
CREATE INDEX IF NOT EXISTS idx_progetti_user_id         ON public.progetti (user_id);
CREATE INDEX IF NOT EXISTS idx_lavori_progetto_id       ON public.lavori (progetto_id);
CREATE INDEX IF NOT EXISTS idx_spese_progetto_id        ON public.spese (progetto_id);
CREATE INDEX IF NOT EXISTS idx_scadenze_progetto_id     ON public.scadenze (progetto_id);
CREATE INDEX IF NOT EXISTS idx_fornitori_user_id        ON public.fornitori (user_id);
CREATE INDEX IF NOT EXISTS idx_documenti_progetto_id    ON public.documenti (progetto_id);
CREATE INDEX IF NOT EXISTS idx_documenti_storage_path   ON public.documenti (storage_path);
CREATE INDEX IF NOT EXISTS idx_note_cliente_lavoro_id   ON public.note_cliente (lavoro_id);
CREATE INDEX IF NOT EXISTS idx_invitations_admin_id     ON public.invitations (admin_id);
CREATE INDEX IF NOT EXISTS idx_invitations_project_id   ON public.invitations (project_id);

-- ─────────────────────────────────────────────
-- 7. updated_at automatico
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS progetti_touch ON public.progetti;
CREATE TRIGGER progetti_touch BEFORE UPDATE ON public.progetti
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS lavori_touch ON public.lavori;
CREATE TRIGGER lavori_touch BEFORE UPDATE ON public.lavori
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
