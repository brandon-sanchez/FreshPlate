-- Migration: add_kitchen_basic_groups
--
-- Turns kitchen basics into a list that a household organizes in groups and
-- ticks: each basic records whether it is on hand, which group it is in and
-- its place there. The app ticks a basic directly and saves every other
-- change through arrange_kitchen_basics.

CREATE TABLE public.kitchen_basic_groups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    household_id UUID NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (char_length(name) <= 40 AND public.food_name_key(name) <> ''),
    name_key TEXT GENERATED ALWAYS AS (public.food_name_key(name)) STORED,
    position INTEGER NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (household_id, id),
    UNIQUE (household_id, name_key) DEFERRABLE
);

COMMENT ON TABLE public.kitchen_basic_groups IS
    'One named group on a household''s list of kitchen basics, such as "Dried herbs". Deleting a group deletes the basics in it.';
COMMENT ON COLUMN public.kitchen_basic_groups.name IS
    'The group''s name as the household wrote it, at most 40 characters. The prepare_kitchen_basic trigger trims it and collapses inner whitespace on insert.';
COMMENT ON COLUMN public.kitchen_basic_groups.name_key IS
    'food_name_key(name), so "Herbs" and " herbs " are the same group within a household.';
COMMENT ON COLUMN public.kitchen_basic_groups.position IS
    'The group''s place on the household''s list, from 0.';

ALTER TABLE public.kitchen_basics
    ADD COLUMN on_hand BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN group_id UUID,
    ADD COLUMN position INTEGER NOT NULL DEFAULT 0,
    ADD FOREIGN KEY (household_id, group_id)
        REFERENCES public.kitchen_basic_groups (household_id, id) ON DELETE CASCADE,
    -- Postgres checks a deferrable constraint after the whole statement, and
    -- any other unique constraint row by row, which would refuse a name swap.
    DROP CONSTRAINT kitchen_basics_household_id_name_key_key,
    ADD CONSTRAINT kitchen_basics_household_id_name_key_key
        UNIQUE (household_id, name_key) DEFERRABLE;

COMMENT ON TABLE public.kitchen_basics IS
    'One seasoning or cooking staple on a household''s list, such as cumin or olive oil. While it is on hand, recipes may use it without it being in inventory. Cooking never deducts it.';
COMMENT ON COLUMN public.kitchen_basics.on_hand IS
    'Whether the household has the basic. limit_kitchen_basics caps how many it can have on hand.';
COMMENT ON COLUMN public.kitchen_basics.group_id IS
    'The group the basic is listed in, always one of the same household. NULL means it is in no group.';
COMMENT ON COLUMN public.kitchen_basics.position IS
    'The basic''s place in its group, from 0.';

ALTER TABLE public.households
    ADD COLUMN kitchen_basics_revision INTEGER NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.households.kitchen_basics_revision IS
    'How many times the household''s kitchen basics were rearranged. arrange_kitchen_basics refuses a save based on an older revision. Ticking a basic does not change it.';

CREATE OR REPLACE FUNCTION public.prepare_kitchen_basic()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    NEW.name := btrim(regexp_replace(NEW.name, '\s+', ' ', 'g'));
    RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.prepare_kitchen_basic() IS
    'Trims the name of a kitchen basic or group and collapses its inner whitespace. Trigger function; no client role may call it.';

CREATE TRIGGER prepare_kitchen_basic_group
    BEFORE INSERT ON public.kitchen_basic_groups
    FOR EACH ROW EXECUTE FUNCTION public.prepare_kitchen_basic();

CREATE FUNCTION public.limit_kitchen_basics()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_listed INTEGER;
    v_on_hand INTEGER;
BEGIN
    -- Under READ COMMITTED the count sees every tick committed before this
    -- lock was granted, so two phones can't both take the last place.
    PERFORM pg_advisory_xact_lock(hashtextextended('kitchen_basics:' || NEW.household_id, 0));
    SELECT count(*), count(*) FILTER (WHERE b.on_hand) INTO v_listed, v_on_hand
    FROM public.kitchen_basics b
    WHERE b.household_id = NEW.household_id;
    IF v_listed > 200 OR (NEW.on_hand AND v_on_hand > 30) THEN
        RAISE EXCEPTION 'KITCHEN_BASICS_FULL' USING ERRCODE = 'check_violation',
            HINT = 'A household lists at most 200 kitchen basics and has at most 30 on hand.';
    END IF;
    RETURN NULL;
END;
$$;

COMMENT ON FUNCTION public.limit_kitchen_basics() IS
    'Raises KITCHEN_BASICS_FULL when a household lists more than 200 kitchen basics or has more than 30 on hand. The on-hand limit keeps the recipe prompt, which names each one, small. Trigger function; no client role may call it.';

CREATE TRIGGER limit_kitchen_basics
    AFTER INSERT OR UPDATE OF on_hand ON public.kitchen_basics
    FOR EACH ROW EXECUTE FUNCTION public.limit_kitchen_basics();

CREATE FUNCTION public.arranged_kitchen_basic_groups(p_groups JSONB)
RETURNS TABLE (id UUID, name TEXT, "position" INTEGER)
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
    SELECT (g.value->>'id')::uuid, g.value->>'name', (g.ordinality - 1)::integer
    FROM jsonb_array_elements(p_groups) WITH ORDINALITY AS g
$$;

COMMENT ON FUNCTION public.arranged_kitchen_basic_groups(JSONB) IS
    'Returns the groups in an arrange_kitchen_basics payload, one row each, as written. Internal; no client role may call it.';

CREATE FUNCTION public.arranged_kitchen_basics(p_groups JSONB)
RETURNS TABLE (id UUID, group_id UUID, name TEXT, on_hand BOOLEAN, "position" INTEGER)
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
    SELECT (b.value->>'id')::uuid, (g.value->>'id')::uuid, b.value->>'name',
        (b.value->>'on_hand')::boolean, (b.ordinality - 1)::integer
    FROM jsonb_array_elements(p_groups) AS g,
        jsonb_array_elements(g.value->'basics') WITH ORDINALITY AS b
$$;

COMMENT ON FUNCTION public.arranged_kitchen_basics(JSONB) IS
    'Returns the basics in an arrange_kitchen_basics payload, one row each, as written. Internal; no client role may call it.';

CREATE FUNCTION public.arrange_kitchen_basics(
    p_household_id UUID, p_revision INTEGER, p_groups JSONB
) RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_groups INTEGER;
    v_basics INTEGER;
    v_valid BOOLEAN;
    v_distinct BOOLEAN;
    v_own_rows INTEGER;
    v_revision INTEGER;
BEGIN
    PERFORM public.require_household_member(p_household_id);

    BEGIN
        IF p_revision IS NULL OR jsonb_typeof(p_groups) IS DISTINCT FROM 'array' OR EXISTS (
            SELECT 1 FROM jsonb_array_elements(p_groups) g
            WHERE jsonb_typeof(g.value->'basics') IS DISTINCT FROM 'array'
        ) THEN
            v_valid := false;
        ELSE
            SELECT
                count(*) FILTER (WHERE entry.kind = 'group'),
                count(*) FILTER (WHERE entry.kind = 'basic'),
                count(*) = count(DISTINCT (entry.kind, entry.id)) AND count(*) = count(*) FILTER (
                    WHERE entry.id IS NOT NULL AND entry.on_hand IS NOT NULL
                        AND char_length(entry.name_key) BETWEEN 1 AND 40),
                count(*) = count(DISTINCT (entry.kind, entry.name_key))
            INTO v_groups, v_basics, v_valid, v_distinct
            FROM (
                SELECT 'group' AS kind, g.id, public.food_name_key(g.name) AS name_key,
                    true AS on_hand
                FROM public.arranged_kitchen_basic_groups(p_groups) g
                UNION ALL
                SELECT 'basic', b.id, public.food_name_key(b.name), b.on_hand
                FROM public.arranged_kitchen_basics(p_groups) b
            ) entry;
        END IF;
    EXCEPTION WHEN data_exception THEN
        v_valid := false;
    END;
    IF NOT v_valid THEN
        RAISE EXCEPTION 'KITCHEN_BASICS_INVALID' USING ERRCODE = '22023';
    ELSIF NOT v_distinct THEN
        RAISE EXCEPTION 'KITCHEN_BASICS_DUPLICATE' USING ERRCODE = '22023';
    ELSIF v_groups > 30 OR v_basics > 200 THEN
        RAISE EXCEPTION 'KITCHEN_BASICS_FULL' USING ERRCODE = 'check_violation',
            HINT = 'A household lists at most 200 kitchen basics in at most 30 groups.';
    END IF;

    UPDATE public.households h
    SET kitchen_basics_revision = h.kitchen_basics_revision + 1
    WHERE h.id = p_household_id AND h.kitchen_basics_revision = p_revision
    RETURNING h.kitchen_basics_revision INTO v_revision;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'KITCHEN_BASICS_CHANGED' USING ERRCODE = '55000';
    END IF;

    -- Postgres can recheck a deferrable unique name when a tick rewrites its
    -- row, so a tick can hold its row while it waits for a name saved here.
    -- Locking every row first means this save never waits for such a tick.
    PERFORM 1 FROM public.kitchen_basics b
    WHERE b.household_id = p_household_id
    ORDER BY b.id FOR UPDATE;

    SET CONSTRAINTS public.kitchen_basic_groups_household_id_name_key_key DEFERRED;

    INSERT INTO public.kitchen_basic_groups AS saved (id, household_id, name, position)
    SELECT g.id, p_household_id, g.name, g.position
    FROM public.arranged_kitchen_basic_groups(p_groups) g
    ON CONFLICT (id) DO UPDATE
    SET name = EXCLUDED.name, position = EXCLUDED.position
    WHERE saved.household_id = EXCLUDED.household_id;
    GET DIAGNOSTICS v_own_rows = ROW_COUNT;
    IF v_own_rows <> v_groups THEN
        RAISE EXCEPTION 'KITCHEN_BASICS_INVALID' USING ERRCODE = '22023';
    END IF;

    DELETE FROM public.kitchen_basics b
    WHERE b.household_id = p_household_id
      AND b.id NOT IN (SELECT kept.id FROM public.arranged_kitchen_basics(p_groups) kept);

    INSERT INTO public.kitchen_basics AS saved
        (id, household_id, group_id, name, on_hand, position)
    SELECT b.id, p_household_id, b.group_id, b.name, b.on_hand, b.position
    FROM public.arranged_kitchen_basics(p_groups) b
    ON CONFLICT (id) DO UPDATE
    SET group_id = EXCLUDED.group_id, name = EXCLUDED.name, position = EXCLUDED.position
    WHERE saved.household_id = EXCLUDED.household_id;
    GET DIAGNOSTICS v_own_rows = ROW_COUNT;
    IF v_own_rows <> v_basics THEN
        RAISE EXCEPTION 'KITCHEN_BASICS_INVALID' USING ERRCODE = '22023';
    END IF;

    DELETE FROM public.kitchen_basic_groups g
    WHERE g.household_id = p_household_id
      AND g.id NOT IN (SELECT kept.id FROM public.arranged_kitchen_basic_groups(p_groups) kept);

    SET CONSTRAINTS public.kitchen_basic_groups_household_id_name_key_key IMMEDIATE;
    RETURN v_revision;
END;
$$;

COMMENT ON FUNCTION public.arrange_kitchen_basics(UUID, INTEGER, JSONB) IS
$$Saves a household's whole list of kitchen basics and groups, and returns its new revision.

p_revision: the households.kitchen_basics_revision the list was read at.
p_groups: every group in order, each with its basics in order, as
[{"id": uuid, "name": text, "basics": [{"id": uuid, "name": text, "on_hand": bool}]}].
The caller makes the ids of new groups and basics. Groups and basics missing
from it are deleted. on_hand applies only to basics the save adds, so a save
never undoes a tick.

Saves everything or nothing. Errors, by message:
- KITCHEN_BASICS_CHANGED (55000): p_revision is not the current one. Reload the list first.
- KITCHEN_BASICS_FULL (23514): more than 30 groups, or more basics than limit_kitchen_basics allows.
- KITCHEN_BASICS_DUPLICATE (22023): two groups, or two basics, share a food_name_key.
- KITCHEN_BASICS_INVALID (22023): a missing or malformed field, a name that is not 1 to 40 characters, a repeated id, or an id from another household.
- 28000 or 42501: the caller is signed out or is not a member of the household.

SECURITY DEFINER, because clients have no write access to groups or the
revision. Members of the household may call it.$$;

REVOKE ALL ON public.kitchen_basic_groups FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.limit_kitchen_basics(),
    public.arranged_kitchen_basic_groups(JSONB), public.arranged_kitchen_basics(JSONB),
    public.arrange_kitchen_basics(UUID, INTEGER, JSONB) FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.kitchen_basic_groups TO authenticated;
GRANT UPDATE (on_hand) ON public.kitchen_basics TO authenticated;
GRANT EXECUTE ON FUNCTION public.arrange_kitchen_basics(UUID, INTEGER, JSONB) TO authenticated;

-- A table-wide grant covers every column, and a column can't be excluded from
-- it, so keeping clients from writing the revision takes a list of the
-- columns they may write.
REVOKE INSERT, UPDATE ON public.households FROM anon, authenticated;
GRANT SELECT,
    INSERT (id, name, created_by, created_at, updated_at),
    UPDATE (id, name, created_by, created_at, updated_at)
    ON public.households TO authenticated;

ALTER TABLE public.kitchen_basic_groups ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own households" ON public.households;
DROP POLICY IF EXISTS "Household members can view their household" ON public.households;
CREATE POLICY "Household members can view their household"
    ON public.households FOR SELECT TO authenticated
    USING (id IN (
        SELECT hm.household_id FROM public.household_members hm
        WHERE hm.user_id = (SELECT auth.uid())));

CREATE POLICY "Household members can view kitchen basic groups"
    ON public.kitchen_basic_groups FOR SELECT TO authenticated
    USING (household_id IN (
        SELECT hm.household_id FROM public.household_members hm
        WHERE hm.user_id = (SELECT auth.uid())));

CREATE POLICY "Household members can tick kitchen basics"
    ON public.kitchen_basics FOR UPDATE TO authenticated
    USING (household_id IN (
        SELECT hm.household_id FROM public.household_members hm
        WHERE hm.user_id = (SELECT auth.uid())))
    WITH CHECK (household_id IN (
        SELECT hm.household_id FROM public.household_members hm
        WHERE hm.user_id = (SELECT auth.uid())));
