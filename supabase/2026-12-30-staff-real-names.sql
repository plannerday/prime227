-- =====================================================================
--  프라임에셋 임현주지사 · 직원 4인 실명 반영 (2026-12-30)
--  · 라이브 Supabase profiles 에 남아 있는 가림 이름(임ㅇㅇ·김ㅇㅇ·양ㅇㅇ·홍ㅇㅇ)을
--    실명(임현주·김영래·양선호·홍이제)으로 바꿉니다.
--  · Supabase 대시보드 → SQL Editor → New query → 전체 붙여넣기 → Run
--    ("Success. No rows returned" 가 정상. 여러 번 실행해도 안전합니다.)
-- =====================================================================

-- 1. 직원 프로필 4인 실명 반영
update public.profiles as p
   set name = v.real_name,
       updated_at = now()
  from (values
    ('임ㅇㅇ', '임현주'),
    ('김ㅇㅇ', '김영래'),
    ('양ㅇㅇ', '양선호'),
    ('홍ㅇㅇ', '홍이제')
  ) as v(old_name, real_name)
 where p.name = v.old_name;

-- 2. 간편청구 접수함에 이미 저장된 담당자 이름 스냅샷도 정리
--    (새 접수는 코드가 실명으로 저장하고, 담당 key가 있으면 화면은 코드의 실명을 표시합니다)
update public.claim_submissions
   set agent_name = case agent_name
         when '임ㅇㅇ 지사장' then '임현주 지사장'
         when '김ㅇㅇ 팀장'   then '김영래 팀장'
         when '양ㅇㅇ 팀장'   then '양선호 팀장'
         when '홍ㅇㅇ 팀장'   then '홍이제 팀장'
         else agent_name end
 where agent_name in ('임ㅇㅇ 지사장', '김ㅇㅇ 팀장', '양ㅇㅇ 팀장', '홍ㅇㅇ 팀장');

-- 3. 컬럼 주석도 실명으로 갱신
comment on column public.claim_submissions.agent_name is '화면 표시용 (예: 김영래 팀장)';
comment on column public.claim_submissions.agent_key  is '담당 설계사 key — lim(임현주 지사장) / kim(김영래 팀장) / yang(양선호 팀장) / hong(홍이제 팀장) / 빈 값 = 지정 없음(지사 공통)';

-- 4. 확인 — 4행 모두 실명이어야 합니다
select name, role, title, show_in_banner, sort_order
  from public.profiles
 order by sort_order;
