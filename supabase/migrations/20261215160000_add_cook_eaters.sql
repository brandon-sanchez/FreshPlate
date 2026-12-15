-- Migration: add_cook_eaters
--
-- Records who ate each cook: household members with their servings, and
-- guests as one servings count on the cook event. Guests count toward the
-- cook's servings but are never a person's or the household's, so calorie
-- totals read members' shares from cook_eater_shares, which has no guest rows.

ALTER TABLE public.cook_events
    ADD COLUMN guest_servings NUMERIC NOT NULL DEFAULT 0
        CONSTRAINT cook_events_guest_servings_range CHECK (
            guest_servings BETWEEN 0 AND 99 AND guest_servings = round(guest_servings, 2));

COMMENT ON COLUMN public.cook_events.guest_servings IS
$$Servings eaten by people outside the household ("Other(s)"), 0 to 99 with
at most two decimals. They count toward the cook's total servings and never toward any
person's or the household's numbers.$$;

CREATE TABLE public.cook_event_eaters (
    cook_event_id UUID NOT NULL REFERENCES public.cook_events(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    servings NUMERIC NOT NULL CONSTRAINT cook_event_eaters_servings_range CHECK (
        servings BETWEEN 0.01 AND 99 AND servings = round(servings, 2)),
    PRIMARY KEY (cook_event_id, user_id)
);

CREATE INDEX idx_cook_event_eaters_user ON public.cook_event_eaters(user_id);

COMMENT ON TABLE public.cook_event_eaters IS
$$One household member who ate a cook, and how many servings, 0.01 to 99 with at most two decimals.

A new cook event starts with its cook eating one serving. Members change the
list only through set_cook_eaters.$$;

ALTER TABLE public.cook_event_eaters ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Household members can view cook eaters"
    ON public.cook_event_eaters FOR SELECT TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.cook_events e
        JOIN public.household_members hm ON hm.household_id = e.household_id
        WHERE e.id = cook_event_eaters.cook_event_id
          AND hm.user_id = auth.uid()
    ));

-- Supabase grants ALL on public tables to anon and authenticated.
REVOKE ALL ON public.cook_event_eaters FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.cook_event_eaters TO authenticated;

CREATE FUNCTION public.add_cook_as_eater()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    INSERT INTO public.cook_event_eaters(cook_event_id, user_id, servings)
    VALUES (NEW.id, NEW.user_id, 1);
    RETURN NULL;
END;
$$;

COMMENT ON FUNCTION public.add_cook_as_eater() IS
    'Records a new cook event''s cook as eating one serving. Trigger function; no client role may call it.';

REVOKE ALL ON FUNCTION public.add_cook_as_eater() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER add_cook_as_eater
    AFTER INSERT ON public.cook_events
    FOR EACH ROW EXECUTE FUNCTION public.add_cook_as_eater();

INSERT INTO public.cook_event_eaters(cook_event_id, user_id, servings)
SELECT id, user_id, 1 FROM public.cook_events;

CREATE FUNCTION public.set_cook_eaters(
    p_cook_event_id UUID,
    p_members JSONB,
    p_guest_servings NUMERIC
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_household_id UUID;
    v_member JSONB;
    v_position BIGINT;
    v_user_ids UUID[] := ARRAY[]::UUID[];
    v_servings NUMERIC[] := ARRAY[]::NUMERIC[];
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
    END IF;
    -- The row lock serializes two phones answering for the same cook, so the
    -- list one of them writes is never mixed with the other's.
    SELECT household_id INTO v_household_id FROM public.cook_events
    WHERE id = p_cook_event_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'COOK_EVENT_NOT_FOUND' USING ERRCODE = '22023';
    END IF;
    PERFORM public.require_household_member(v_household_id);

    IF jsonb_typeof(p_members) IS DISTINCT FROM 'array'
        OR p_guest_servings IS NULL
        OR NOT (p_guest_servings BETWEEN 0 AND 99)
        OR p_guest_servings <> round(p_guest_servings, 2) THEN
        RAISE EXCEPTION 'Invalid eaters' USING ERRCODE = '22023';
    END IF;

    -- JSON numbers are always finite, so requiring the number type keeps
    -- NaN and Infinity, which only arrive as strings, out of servings.
    FOR v_member, v_position IN SELECT value, ordinality
        FROM jsonb_array_elements(p_members) WITH ORDINALITY LOOP
        IF jsonb_typeof(v_member) IS DISTINCT FROM 'object'
            OR jsonb_typeof(v_member->'user_id') IS DISTINCT FROM 'string'
            OR jsonb_typeof(v_member->'servings') IS DISTINCT FROM 'number'
            OR NOT ((v_member->>'servings')::NUMERIC BETWEEN 0.01 AND 99)
            OR (v_member->>'servings')::NUMERIC
                <> round((v_member->>'servings')::NUMERIC, 2) THEN
            RAISE EXCEPTION 'Invalid eaters' USING ERRCODE = '22023',
                DETAIL = format('Member %s', v_position);
        END IF;
        IF (v_member->>'user_id')::UUID = ANY(v_user_ids) THEN
            RAISE EXCEPTION 'Invalid eaters' USING ERRCODE = '22023',
                DETAIL = format('Member %s is listed twice', v_position);
        END IF;
        IF NOT EXISTS (
            SELECT 1 FROM public.household_members hm
            WHERE hm.household_id = v_household_id
              AND hm.user_id = (v_member->>'user_id')::UUID) THEN
            RAISE EXCEPTION 'EATER_NOT_MEMBER' USING ERRCODE = '22023',
                DETAIL = format('Member %s is not in this household', v_position);
        END IF;
        v_user_ids := v_user_ids || (v_member->>'user_id')::UUID;
        v_servings := v_servings || (v_member->>'servings')::NUMERIC;
    END LOOP;

    IF cardinality(v_user_ids) = 0 AND p_guest_servings = 0 THEN
        RAISE EXCEPTION 'Invalid eaters' USING ERRCODE = '22023',
            DETAIL = 'Someone must have eaten';
    END IF;

    DELETE FROM public.cook_event_eaters WHERE cook_event_id = p_cook_event_id;
    INSERT INTO public.cook_event_eaters(cook_event_id, user_id, servings)
    SELECT p_cook_event_id, u, s FROM unnest(v_user_ids, v_servings) AS t(u, s);
    UPDATE public.cook_events SET guest_servings = p_guest_servings
    WHERE id = p_cook_event_id;

    RETURN jsonb_build_object(
        'cook_event_id', p_cook_event_id,
        'members', coalesce((
            SELECT jsonb_agg(jsonb_build_object('user_id', u, 'servings', s) ORDER BY n)
            FROM unnest(v_user_ids, v_servings) WITH ORDINALITY AS t(u, s, n)), '[]'::jsonb),
        'guest_servings', p_guest_servings);
END;
$$;

COMMENT ON FUNCTION public.set_cook_eaters(UUID, JSONB, NUMERIC) IS
$$Replaces who ate a cook: household members with their servings, and the guests' servings.

p_cook_event_id: the cook. p_members: an array of {user_id, servings}, each a
member of the cook's household listed once, servings 0.01 to 99 with at most two decimals; it
may be empty when only guests ate. p_guest_servings: servings eaten by people
outside the household, 0 to 99 with at most two decimals. Repeating a call stores the same
list. Returns {cook_event_id, members, guest_servings}.

Errors: 28000 when signed out; 42501 when the caller is not a member of the
cook's household; 22P02 for an id that is not a UUID; 22023 for
COOK_EVENT_NOT_FOUND, EATER_NOT_MEMBER, a member listed twice, servings out of
range or with more than two decimals, or no member and no guest servings.

SECURITY DEFINER, because members have no direct writes to cook_event_eaters
or cook_events. Callable by authenticated household members.$$;

REVOKE ALL ON FUNCTION public.set_cook_eaters(UUID, JSONB, NUMERIC)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_cook_eaters(UUID, JSONB, NUMERIC) TO authenticated;

-- security_invoker applies the caller's row-level security on cook_events and
-- cook_event_eaters, so members see shares of their own households' cooks only.
CREATE VIEW public.cook_eater_shares WITH (security_invoker = true) AS
SELECT
    e.id AS cook_event_id,
    e.household_id,
    e.cooked_at,
    ce.user_id,
    ce.servings,
    ce.servings / (totals.member_servings + e.guest_servings) AS share
FROM public.cook_event_eaters ce
JOIN public.cook_events e ON e.id = ce.cook_event_id
JOIN LATERAL (
    SELECT sum(other.servings) AS member_servings
    FROM public.cook_event_eaters other
    WHERE other.cook_event_id = e.id
) totals ON true;

COMMENT ON VIEW public.cook_eater_shares IS
$$One household member's share of a cook: their servings over the cook's total servings, guests included.

A person's number for a cook is share times the cook's figure, and the
household's is the sum of its members' shares. Guests have no row, so they
never count toward a person or the household.$$;

REVOKE ALL ON public.cook_eater_shares FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.cook_eater_shares TO authenticated;
