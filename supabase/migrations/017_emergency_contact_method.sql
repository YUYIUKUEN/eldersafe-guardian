-- Professor feedback: emergency help can call police/999 or the family
-- emergency contact, similar to the Care-on-Call / 平安鐘 model.

alter table public.emergencies
  add column if not exists contact_method text not null default 'police';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'emergencies_contact_method_check'
  ) then
    alter table public.emergencies
      add constraint emergencies_contact_method_check
      check (contact_method in ('police', 'family'));
  end if;
end $$;

-- Keep transcripts bounded for storage and display.
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'help_requests_transcript_length_check'
  ) then
    alter table public.help_requests
      add constraint help_requests_transcript_length_check
      check (transcript is null or char_length(transcript) <= 2000);
  end if;
end $$;
