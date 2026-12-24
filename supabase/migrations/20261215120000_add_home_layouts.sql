-- Migration: add_home_layouts
--
-- Stores each user's Home layout: the order of Home's rows and of the cards
-- inside each row, and which of them are hidden. A user with no row sees the
-- app's default layout.

CREATE TABLE public.home_layouts (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    layout JSONB NOT NULL CHECK (
        jsonb_typeof(layout) = 'array' AND octet_length(layout::text) <= 8192),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.home_layouts IS
    'One user''s Home layout: row order, card order inside each row, and what they hid. Users without a row see the default layout.';
COMMENT ON COLUMN public.home_layouts.layout IS
    'Rows in display order, as [{"id": text, "hidden": bool, "cards": [{"id": text, "hidden": bool}]}]. The app ignores ids it does not know and adds rows and cards missing from the list with their default visibility. At most 8 KB.';
COMMENT ON COLUMN public.home_layouts.updated_at IS
    'When the layout was last saved. The set_home_layout_updated_at trigger keeps it current.';

CREATE FUNCTION public.set_home_layout_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.set_home_layout_updated_at() IS
    'Stamps home_layouts.updated_at on every update. Trigger function; no client role may call it.';

CREATE TRIGGER set_home_layout_updated_at
    BEFORE UPDATE ON public.home_layouts
    FOR EACH ROW EXECUTE FUNCTION public.set_home_layout_updated_at();

-- Supabase grants ALL on new public objects to anon and authenticated by
-- default.
REVOKE ALL ON public.home_layouts FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.set_home_layout_updated_at() FROM PUBLIC, anon, authenticated;
-- PostgREST upserts write every column in the payload, including user_id, on
-- conflict; the policies below keep that column fixed to the caller.
GRANT SELECT, INSERT (user_id, layout), UPDATE (user_id, layout) ON public.home_layouts TO authenticated;

ALTER TABLE public.home_layouts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own Home layout"
    ON public.home_layouts FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

CREATE POLICY "Users can save their own Home layout"
    ON public.home_layouts FOR INSERT TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY "Users can change their own Home layout"
    ON public.home_layouts FOR UPDATE TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));
