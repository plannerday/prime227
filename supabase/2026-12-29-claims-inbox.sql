-- =====================================================================
--  프라임에셋 임현주지사 · 간편청구 접수함 (2026-12-29)
--  · public.claim_submissions 테이블  +  비공개 Storage 버킷 'claim-pdfs'
--  · Supabase 대시보드 → SQL Editor → New query → 전체 붙여넣기 → Run
--    ("Success. No rows returned" 가 정상. 여러 번 실행해도 안전합니다.)
--
--  권한 요약
--    비로그인(anon) :
--      · public.claim_submissions INSERT만 가능 (상태는 '대기'로만, 나머지 필드 고정)
--      · storage 'claim-pdfs' 버킷에 파일 INSERT(업로드)만 가능
--      · SELECT / UPDATE / DELETE 전부 차단 — 다른 사람의 청구서·진료서류를 볼 수 없음
--    직원(authenticated + profiles 등록 = public.is_staff()) :
--      · claim_submissions SELECT / UPDATE(상태 대기↔완료) / DELETE
--      · claim-pdfs 버킷 SELECT(2분 서명 URL로 내려받기) / DELETE(파일 삭제)
--    관리자/지사장도 staff 에 포함됩니다.
--
--  [함께 처리] 상담·간편청구 담당에서 제외하는 박OO(박라영) 팀장 계정 비활성화
--    · 아래 맨 끝의 update 문이 show_in_banner 를 false 로 바꿔 고객 화면·문의 지정 목록에서
--      빠지게 합니다(계정 자체는 남겨 둠). 완전 삭제는 맨 끝 주석 참고.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. 간편청구 접수 테이블
-- ---------------------------------------------------------------------
create table if not exists public.claim_submissions (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  agent_key      text not null default '',            -- lim / kim / yang / hong / ''(지정 없음·지사 공통)
  agent_name     text not null default '',            -- 화면 표시용 (예: 김ㅇㅇ 팀장)
  applicant_name text not null default '',            -- 신청인(청구인) 성명
  insurer_names  text not null default '',            -- 선택한 보험사명 (예: 삼성화재, 현대해상)
  claim_type     text not null default '',            -- 청구 유형 (예: 질병 · 아파서 진료)
  status         text not null default '대기' check (status in ('대기', '완료')),
  pdf_path       text not null default '',            -- storage.objects.name (claim-pdfs 버킷 안 경로)
  pdf_name       text not null default '',            -- 내려받기 파일명
  pdf_size       bigint not null default 0,
  agreed_at      timestamptz,                         -- 고객이 전송·보관 동의를 체크하고 접수한 시각
  handled_at     timestamptz,
  handled_by     uuid references public.profiles (id) on delete set null
);

comment on table  public.claim_submissions is '간편 보험금 청구(#claim) 4단계 [지사 담당 설계사에게 바로 접수하기]로 고객이 보낸 접수함. PDF는 비공개 버킷 claim-pdfs에 저장.';
comment on column public.claim_submissions.agent_key  is '담당 설계사 key — lim(임ㅇㅇ 지사장) / kim(김ㅇㅇ 팀장) / yang(양ㅇㅇ 팀장) / hong(홍ㅇㅇ 팀장) / 빈 값 = 지정 없음(지사 공통)';
comment on column public.claim_submissions.pdf_path   is 'Supabase Storage claim-pdfs 버킷 안의 객체 경로 (submissions/{agent_key|none}/파일명.pdf)';
comment on column public.claim_submissions.status     is '대기 = 접수 대기 / 완료 = 처리 완료 (직원이 청구함에서 토글)';

-- 기존에 일부 컬럼만 있는 표가 있어도 안전하게 보강
alter table public.claim_submissions add column if not exists agent_key      text not null default '';
alter table public.claim_submissions add column if not exists agent_name     text not null default '';
alter table public.claim_submissions add column if not exists applicant_name text not null default '';
alter table public.claim_submissions add column if not exists insurer_names  text not null default '';
alter table public.claim_submissions add column if not exists claim_type     text not null default '';
alter table public.claim_submissions add column if not exists pdf_path       text not null default '';
alter table public.claim_submissions add column if not exists pdf_name       text not null default '';
alter table public.claim_submissions add column if not exists pdf_size       bigint not null default 0;
alter table public.claim_submissions add column if not exists agreed_at      timestamptz;
alter table public.claim_submissions add column if not exists handled_at     timestamptz;
alter table public.claim_submissions add column if not exists handled_by     uuid references public.profiles (id) on delete set null;

create index if not exists claim_submissions_created_idx on public.claim_submissions (created_at desc);
create index if not exists claim_submissions_agent_idx   on public.claim_submissions (agent_key);
create index if not exists claim_submissions_status_idx  on public.claim_submissions (status);

-- ---------------------------------------------------------------------
-- 2. RLS — anon 은 INSERT만 / 직원(authenticated is_staff) 은 전체 관리
-- ---------------------------------------------------------------------
alter table public.claim_submissions enable row level security;

-- 고객(비로그인 포함) 접수: 상태 '대기'로만 넣을 수 있고, 처리 정보는 비워야 함
drop policy if exists "claim_submissions_insert_public" on public.claim_submissions;
create policy "claim_submissions_insert_public"
  on public.claim_submissions for insert
  to anon, authenticated
  with check (
    status = '대기'
    and handled_at is null
    and handled_by is null
    and char_length(agent_key) <= 20
    and char_length(agent_name) <= 40
    and char_length(applicant_name) <= 40
    and char_length(insurer_names) <= 200
    and char_length(claim_type) <= 60
    and char_length(pdf_path) <= 300
    and char_length(pdf_name) <= 160
    and pdf_size >= 0
  );

-- 목록 조회: 등록된 직원만 (anon SELECT 차단)
drop policy if exists "claim_submissions_select_staff" on public.claim_submissions;
create policy "claim_submissions_select_staff"
  on public.claim_submissions for select
  to authenticated
  using (public.is_staff());

-- 상태 변경(대기 ↔ 완료): 등록된 직원만
drop policy if exists "claim_submissions_update_staff" on public.claim_submissions;
create policy "claim_submissions_update_staff"
  on public.claim_submissions for update
  to authenticated
  using (public.is_staff())
  with check (public.is_staff() and status in ('대기', '완료'));

-- 삭제: 등록된 직원만
drop policy if exists "claim_submissions_delete_staff" on public.claim_submissions;
create policy "claim_submissions_delete_staff"
  on public.claim_submissions for delete
  to authenticated
  using (public.is_staff());

-- ---------------------------------------------------------------------
-- 3. GRANT — anon 은 INSERT만 (SELECT/UPDATE/DELETE 권한 자체가 없음)
-- ---------------------------------------------------------------------
revoke all on public.claim_submissions from anon;
grant insert on public.claim_submissions to anon;
grant select, insert, update, delete on public.claim_submissions to authenticated;
grant all on public.claim_submissions to service_role;

-- ---------------------------------------------------------------------
-- 4. UPDATE 보호 트리거 — 직원은 status 만 바꾸고, 나머지 접수 내용은 바뀌지 않음
--    · 처리 완료로 바꾸면 handled_at = now(), handled_by = auth.uid()
--    · 대기로 되돌리면 handled_at / handled_by = null
-- ---------------------------------------------------------------------
create or replace function public.guard_claim_submission_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at     := now();
  new.created_at     := old.created_at;
  new.agent_key      := old.agent_key;
  new.agent_name     := old.agent_name;
  new.applicant_name := old.applicant_name;
  new.insurer_names  := old.insurer_names;
  new.claim_type     := old.claim_type;
  new.pdf_path       := old.pdf_path;
  new.pdf_name       := old.pdf_name;
  new.pdf_size       := old.pdf_size;
  new.agreed_at      := old.agreed_at;
  if new.status = '완료' and coalesce(old.status, '') <> '완료' then
    new.handled_at := now();
    new.handled_by := auth.uid();
  elsif new.status = '대기' then
    new.handled_at := null;
    new.handled_by := null;
  end if;
  return new;
end $$;

drop trigger if exists guard_claim_submission_update_trg on public.claim_submissions;
create trigger guard_claim_submission_update_trg
  before update on public.claim_submissions
  for each row execute function public.guard_claim_submission_update();

-- ---------------------------------------------------------------------
-- 5. Storage — 비공개 버킷 'claim-pdfs' + storage.objects RLS
--    · anon : claim-pdfs 버킷에 INSERT(업로드)만
--    · 직원 : SELECT(signed URL 발급) / DELETE
--    · UPDATE 정책 없음 → 업로드한 파일 덮어쓰기 불가
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('claim-pdfs', 'claim-pdfs', false, 20971520, array['application/pdf', 'image/png', 'image/jpeg'])
on conflict (id) do nothing;

drop policy if exists "claim_pdfs_insert_public" on storage.objects;
create policy "claim_pdfs_insert_public"
  on storage.objects for insert
  to anon, authenticated
  with check (bucket_id = 'claim-pdfs');

drop policy if exists "claim_pdfs_select_staff" on storage.objects;
create policy "claim_pdfs_select_staff"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'claim-pdfs' and public.is_staff());

drop policy if exists "claim_pdfs_delete_staff" on storage.objects;
create policy "claim_pdfs_delete_staff"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'claim-pdfs' and public.is_staff());

-- storage.objects 기본 권한이 프로젝트마다 다를 수 있어, 필요한 권한만 조용히 보강합니다.
do $$
begin
  begin
    grant usage on schema storage to anon, authenticated;
    grant insert on storage.objects to anon, authenticated;
    grant select, delete on storage.objects to authenticated;
  exception when others then
    raise notice 'storage.objects grant skipped: %', sqlerrm;
  end;
end $$;

-- PostgREST 스키마 캐시를 바로 새로고침 (새 테이블 인식)
notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- 6. [함께 처리] 박OO(박라영) 팀장 — 상담·간편청구 담당에서 제외
--    고객 화면 설계사 카드(public_staff_profiles)와 문의 지정 목록에서 빠집니다.
--    · 계정 자체는 남겨 둡니다(비활성). 로그인은 가능하지만 배너·담당 목록에는 안 나옴.
-- ---------------------------------------------------------------------
update public.profiles
   set show_in_banner = false,
       updated_at = now()
 where name in ('박OO', '박ㅇㅇ', '박라영');

-- 완전히 삭제하고 싶으면 아래 주석을 풀고 실행하세요.
-- (auth.users 로그인 계정은 Supabase 대시보드 → Authentication → Users 에서 직접 삭제)
-- delete from public.profiles where name in ('박OO', '박ㅇㅇ', '박라영');

-- ---------------------------------------------------------------------
-- 7. 확인용 (실행 후 결과를 눈으로 확인)
-- ---------------------------------------------------------------------
select id, public, file_size_limit, allowed_mime_types
  from storage.buckets
 where id = 'claim-pdfs';

select name, role, show_in_banner, sort_order
  from public.profiles
 order by sort_order;
