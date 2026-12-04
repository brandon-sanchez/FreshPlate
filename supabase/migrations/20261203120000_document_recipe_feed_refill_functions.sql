-- Corrects the lease comment in claim_recipe_feed_refill, which still named the
-- API's former 35-second cap, and documents the refill claim, finalize and
-- release RPCs.

CREATE OR REPLACE FUNCTION public.claim_recipe_feed_refill(
    p_user_id UUID, p_session_id UUID, p_expected_generation_runs INTEGER,
    p_claim_id UUID
) RETURNS SETOF public.recipe_feed_sessions
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    v_session public.recipe_feed_sessions;
BEGIN
    IF p_claim_id IS NULL THEN
        RAISE EXCEPTION 'A refill claim is required' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO v_session FROM public.recipe_feed_sessions
    WHERE id = p_session_id AND user_id = p_user_id AND expires_at > now()
    FOR UPDATE;
    IF NOT FOUND THEN
        RETURN;
    END IF;
    -- Active owners keep their reservation, including the sixth run. Retrying
    -- a claim never reserves another run, and stale snapshots cannot claim one.
    IF v_session.refill_claim_expires_at > now()
        OR v_session.generation_runs <> p_expected_generation_runs THEN
        RETURN NEXT v_session;
        RETURN;
    END IF;
    IF NOT v_session.has_more OR v_session.generation_runs >= 6
        OR jsonb_array_length(v_session.usable_items) = 0 THEN
        UPDATE public.recipe_feed_sessions
        SET has_more = false, refill_claim_id = NULL, refill_claim_expires_at = NULL
        WHERE id = p_session_id RETURNING * INTO v_session;
    ELSE
        -- Reserve the run before contacting the provider. A failed or abandoned
        -- request consumes its reservation. The 45-second lease outlives the
        -- API's refill budget (recipe_feed_page_budget_seconds, which
        -- backend/app/core/config.py holds under 45 s), so a refill can
        -- finalize before its claim expires.
        UPDATE public.recipe_feed_sessions
        SET generation_runs = generation_runs + 1,
            refill_claim_id = p_claim_id,
            refill_claim_expires_at = now() + interval '45 seconds'
        WHERE id = p_session_id RETURNING * INTO v_session;
    END IF;
    RETURN NEXT v_session;
END;
$$;

COMMENT ON FUNCTION public.claim_recipe_feed_refill(UUID, UUID, INTEGER, UUID) IS
    'Reserves one generation run for a recipe feed refill and leases it to p_claim_id for 45 seconds.

p_expected_generation_runs is the session''s generation_runs as the caller read it; a mismatch means another request already advanced the session. Returns the session row: holding p_claim_id when the claim succeeded, unchanged when another live claim or a mismatch blocks it, or with has_more false and no claim when the feed has already ended, has used all 6 runs or has no usable foods. Returns no row when the session does not exist, belongs to another user or has expired. Raises 22023 when p_claim_id is NULL. SECURITY INVOKER; only the backend''s service role may execute it.';

COMMENT ON FUNCTION public.finalize_recipe_feed_refill(UUID, UUID, UUID, JSONB, TEXT[], INTEGER) IS
    'Appends a refill''s recipes to a recipe feed session and releases its claim, in one transaction.

p_recipes is a JSON array of at most 5 recipes, each with a recipe_id; they take the positions after the session''s existing candidates. p_exclude_titles replaces the session''s exclude list, and p_retrieval_cursor advances its retrieval position. Returns the updated session row, whose has_more turns false when the refill adds no recipes or the session has used all 6 runs. Retrying with a p_claim_id that already finalized changes nothing and returns the session. Returns no row when the session does not exist, belongs to another user or has expired. Raises 40001 when p_claim_id is NULL, no longer holds the claim or its lease has expired. Raises 22023 when p_recipes is not an array or holds more than 5, when p_exclude_titles or p_retrieval_cursor is NULL, or when p_retrieval_cursor moves backward or past the retrieved recipes. SECURITY INVOKER; only the backend''s service role may execute it.';

COMMENT ON FUNCTION public.release_recipe_feed_refill(UUID, UUID, UUID) IS
    'Ends a recipe feed refill claim that failed, so a later request can claim the next run.

Clears the claim only while p_claim_id still holds it. The failed run stays counted, so has_more turns false once the session has used all 6 runs. Returns the updated session row, or no row when the session does not exist, belongs to another user, has expired or no longer holds p_claim_id. SECURITY INVOKER; only the backend''s service role may execute it.';
