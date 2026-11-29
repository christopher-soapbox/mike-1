-- Soapbox fork: chats.external_ref, a caller's own key for a conversation (a Slack thread), and the unique partial index that
-- makes get-or-create safe under a race (POST /chat/create, modules/chat/chat.crud.ts createChat). The live Soapbox database got
-- this column by hand with the fork's d6eb14d7 (2026-08-22, no migration file), so this is idempotent: it adds nothing that exists.
alter table public.chats add column if not exists external_ref text;
create unique index if not exists chats_user_external_ref_unique
  on public.chats (user_id, external_ref)
  where external_ref is not null;
