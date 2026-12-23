-- =====================================================================
--  프라임에셋 227본부 OO지사 · 보험 정보 커뮤니티
--  supabase/schema.sql   —  Supabase SQL Editor에 통째로 붙여 실행하세요.
--
--  계정 구조 (총 6개)
--    ① admin          1명  사이트 최고 관리자(사용자 본인)
--                          · 모든 글/대외비/지점설정/설계사 관리 권한
--                          · 고객 화면 '상담 설계사' 배너에는 노출하지 않음
--                            (show_in_banner = false)
--    ② branch_manager 1명  지사장 — 배너 노출(골드 카드)
--    ③ agent          4명  설계사 — 배너 노출
--
--  권한 요약
--    · 비로그인(anon)  : 공개글(is_private = false)만 SELECT, 설정 읽기
--    · 직원(authenticated + profiles 등록) : 공개글 + 대외비글 SELECT,
--                        글 INSERT, 본인 글 UPDATE/DELETE
--    · 지사장/관리자    : 지점 전체 글 UPDATE/DELETE, branch_settings·profiles 관리
--    · 관리자(admin)    : 위 전부 + 설계사 계정 관리(역할 지정은 SQL Editor에서)
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. 확장
-- ---------------------------------------------------------------------
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. profiles — 직원 계정 6개 (auth.users 와 1:1)
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id              uuid primary key references auth.users (id) on delete cascade,
  name            text        not null,
  role            text        not null default 'agent'
                    check (role in ('admin', 'branch_manager', 'agent')),
  title           text        not null default '',        -- 예: '지사장 · 지점 총괄'
  specialty       text        not null default '',        -- 한 줄 전문분야
  phone           text        not null default '010-0000-0000',
  open_chat_url   text        not null default '',
  show_in_banner  boolean     not null default true,      -- 고객 화면 상담 배너 노출 여부
  sort_order      integer     not null default 100,       -- 배너 정렬(0=관리자, 1=지사장 …)
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

comment on table  public.profiles is '지점 직원 계정(관리자 1 + 지사장 1 + 설계사 4). auth.users 와 1:1.';
comment on column public.profiles.role is 'admin = 사이트 최고 관리자 / branch_manager = 지사장 / agent = 설계사';
comment on column public.profiles.show_in_banner is 'false 이면 고객 화면 상담 배너에 노출되지 않음(관리자 기본값)';

-- ---------------------------------------------------------------------
-- 2. branch_settings — 지점 정보 1행 (지사장·관리자가 화면에서 수정)
-- ---------------------------------------------------------------------
create table if not exists public.branch_settings (
  id             integer primary key default 1 check (id = 1),
  org_name       text not null default '프라임에셋 227본부',
  branch_name    text not null default 'OO지사',
  tagline        text not null default '보험 정보 커뮤니티',
  address        text not null default 'OO지사 (주소 확정 후 표기)',
  hours          text not null default '평일 09:30 – 18:00',
  saturday       text not null default '예약 상담만 운영',
  note_title     text not null default '12월 지점 상담 시간',
  note_body      text not null default '평일 09:30 – 18:00 · 토요일 예약 상담',
  consults_count text not null default '1,240',   -- 히어로 '올해 상담 연결'
  reply_minutes  text not null default '12',      -- 히어로 '평균 회신 시간'
  notice         text not null default '',
  updated_at     timestamptz not null default now()
);

insert into public.branch_settings (id) values (1) on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- 3. posts — 게시글 (공개 / 🔒 대외비)
-- ---------------------------------------------------------------------
create table if not exists public.posts (
  id           uuid primary key default gen_random_uuid(),
  author_id    uuid references public.profiles (id) on delete set null,
  title        text        not null check (char_length(title) between 1 and 120),
  category     text        not null default '실손·보상'
                 check (category in ('실손·보상', '진단·수술', '자동차·운전자', '약관·제도', '지점 소식')),
  summary      text        not null default '',
  body         text        not null default '',
  is_private   boolean     not null default false,   -- 🔒 직원 전용(대외비)
  youtube_url  text        not null default '',
  drive_url    text        not null default '',
  image_url    text        not null default '',
  views        integer     not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

comment on column public.posts.is_private is 'true = 로그인한 지점 직원만 열람(대외비). 방문자 목록·검색에서 제외.';

create index if not exists posts_created_idx  on public.posts (created_at desc);
create index if not exists posts_category_idx on public.posts (category);
create index if not exists posts_private_idx  on public.posts (is_private);
create index if not exists posts_views_idx    on public.posts (views desc);

-- ---------------------------------------------------------------------
-- 4. 권한 판별 함수 (security definer — RLS 재귀 방지)
-- ---------------------------------------------------------------------
create or replace function public.current_role_name()
returns text language sql stable security definer set search_path = public as $$
  select p.role from public.profiles p where p.id = auth.uid()
$$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid())
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
$$;

-- 지사장 또는 관리자
create or replace function public.is_manager()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role in ('admin', 'branch_manager')
  )
$$;

-- ---------------------------------------------------------------------
-- 5. 새 계정 → profiles 자동 생성
--    · 새로 가입한 계정은 항상 role = 'agent' 로 들어갑니다(권한 상승 방지).
--    · 지사장·관리자 지정은 아래 6-3의 update 문으로 직접 바꿔 주세요.
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name, role, title, specialty, phone, open_chat_url, show_in_banner, sort_order)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'name', ''), split_part(new.email, '@', 1)),
    'agent',
    coalesce(new.raw_user_meta_data ->> 'title', ''),
    coalesce(new.raw_user_meta_data ->> 'specialty', ''),
    coalesce(new.raw_user_meta_data ->> 'phone', '010-0000-0000'),
    coalesce(new.raw_user_meta_data ->> 'open_chat_url', ''),
    true,
    100
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 본인이 자기 역할(role)·배너 노출을 임의로 바꾸지 못하게 막습니다.
create or replace function public.guard_profile_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then           -- service_role / SQL Editor 작업은 그대로 허용
    return new;
  end if;
  if not public.is_manager() then
    new.role           := old.role;
    new.show_in_banner := old.show_in_banner;
    new.sort_order     := old.sort_order;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists guard_profile_update_trg on public.profiles;
create trigger guard_profile_update_trg
  before update on public.profiles
  for each row execute function public.guard_profile_update();

-- ---------------------------------------------------------------------
-- 6. RLS 활성화 + 정책
-- ---------------------------------------------------------------------
alter table public.profiles        enable row level security;
alter table public.posts           enable row level security;
alter table public.branch_settings enable row level security;

-- 6-1. profiles ---------------------------------------------------------
drop policy if exists "profiles_select_self_or_manager" on public.profiles;
create policy "profiles_select_self_or_manager"
  on public.profiles for select
  to authenticated
  using (id = auth.uid() or public.is_manager());

drop policy if exists "profiles_insert_manager" on public.profiles;
create policy "profiles_insert_manager"
  on public.profiles for insert
  to authenticated
  with check (public.is_manager());

drop policy if exists "profiles_update_self_or_manager" on public.profiles;
create policy "profiles_update_self_or_manager"
  on public.profiles for update
  to authenticated
  using (id = auth.uid() or public.is_manager())
  with check (id = auth.uid() or public.is_manager());

drop policy if exists "profiles_delete_manager" on public.profiles;
create policy "profiles_delete_manager"
  on public.profiles for delete
  to authenticated
  using (public.is_manager());

-- 6-2. posts ------------------------------------------------------------
-- 읽기: 공개글은 누구나 / 대외비글은 등록된 직원만
drop policy if exists "posts_select_public_or_staff" on public.posts;
create policy "posts_select_public_or_staff"
  on public.posts for select
  to anon, authenticated
  using (is_private = false or public.is_staff());

-- 글쓰기: 등록된 직원만, 작성자는 본인
drop policy if exists "posts_insert_staff" on public.posts;
create policy "posts_insert_staff"
  on public.posts for insert
  to authenticated
  with check (public.is_staff() and author_id = auth.uid());

-- 수정: 본인 글 또는 지사장/관리자
drop policy if exists "posts_update_own_or_manager" on public.posts;
create policy "posts_update_own_or_manager"
  on public.posts for update
  to authenticated
  using (public.is_manager() or author_id = auth.uid())
  with check (public.is_manager() or author_id = auth.uid());

-- 삭제: 본인 글 또는 지사장/관리자
drop policy if exists "posts_delete_own_or_manager" on public.posts;
create policy "posts_delete_own_or_manager"
  on public.posts for delete
  to authenticated
  using (public.is_manager() or author_id = auth.uid());

-- 6-3. branch_settings --------------------------------------------------
-- 읽기: 지점 정보는 고객 화면에 그대로 보이므로 공개
drop policy if exists "settings_select_public" on public.branch_settings;
create policy "settings_select_public"
  on public.branch_settings for select
  to anon, authenticated
  using (true);

-- 쓰기: 지사장 / 관리자만
drop policy if exists "settings_insert_manager" on public.branch_settings;
create policy "settings_insert_manager"
  on public.branch_settings for insert
  to authenticated
  with check (public.is_manager());

drop policy if exists "settings_update_manager" on public.branch_settings;
create policy "settings_update_manager"
  on public.branch_settings for update
  to authenticated
  using (public.is_manager())
  with check (public.is_manager());

drop policy if exists "settings_delete_manager" on public.branch_settings;
create policy "settings_delete_manager"
  on public.branch_settings for delete
  to authenticated
  using (public.is_manager());

-- ---------------------------------------------------------------------
-- 7. 공개용 뷰
--    · public_staff_profiles : 고객 화면 배너 5인 (show_in_banner = true)
--    · public_author_names   : 게시글 작성자 배지용 이름표(연락처 제외)
--    뷰는 소유자(postgres) 권한으로 실행되므로 RLS를 우회해 필요한 열만 노출합니다.
--    → anon 이 profiles 테이블에 직접 접근하는 것은 여전히 차단됩니다.
-- ---------------------------------------------------------------------
create or replace view public.public_staff_profiles as
  select id, name, role, title, specialty, phone, open_chat_url, show_in_banner, sort_order
  from public.profiles
  where show_in_banner = true
    and role in ('branch_manager', 'agent');

create or replace view public.public_author_names as
  select id, name, role, title, specialty
  from public.profiles;

grant select on public.public_staff_profiles to anon, authenticated;
grant select on public.public_author_names   to anon, authenticated;

-- ---------------------------------------------------------------------
-- 8. 조회수 증가 RPC (대외비 글은 직원만 카운트)
-- ---------------------------------------------------------------------
create or replace function public.increment_post_views(post_id uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare v integer;
begin
  update public.posts p
     set views = p.views + 1
   where p.id = post_id
     and (p.is_private = false or public.is_staff())
  returning p.views into v;
  return coalesce(v, 0);
end $$;

grant execute on function public.increment_post_views(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 9. 계정 6개 만들기 (순서대로)
-- ---------------------------------------------------------------------
-- 9-1. Supabase 대시보드 → Authentication → Users → [Add user]
--      (또는 Invite) 로 6개 계정을 만듭니다. 비밀번호는 [Create new user]에서 직접 지정.
--
--        admin@...          ← 사이트 최고 관리자(사용자 본인)
--        manager@...        ← 지사장
--        agent1@... ~ agent4@...
--
--      계정을 만들면 profiles 에 role='agent' 행이 자동 생성됩니다.
--
-- 9-2. 아래 표를 실제 이메일로 바꿔 실행하면 역할·배너 노출이 지정됩니다.
--      (SQL Editor는 service_role 로 실행되므로 RLS를 통과합니다)
/*
update public.profiles set role = 'admin',          show_in_banner = false, sort_order = 0, title = '사이트 총괄 관리자'
 where id = (select id from auth.users where email = 'admin@example.com');

update public.profiles set role = 'branch_manager', show_in_banner = true,  sort_order = 1, name = '김대표', title = '지사장 · 지점 총괄'
 where id = (select id from auth.users where email = 'manager@example.com');

update public.profiles set sort_order = 2, name = '이OO', title = '팀장 · 12년차' where id = (select id from auth.users where email = 'agent1@example.com');
update public.profiles set sort_order = 3, name = '박OO', title = '팀장 · 9년차'  where id = (select id from auth.users where email = 'agent2@example.com');
update public.profiles set sort_order = 4, name = '최OO', title = '팀장 · 7년차'  where id = (select id from auth.users where email = 'agent3@example.com');
update public.profiles set sort_order = 5, name = '정OO', title = '팀장 · 6년차'  where id = (select id from auth.users where email = 'agent4@example.com');

-- 전문분야·전화번호·오픈채팅은 사이트의 [지점·설계사 설정] 화면에서 바로 수정할 수 있습니다.
-- 예시)
update public.profiles set specialty = '실손·진단비 청구 서류, 반려 사유 점검',
                           phone = '010-1234-5678',
                           open_chat_url = 'https://open.kakao.com/o/abcdefg'
 where id = (select id from auth.users where email = 'agent1@example.com');
*/

-- 9-3. 데모 게시글을 그대로 넣고 싶다면, 먼저 계정을 만든 뒤 아래처럼 작성자만 바꿔 실행하세요.
/*
insert into public.posts (author_id, title, category, summary, body, is_private, views)
values (
  (select id from auth.users where email = 'manager@example.com'),
  '백내장·도수치료 실손 청구 시 꼭 챙길 서류 3가지',
  '실손·보상',
  '진단서·진료비 세부내역서·영수증 — 빠뜨리면 반려되는 항목까지 제출 순서대로 정리했습니다.',
  '진단서 · 진료비 세부내역서 · 영수증 순서로 확인하세요.',
  false,
  0
);
*/

-- ---------------------------------------------------------------------
-- 10. 확인용 쿼리
-- ---------------------------------------------------------------------
-- select role, name, show_in_banner, sort_order from public.profiles order by sort_order;
-- select count(*) filter (where is_private) as 대외비, count(*) filter (where not is_private) as 공개 from public.posts;
-- select tablename, policyname, cmd from pg_policies where schemaname = 'public' order by tablename, cmd;

-- ---------------------------------------------------------------------
-- 11. 1분 간편 문의함 + 🔒 비밀글 게시판 — public.inquiries
--     (2026-12-20 추가 → 2026-12-23 비밀번호·답변·공개목록 RPC로 확장.
--      이미 운영 중인 DB에는 2026-12-23-inquiries-board.sql만 별도로 실행)
-- ---------------------------------------------------------------------
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. 테이블 (2026-12-20 이전 버전 / 처음 쓰는 DB용)
-- ---------------------------------------------------------------------
create table if not exists public.inquiries (
  id            uuid primary key default gen_random_uuid(),
  topic         text not null default '기타'
                  check (topic in ('실비·청구 서류', '자동차·운전자', '2027 보험 변경점', '보장 점검', '기타')),
  nickname      text not null default '' check (char_length(nickname) <= 30),
  content       text not null check (char_length(content) between 2 and 500),
  contact_type  text not null default 'none'
                  check (contact_type in ('none', 'kakao', 'email')),
  contact_value text not null default '' check (char_length(contact_value) <= 120),
  status        text not null default '접수' check (status in ('접수', '답변완료')),
  memo          text not null default '' check (char_length(memo) <= 500),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  handled_at    timestamptz,
  handled_by    uuid references public.profiles (id) on delete set null
);

-- ---------------------------------------------------------------------
-- 2. 비밀글 게시판용 열 추가 (기존 DB에도 안전 — 이미 있으면 건너뜀)
-- ---------------------------------------------------------------------
alter table public.inquiries add column if not exists pin_hash         text not null default '';
alter table public.inquiries add column if not exists staff_reply      text not null default '';
alter table public.inquiries add column if not exists replied_at       timestamptz;
alter table public.inquiries add column if not exists pin_fail_count   integer not null default 0;
alter table public.inquiries add column if not exists pin_locked_until timestamptz;

comment on table  public.inquiries is '고객 1분 간편 문의함 + 🔒 비밀글 게시판. 전화번호 없이 접수, 직원이 답변 저장·상태(접수→답변완료) 변경.';
comment on column public.inquiries.contact_type is 'none = 연락처 없음(레거시) / kakao = 카톡 ID / email = 이메일';
comment on column public.inquiries.pin_hash is '조회 비밀번호(숫자 4자리)의 SHA-256 hex — 평문은 저장하지 않음. 빈 값은 2026-12-23 이전 문의.';
comment on column public.inquiries.staff_reply is '직원이 입력한 답변 — 비밀번호를 맞춘 고객에게만 unlock_inquiry가 반환.';
comment on column public.inquiries.replied_at is '직원 답변을 저장한 시각(트리거가 기록).';
comment on column public.inquiries.pin_locked_until is '비밀번호를 5번 연속 틀렸을 때 임시 잠금 해제 시각.';

-- pin_hash 형식(64자리 hex) · staff_reply 길이 제약 (재실행 안전)
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'inquiries_pin_hash_format'
      and conrelid = 'public.inquiries'::regclass
  ) then
    alter table public.inquiries
      add constraint inquiries_pin_hash_format
      check (pin_hash = '' or pin_hash ~ '^[0-9a-f]{64}$');
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'inquiries_staff_reply_len'
      and conrelid = 'public.inquiries'::regclass
  ) then
    alter table public.inquiries
      add constraint inquiries_staff_reply_len
      check (char_length(staff_reply) <= 1000);
  end if;
end $$;

create index if not exists inquiries_created_idx on public.inquiries (created_at desc);
create index if not exists inquiries_status_idx  on public.inquiries (status);

-- ---------------------------------------------------------------------
-- 3. RLS — 테이블 직접 조회는 직원만. anon은 RPC로만 접근
-- ---------------------------------------------------------------------
alter table public.inquiries enable row level security;

-- (기존) 비로그인 직접 INSERT 정책은 더 이상 쓰지 않음 → create_public_inquiry RPC로 대체
drop policy if exists "inquiries_insert_anyone" on public.inquiries;

-- 목록 조회: 등록된 직원만 (anon은 get_public_inquiries RPC만 사용)
drop policy if exists "inquiries_select_staff" on public.inquiries;
create policy "inquiries_select_staff"
  on public.inquiries for select
  to authenticated
  using (public.is_staff());

-- 처리 상태·답변 변경: 등록된 직원만
drop policy if exists "inquiries_update_staff" on public.inquiries;
create policy "inquiries_update_staff"
  on public.inquiries for update
  to authenticated
  using (public.is_staff())
  with check (public.is_staff() and status in ('접수', '답변완료'));

-- 삭제: 지사장 / 관리자만 (스팸·테스트 정리용)
drop policy if exists "inquiries_delete_manager" on public.inquiries;
create policy "inquiries_delete_manager"
  on public.inquiries for delete
  to authenticated
  using (public.is_manager());

-- ---------------------------------------------------------------------
-- 4. GRANT — anon은 테이블 직접 접근 권한 없음 (RPC만)
-- ---------------------------------------------------------------------
revoke all on public.inquiries from anon;
grant select, update, delete on public.inquiries to authenticated;
grant all on public.inquiries to service_role;

-- ---------------------------------------------------------------------
-- 5. 처리 시각·답변 시각 자동 기록 트리거
-- ---------------------------------------------------------------------
create or replace function public.guard_inquiry_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  /* 비밀번호 해시는 접수 RPC에서만 정해짐 — UPDATE로 바뀌지 않게 보호 */
  new.pin_hash := old.pin_hash;
  if new.status = '답변완료' and coalesce(old.status, '') <> '답변완료' then
    new.handled_at := now();
    new.handled_by := auth.uid();
  elsif new.status = '접수' then
    new.handled_at := null;
    new.handled_by := null;
  end if;
  /* 답변 내용이 새로 저장·수정되면 서버 시각으로 replied_at 기록 */
  if new.status = '답변완료'
     and btrim(coalesce(new.staff_reply, '')) <> ''
     and (coalesce(old.staff_reply, '') is distinct from new.staff_reply or old.replied_at is null) then
    new.replied_at := now();
  end if;
  return new;
end $$;

drop trigger if exists guard_inquiry_update_trg on public.inquiries;
create trigger guard_inquiry_update_trg
  before update on public.inquiries
  for each row execute function public.guard_inquiry_update();

-- ---------------------------------------------------------------------
-- 6. RPC — 문의 접수 (비로그인 포함). 숫자 4자리 검증 + SHA-256 해시는 서버에서
-- ---------------------------------------------------------------------
drop function if exists public.create_public_inquiry(text, text, text, text, text, text);
create function public.create_public_inquiry(
  p_topic text,
  p_content text,
  p_nickname text default '',
  p_contact_type text default 'kakao',
  p_contact_value text default '',
  p_pin text default ''
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_topic   text := btrim(coalesce(p_topic, ''));
  v_content text := btrim(coalesce(p_content, ''));
  v_nick    text := left(btrim(coalesce(p_nickname, '')), 30);
  v_ctype   text := case when p_contact_type = 'email' then 'email'
                         when p_contact_type = 'kakao' then 'kakao' else '' end;
  v_cval    text := left(btrim(coalesce(p_contact_value, '')), 120);
  v_pin     text := btrim(coalesce(p_pin, ''));
  v_hash    text;
  v_id      uuid;
begin
  if v_topic not in ('실비·청구 서류', '자동차·운전자', '2027 보험 변경점', '보장 점검', '기타') then
    raise exception 'INVALID_TOPIC' using errcode = '22023';
  end if;
  if char_length(v_content) < 2 or char_length(v_content) > 500 then
    raise exception 'INVALID_CONTENT' using errcode = '22023';
  end if;
  if v_pin !~ '^[0-9]{4}$' then
    raise exception 'INVALID_PIN' using errcode = '22023';
  end if;
  if v_ctype = '' or char_length(v_cval) < 2 or char_length(v_cval) > 120 then
    raise exception 'INVALID_CONTACT' using errcode = '22023';
  end if;
  if v_ctype = 'kakao' and v_cval ~ '\s' then
    raise exception 'INVALID_CONTACT' using errcode = '22023';
  end if;

  v_hash := encode(sha256(convert_to(v_pin, 'UTF8')), 'hex');

  insert into public.inquiries (topic, nickname, content, contact_type, contact_value, pin_hash)
  values (v_topic, v_nick, v_content, v_ctype, v_cval, v_hash)
  returning id into v_id;

  return v_id;
end $$;

revoke all on function public.create_public_inquiry(text, text, text, text, text, text) from public;
grant execute on function public.create_public_inquiry(text, text, text, text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 7. RPC — 공개 비밀글 목록 (마스킹된 5개 필드만 반환)
--    반환: id, topic, masked_nickname, status, created_at
--    본문(content)·연락처(contact_value)·답변(staff_reply)·해시(pin_hash)는 절대 포함하지 않음
-- ---------------------------------------------------------------------
drop function if exists public.get_public_inquiries(integer);
create function public.get_public_inquiries(p_limit integer default 20)
returns table (
  id uuid,
  topic text,
  masked_nickname text,
  status text,
  created_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select
    i.id,
    i.topic,
    case
      when btrim(coalesce(i.nickname, '')) = '' then '익명'
      when char_length(btrim(i.nickname)) <= 2 then left(btrim(i.nickname), 1) || '*'
      else left(btrim(i.nickname), 1) || '*' || right(btrim(i.nickname), 1)
    end as masked_nickname,
    i.status,
    i.created_at
  from public.inquiries i
  where coalesce(i.pin_hash, '') <> ''
  order by i.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

revoke all on function public.get_public_inquiries(integer) from public;
grant execute on function public.get_public_inquiries(integer) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 8. RPC — 비밀번호로 문의 열기
--    숫자 4자리 → SHA-256 해시가 저장된 pin_hash와 같을 때만
--    content, staff_reply, replied_at 3개 필드 반환. 틀리면 0행.
--    5번 연속 틀리면 10분 잠금.
-- ---------------------------------------------------------------------
drop function if exists public.unlock_inquiry(uuid, text);
create function public.unlock_inquiry(p_id uuid, p_pin text)
returns table (
  content text,
  staff_reply text,
  replied_at timestamptz
)
language plpgsql volatile security definer set search_path = public as $$
declare
  v_pin  text := btrim(coalesce(p_pin, ''));
  v_hash text;
  r      public.inquiries%rowtype;
  v_fail integer;
begin
  if p_id is null or v_pin !~ '^[0-9]{4}$' then
    return;
  end if;

  select * into r from public.inquiries i where i.id = p_id;
  if not found or coalesce(r.pin_hash, '') = '' then
    return;
  end if;

  if r.pin_locked_until is not null and r.pin_locked_until > now() then
    return;
  end if;

  v_hash := encode(sha256(convert_to(v_pin, 'UTF8')), 'hex');

  if v_hash is distinct from r.pin_hash then
    v_fail := coalesce(r.pin_fail_count, 0) + 1;
    update public.inquiries i
       set pin_fail_count = v_fail,
           pin_locked_until = case when v_fail >= 5 then now() + interval '10 minutes' else i.pin_locked_until end
     where i.id = p_id;
    return;
  end if;

  update public.inquiries i
     set pin_fail_count = 0,
         pin_locked_until = null
   where i.id = p_id
     and (i.pin_fail_count <> 0 or i.pin_locked_until is not null);

  content := r.content;
  staff_reply := r.staff_reply;
  replied_at := r.replied_at;
  return next;
end $$;

revoke all on function public.unlock_inquiry(uuid, text) from public;
grant execute on function public.unlock_inquiry(uuid, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 9. 확인용 (선택)
-- ---------------------------------------------------------------------
-- select id, topic, masked_nickname, status, created_at from public.get_public_inquiries(20);
-- select * from public.unlock_inquiry('문의 uuid', '1234');
-- select tablename, policyname, cmd, roles from pg_policies where tablename = 'inquiries';
-- select has_table_privilege('anon', 'public.inquiries', 'select') as anon_select_should_be_false;
