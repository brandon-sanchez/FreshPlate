"""Every public table, view and client-callable function carries a COMMENT ON."""

from __future__ import annotations

import pytest

from tests.pg_support import DSN, MIGRATIONS, disposable_database

pytestmark = pytest.mark.skipif(not DSN, reason="Requires disposable local PostgreSQL")

_HOSTED_STAND_INS = """
  ALTER TABLE public.households ALTER COLUMN id SET DEFAULT gen_random_uuid();
  CREATE SCHEMA extensions;
  CREATE SCHEMA storage;
  CREATE TABLE storage.buckets(
    id text PRIMARY KEY, name text, public boolean,
    file_size_limit bigint, allowed_mime_types text[]
  );
"""


@pytest.fixture(scope="module")
def database():
    for db in disposable_database(()):
        db.run(_HOSTED_STAND_INS)
        for migration in sorted(MIGRATIONS.glob("*.sql")):
            db.run(migration.read_text())
        yield db


def test_every_public_table_and_view_has_a_comment(database):
    missing = database.run("""
        SELECT c.relname FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm')
          AND obj_description(c.oid, 'pg_class') IS NULL
        ORDER BY 1;
    """)

    assert missing.split() == []


def test_every_function_authenticated_can_call_has_a_comment(database):
    missing = database.run("""
        SELECT p.oid::regprocedure FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
          AND obj_description(p.oid, 'pg_proc') IS NULL
          AND NOT EXISTS (
            SELECT FROM pg_depend d
            WHERE d.objid = p.oid AND d.deptype = 'e'
          )
        ORDER BY 1;
    """)

    assert missing.splitlines() == []
