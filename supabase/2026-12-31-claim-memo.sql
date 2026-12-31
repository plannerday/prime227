-- =====================================================================
--  [선택] 프라임에셋 임현주지사 · 접수된 청구함 '한줄 사유·메모' 컬럼 추가 (2026-12-31)
--
--  ⚠ 이 SQL을 실행하지 않아도 사이트의 사유·한줄 메모는 그대로 동작합니다.
--     · claim_submissions 에 memo 컬럼이 없으면 → 직원이 적은 한줄 메모는
--       그 직원의 브라우저(localStorage)에만 저장됩니다(같은 기기 새로고침 유지).
--     · 이 SQL을 실행해 memo 컬럼이 생기면 → 사이트가 자동으로 감지해
--       DB에 저장하고 모든 직원 PC에서 같은 메모를 보고 검색합니다.
--
--  고객이 접수할 때 이미 함께 저장되는 것(스키마 변경 없음):
--     claim_submissions.claim_type 문자열 안에 '/' 태그로
--     사유:진단명, 담보:실손·입원·진단, 추가접수, 의료급여, 다른보험사, 신원확인:… 가 들어갑니다.
--
--  실행: Supabase 대시보드 → SQL Editor → New query → 전체 붙여넣기 → Run
--       ("Success. No rows returned" 가 정상. 여러 번 실행해도 안전합니다.)
-- =====================================================================

alter table public.claim_submissions add column if not exists memo text not null default '';

update public.claim_submissions
   set memo = left(memo, 60)
 where char_length(memo) > 60;

alter table public.claim_submissions drop constraint if exists claim_submissions_memo_len;
alter table public.claim_submissions
  add constraint claim_submissions_memo_len check (char_length(memo) <= 60);

comment on column public.claim_submissions.memo is '접수된 청구함 한줄 사유·메모 (직원이 접수함 카드에서 직접 입력·수정, 최대 60자)';

-- 기존 UPDATE 보호 트리거(guard_claim_submission_update)는 memo 컬럼을 건드리지 않으므로
-- 직원이 상태(대기↔완료)를 바꾸거나 memo를 저장해도 서로 덮어쓰지 않습니다.
-- (아래는 확인용 — 트리거 본문을 다시 만들 필요가 없습니다.)
-- anon(고객)은 INSERT만 가능하고 UPDATE 권한 자체가 없어 memo를 바꿀 수 없습니다.

notify pgrst, 'reload schema';

select column_name, data_type, is_nullable, column_default
  from information_schema.columns
 where table_schema = 'public' and table_name = 'claim_submissions' and column_name = 'memo';
