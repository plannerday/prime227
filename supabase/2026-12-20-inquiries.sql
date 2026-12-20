-- =====================================================================
--  프라임에셋 227본부 · 1분 간편 문의함 (public.inquiries) 테이블
--  Supabase 대시보드 → SQL Editor → New query → 전체 붙여넣기 → Run
--  (여러 번 실행해도 안전합니다. "Success. No rows returned" 가 정상)
--
--  권한 요약
--    · 비로그인(anon)   : INSERT 만 가능 (문의 접수). 목록·내용 조회 불가
--    · 직원(authenticated + profiles 등록) : SELECT 전체(문의 목록) · UPDATE(상태 변경)
--    · 지사장/관리자    : DELETE 가능
-- =====================================================================

create extension if not exists pgcrypto;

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

comment on table  public.inquiries is '고객 1분 간편 문의함. 전화번호 없이 접수, 직원이 상태(접수→답변완료) 변경.';
comment on column public.inquiries.contact_type is 'none = 연락처 안 남김 / kakao = 카톡 ID / email = 이메일';

create index if not exists inquiries_created_idx on public.inquiries (created_at desc);
create index if not exists inquiries_status_idx  on public.inquiries (status);

-- RLS ------------------------------------------------------------------
alter table public.inquiries enable row level security;

-- 접수: 누구나(비로그인 포함). 단, 상태·처리 정보를 임의로 넣을 수 없음
drop policy if exists "inquiries_insert_anyone" on public.inquiries;
create policy "inquiries_insert_anyone"
  on public.inquiries for insert
  to anon, authenticated
  with check (
    status = '접수'
    and memo = ''
    and handled_at is null
    and handled_by is null
    and char_length(content) between 2 and 500
    and (
      (contact_type = 'none'  and contact_value = '')
      or (contact_type in ('kakao', 'email') and char_length(contact_value) between 2 and 120)
    )
  );

-- 목록 조회: 등록된 직원만
drop policy if exists "inquiries_select_staff" on public.inquiries;
create policy "inquiries_select_staff"
  on public.inquiries for select
  to authenticated
  using (public.is_staff());

-- 처리 상태 변경: 등록된 직원만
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

-- 처리 시각·처리자 자동 기록 ----------------------------------------------
create or replace function public.guard_inquiry_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if new.status = '답변완료' and coalesce(old.status, '') <> '답변완료' then
    new.handled_at := now();
    new.handled_by := auth.uid();
  elsif new.status = '접수' then
    new.handled_at := null;
    new.handled_by := null;
  end if;
  return new;
end $$;

drop trigger if exists guard_inquiry_update_trg on public.inquiries;
create trigger guard_inquiry_update_trg
  before update on public.inquiries
  for each row execute function public.guard_inquiry_update();

-- GRANT (RLS와 별개로 테이블 권한이 있어야 PostgREST가 동작) ----------------
grant insert on public.inquiries to anon, authenticated;
grant select, update, delete on public.inquiries to authenticated;
grant all on public.inquiries to service_role;

-- 확인용 (선택)
-- select id, topic, status, created_at from public.inquiries order by created_at desc limit 10;
