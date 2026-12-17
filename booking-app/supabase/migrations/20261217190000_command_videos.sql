-- Independent of the six tables replaced by Donna's board sync.
create table public.cc_videos (
  owner_email text not null,
  video_id text not null check (video_id ~ '^[a-zA-Z0-9_-]{11}$'),
  title text not null check (length(title) between 1 and 300),
  summary text not null default '' check (length(summary) <= 12000),
  transcript text check (length(btrim(transcript)) between 1 and 500000),
  ready boolean generated always as (transcript is not null) stored,
  created_at timestamptz not null default now(),
  primary key (owner_email, video_id)
);
create index cc_videos_by_date on public.cc_videos (owner_email, created_at desc, video_id);
alter table public.cc_videos enable row level security;
revoke all on public.cc_videos from public, anon, authenticated, service_role;
grant select, insert, update (title, summary, transcript) on public.cc_videos to service_role;
