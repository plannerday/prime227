-- =====================================================================
--  프라임에셋 227본부 · 1분 간편 문의함 — 🔒 비밀글 게시판 (2026-12-23)
--  Supabase 대시보드 → SQL Editor → New query → 전체 붙여넣기 → Run
--  ("Success. No rows returned" 가 정상. 여러 번 실행해도 안전합니다.)
--
--  · 2026-12-20-inquiries.sql을 이미 실행한 DB에도,
--    아직 한 번도 실행하지 않은 DB에도 이 파일 하나로 한 번에 적용됩니다.
--  · 권한 요약
--      비로그인(anon) : public.inquiries 테이블 직접 접근 불가.
--                       RPC 3개만 실행 —
--                         create_public_inquiry(...)  문의 접수(서버에서 비밀번호 SHA-256 해시)
--                         get_public_inquiries(...)   마스킹된 목록만 (본문·연락처·답변·해시 없음)
--                         unlock_inquiry(id, pin)     4자리 비밀번호 해시 일치 시에만 본문·답변 반환
--      직원(authenticated + profiles 등록) : SELECT 전체 · UPDATE(답변 저장·상태 변경)
--      지사장/관리자 : DELETE
-- =====================================================================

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
