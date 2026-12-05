-- Version 10: QR posters.
--
-- Moderators and admins can turn an exported sheet into a QR poster: the image is
-- stored and the QR code printed on it leads to it, at /p/<token>, for anyone with
-- the code and without an account. It shows this one image and never the tree.
-- Admins see every QR poster on the admin page and can open its settings as a
-- template or delete it. A poster never changes, so a printed code always shows
-- what was printed; it stays when its tree is deleted.
--
-- Run the whole file once in the Supabase SQL editor, together with deploying the
-- app version that needs database version 10.

begin;

do $$
begin
  if to_regclass('public.app_meta') is null
     or (select value from public.app_meta where key = 'schema_version') is distinct from '9' then
    raise exception 'This script needs database version 9.';
  end if;
end
$$;

create table public.posters (
  -- Secret of the link in the QR code (128 random bits). Kept in plain text: it only
  -- shows the image, and admins need it to show the code again.
  token text primary key check (token ~ '^[A-Za-z0-9_-]{22}$'),
  tree_id uuid references public.trees (id) on delete set null,
  title text not null,
  -- Export settings (content, style, details, paper, texts), to open it as a template
  settings jsonb not null,
  width integer not null,
  height integer not null,
  bytes integer not null,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index posters_created on public.posters (created_at desc);

alter table public.posters enable row level security;
revoke all on table public.posters from anon, authenticated;

update public.app_meta set value = '10' where key = 'schema_version';

-- Let the API (PostgREST) see the new table right away
notify pgrst, 'reload schema';

commit;

select 'Migrated to version 10.' as result;
