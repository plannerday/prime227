/* =====================================================================
   app.js — 프라임에셋 임현주지사 커뮤니티
   화면 렌더링 · 모달 · 검색/필터 · 로그인 · 글쓰기 · 설정
   ===================================================================== */
(function () {
  'use strict';

  /* ---------------------------------------------------------------- 유틸 */
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
  const nl2p = (t) => String(t || '').split(/\n+/).map((l) => l.trim()).filter(Boolean)
    .map((l) => `<p>${esc(l)}</p>`).join('');
  const num = (n) => (n == null ? '0' : Number(n).toLocaleString('ko-KR'));
  const initial = (name) => String(name || '?').trim().charAt(0);
  const fmtDate = (iso) => {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    return `${d.getMonth() + 1}.${String(d.getDate()).padStart(2, '0')}`;
  };
  const fmtFull = (iso) => {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
  };
  const fmtDateTime = (iso) => {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    return `${d.getMonth() + 1}.${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };

  /* --------------------------------------------------------- 지점 명칭 */
  /* 2026-12-29 명칭 통일 — 화면에는 '227본부'를 완전히 빼고
     넓은 영역은 '프라임에셋 임현주지사', 헤더 로고(좁은 영역)는 '임현주지사'로 씁니다.
     Supabase branch_settings에 옛 값('프라임에셋 227본부'·'다솔지사')이 남아 있어도
     화면에는 새 명칭만 나오도록 여기서 정리합니다.
     (DB 값을 새 명칭으로 바꿔 두면 아래 정리는 아무것도 바꾸지 않고 그대로 통과합니다.) */
  const BRAND = { company: '프라임에셋', branch: '임현주지사' };

  function brandInfo(s) {
    s = s || {};
    let company = String(s.org_name || '').trim();
    let branch = String(s.branch_name || '').trim();
    const tagline = String(s.tagline || '').trim() || '보험 정보 커뮤니티';

    // 옛 본부 표기('프라임에셋 227본부')는 회사명만 남깁니다
    if (!company || /227\s*본부/.test(company)) company = BRAND.company;
    // 옛 지사명('다솔지사')·자리표시('OO지사')는 '임현주지사'로
    if (!branch || branch === '다솔지사' || /^O+지사$/.test(branch)) branch = BRAND.branch;
    // 회사명 칸에 지사명까지 통째로 들어온 값('프라임에셋 임현주지사')은 둘로 나눕니다
    if (branch && company !== branch && company.endsWith(branch)) {
      company = company.slice(0, company.length - branch.length).trim() || BRAND.company;
    }
    if (company === branch) company = BRAND.company;

    return { company, branch, tagline, full: `${company} ${branch}`.trim() };
  }

  /* 지점 위치 — 옛 지사명이 주소 자리에 들어 있던 값은 주소가 아니므로 숨깁니다 */
  function branchAddress(s) {
    const addr = String((s && s.address) || '').trim();
    if (!addr || /다솔지사/.test(addr)) return '-';
    return addr;
  }

  /* ------------------------------------------------------------- 아이콘 */
  const I = {
    chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a7.5 7.5 0 0 1-10.9 6.7L4 20l1.3-4.6A7.5 7.5 0 1 1 20 12z"/></svg>',
    phone: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 3.5h3l1.6 4-2 1.4a11 11 0 0 0 5 5l1.4-2 4 1.6v3a2 2 0 0 1-2.2 2A16 16 0 0 1 4.5 5.7a2 2 0 0 1 2-2.2z"/></svg>',
    sms: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg>',
    lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></svg>',
    crown: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-1.8 11H4.8z"/></svg>',
    plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    pencil: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4l10-10-4-4L4 16z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M9 7V4.5h6V7M7 7l1 13h8l1-13"/></svg>',
    film: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9l5 3-5 3z"/></svg>',
    drive: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3.5h6l6 10.5-3 5.5H6l-3-5.5z"/><path d="M9 3.5L6 19.5M15 3.5l6 10.5M3 13.5h14"/></svg>',
    file: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 3H6v18h12V8z"/><path d="M13 3v5h5"/></svg>',
    gear: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l1.8-1.3-2-3.4-2.1.9a7 7 0 0 0-2-1.2L14.2 3h-4l-.4 2.8a7 7 0 0 0-2 1.2l-2.1-.9-2 3.4L5.5 10.8a7 7 0 0 0 0 2.4L3.7 14.5l2 3.4 2.1-.9a7 7 0 0 0 2 1.2l.4 2.8h4l.4-2.8a7 7 0 0 0 2-1.2l2.1.9 2-3.4-1.8-1.3c.06-.4.1-.8.1-1.2z"/></svg>',
    empty: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14H4z"/><path d="M4 9h16M8 5v4"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
    info: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/></svg>'
  };

  /* ------------------------------------------------------------- 카테고리 */
  const CATS = [
    { key: '실손·보상', cls: 't1' },
    { key: '진단·수술', cls: 't2' },
    { key: '자동차·운전자', cls: 't3' },
    { key: '약관·제도', cls: 't4' },
    { key: '지점 소식', cls: 't5' }
  ];
  const catCls = (k) => ((CATS.find((c) => c.key === k) || {}).cls || 't1');

  /* ------------------------------------------------------------- 상태 */
  const state = {
    settings: {},
    banner: [],       // 배너에 노출되는 5인
    all: [],          // 작성자 매핑용 6계정
    posts: [],        // 현재 화면에 보이는 글
    category: 'all',
    q: '',
    sort: 'recent',
    session: null,
    view: 'home',     // 'home' | 'board' | 'about' | 'selfcheck' | 'silson' | 'dispute' | 'faq' | 'claimdocs' | 'newyear' | 'inquiry' | 'claim'
    qcStep: 1,
    sl: { gen: 0, prem: 0, freq: 'low' },
    dq: { cat: '전체', q: '', open: null },
    fq: { cat: '전체', q: '', open: null },   // 자주 묻는 보험 질문 10선
    cd: { key: null },  // 상황별 청구 서류 찾기 — 선택한 상황
    inquiries: [],      // 1분 간편 문의함 — 직원 로그인 시에만 로드
    claimPending: 0,    // 📥 접수함(간편청구 claim_submissions) 대기 건수 — 헤더 버튼 배지
    iqFilter: 'all',    // 문의함 필터: all | 접수 | 답변완료
    iqLoadError: '',
    iqPublic: [],       // 🔒 최근 상담 문의 내역 — 누구나 보는 마스킹된 목록(id·topic·masked_nickname·status·created_at만)
    iqPublicError: '',
    iqPublicFetchedAt: 0,   // 공개 문의 목록을 마지막으로 불러온 시각(홈 카드 동기화용)
    booted: false,          // 첫 데이터 로드 완료 여부
    iqPubPinFor: null,  // 비밀번호 입력창이 열린 문의 id
    iqPubPinErr: '',
    iqPubOpenId: null,  // 비밀번호로 열람 성공한 문의 id
    iqPubDetail: null,  // { content, staff_reply, replied_at }
    iqExOpen: null,     // 펼쳐진 [안내 예시] key
    claimAgentParam: '' // 간편청구 전용 링크 #claim?agent=kim 의 담당 설계사 key
  };

  /* 도구(섹션)로 전환되는 뷰 목록 */
  const TOOL_VIEWS = ['selfcheck', 'silson', 'dispute', 'faq', 'claimdocs', 'newyear', 'inquiry', 'claim'];

  /* 2026-12-22 상단 메뉴 고정 + 본문 뷰 전환
     · 헤더는 그대로 두고, 메뉴를 누르면 아래 본문 영역만 그 화면으로 바꿉니다.
     · home  : 메인(히어로 + 설계사 4인 + 바로가기 배너 + 최신 글)
     · board : 게시판 단독(카테고리·검색 포함)  · about : 지점 소개(설계사 4인 카드)
     · 나머지 : 각 도구 섹션 단독 */
  const VIEWS = {
    home:      ['#hero', '#homeInquiries', '#profiles', '#qcTeaser', '#quickRow', '#board'],
    board:     ['#board'],
    about:     ['#profiles'],
    selfcheck: ['#selfcheck'],
    silson:    ['#silson'],
    dispute:   ['#dispute'],
    faq:       ['#faq'],
    claimdocs: ['#claimdocs'],
    newyear:   ['#newyear'],
    inquiry:   ['#inquiry'],
    claim:     ['#claim']
  };
  const VIEW_SECS = ['#hero', '#homeInquiries', '#profiles', '#qcTeaser', '#quickRow', '#board',
    '#selfcheck', '#silson', '#dispute', '#faq', '#claimdocs', '#newyear', '#inquiry', '#claim'];

  /* 고객용 간편청구 공유 링크 — 버튼으로 복사해 카톡 등으로 보냅니다 */
  const CLAIM_SHARE_URL = 'https://plannerday.github.io/prime227/#claim';
  /* 공유 링크(#claimdocs · #newyear …)로 열 수 있는 뷰 */
  const HASH_VIEWS = TOOL_VIEWS.concat(['about']);

  /* 해시 라우트 파싱 — #claim?agent=kim 처럼 ?쿼리(전용 링크)를 함께 읽습니다 */
  function parseHashRoute() {
    const raw = (location.hash || '').replace(/^#/, '');
    const qi = raw.indexOf('?');
    const view = qi >= 0 ? raw.slice(0, qi) : raw;
    let params = null;
    try { params = new URLSearchParams(qi >= 0 ? raw.slice(qi + 1) : ''); } catch (e) { params = null; }
    const agent = params ? String(params.get('agent') || '').trim().toLowerCase() : '';
    return { view: view, agent: agent };
  }
  function applyClaimAgentFromHash(h) {
    if (window.PRIME_CLAIM && typeof window.PRIME_CLAIM.setAgentParam === 'function') window.PRIME_CLAIM.setAgentParam((h && h.agent) || '');
  }

  /* ------------------------------------------------------------- 토스트 */
  let toastTimer = [];
  function toast(msg, kind) {
    const wrap = $('#toastWrap');
    const el = document.createElement('div');
    el.className = 'toast' + (kind ? ' ' + kind : '');
    el.textContent = msg;
    wrap.appendChild(el);
    const t = setTimeout(() => { el.remove(); }, 3800);
    toastTimer.push(t);
    if (wrap.children.length > 3) wrap.firstElementChild.remove();
  }

  /* ------------------------------------------------------------- 모달 */
  const modalViews = [];
  function openModal(view, push) {
    if (!push) modalViews.length = 0;
    modalViews.push(view);
    paintModal();
  }
  function paintModal() {
    const v = modalViews[modalViews.length - 1];
    const root = $('#modalRoot');
    const box = $('#modalBox');
    if (!v) { root.hidden = true; document.body.style.overflow = ''; return; }
    root.hidden = false;
    document.body.style.overflow = 'hidden';
    box.className = 'modal ' + (v.size ? 'size-' + v.size : '');
    $('#modalTitle').textContent = v.title || '';
    const sub = $('#modalSub');
    if (v.sub) { sub.hidden = false; sub.textContent = v.sub; } else { sub.hidden = true; sub.innerHTML = ''; }
    const body = $('#modalBody');
    body.innerHTML = v.html || '';
    const foot = $('#modalFoot');
    if (v.foot) { foot.hidden = false; foot.innerHTML = v.foot; } else { foot.hidden = true; foot.innerHTML = ''; }
    body.scrollTop = 0;
    if (typeof v.mount === 'function') v.mount(body, foot);
    const focusable = body.querySelector('input:not([type=hidden]),textarea,select,button');
    if (focusable && v.autofocus !== false) setTimeout(() => focusable.focus({ preventScroll: true }), 30);
  }
  function closeModal() {
    const v = modalViews[modalViews.length - 1];
    if (v && typeof v.onClose === 'function') { try { v.onClose(); } catch (e) { console.warn(e); } }
    modalViews.pop();
    paintModal();
  }
  function closeAllModals() { modalViews.length = 0; paintModal(); }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modalViews.length) { e.preventDefault(); closeModal(); }
  });
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) { closeModal(); }
  });

  /* ------------------------------------------------------- 연락처 연결 */
  const isPlaceholderPhone = (p) => !p || /^0?10-?0{4}-?0{4}$/.test(String(p).replace(/\s/g, ''));
  const isPlaceholderChat = (u) => !u || /0{5,}/.test(u) || /\.\.\.$/.test(u);

  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-contact]');
    if (!a) return;
    const kind = a.dataset.contact;
    const staff = authorOf(a.dataset.id);
    if (!staff) return;
    if (kind === 'chat' && isPlaceholderChat(staff.open_chat_url)) {
      e.preventDefault();
      toast(DB.isStaff()
        ? '오픈채팅 주소가 아직 없습니다. [지점·설계사 설정]에서 등록하면 바로 연결됩니다.'
        : '지점 오픈채팅 주소를 준비하고 있습니다. 궁금한 점은 게시글에 남겨 주시면 확인해서 답변드리겠습니다.');
    } else if ((kind === 'tel' || kind === 'sms') && isPlaceholderPhone(staff.phone)) {
      e.preventDefault();
      toast(DB.isStaff()
        ? '전화번호가 아직 없습니다(010-0000-0000). [지점·설계사 설정]에서 실제 번호를 넣으면 바로 연결됩니다.'
        : '지점 연락처를 준비하고 있습니다. 번호가 등록되면 카드에서 바로 연결하실 수 있습니다.');
    }
  });

  const safeUrl = (u) => (/^https?:\/\//i.test(String(u || '').trim()) ? String(u).trim() : '');

  function contactBtns(staff, cls) {
    if (!staff) return '';
    const tel = String(staff.phone || '').replace(/[^\d+]/g, '');
    const chat = safeUrl(staff.open_chat_url) || '#';
    const c = cls || 'cb';
    return `
      <a class="${c} fill" href="${esc(chat)}" target="_blank" rel="noopener noreferrer" data-contact="chat" data-id="${esc(staff.id)}">${I.chat}오픈채팅</a>
      <a class="${c}" href="tel:${esc(tel)}" data-contact="tel" data-id="${esc(staff.id)}">${I.phone}전화</a>
      <a class="${c}" href="sms:${esc(tel)}" data-contact="sms" data-id="${esc(staff.id)}">${I.sms}문자</a>`;
  }

  function authorOf(id) {
    const banner = state.banner.find((s) => s.id === id);
    const basic = state.all.find((s) => s.id === id);
    if (banner && basic) return Object.assign({}, basic, banner);
    return banner || basic || null;
  }

  // 배너에 없는 계정(관리자)은 연락처 대신 '상담 설계사 4인' 안내를 보여줍니다.
  const isContactless = (s) => !s || s.role === 'admin' || (!s.phone && !s.open_chat_url);

  /* =================================================================
     데이터 로드
     ================================================================= */
  async function boot() {
    /* 데이터 로드를 기다리지 않고 먼저 붙입니다 — Supabase가 느리거나 첫 조회가 실패해도
       로그인/로그아웃·검색·탭 버튼이 죽어 있지 않도록 */
    bindStatic();
    await DB.init();
    state.session = DB.getSession();
    $('#demoTag').hidden = DB.mode !== 'demo';
    try {
      await reloadData();
    } catch (e) {
      console.error('[boot] 데이터 로드 실패', e);
      toast('일부 정보를 불러오지 못했습니다. 새로고침해 주세요.', 'err');
    }
    renderAuth();
    renderStaff();
    renderDqCta();
    renderCdCta();
    renderNyCta();
    renderFqCta();
    renderTexts();
    DB.onAuth(async (sess) => {
      state.session = sess;
      renderAuth();
      renderAll();      // 권한이 바뀌면(로그아웃 등) 대외비 탭·비공개 글을 데이터 재조회를 기다리지 않고 즉시 반영
      renderInquiry();
      try {
        await reloadData();
      } catch (e) {
        console.error('[auth] 데이터 새로고침 실패', e);
      }
      renderStaff();
      renderDqCta();
      renderCdCta();
      renderNyCta();
      renderFqCta();
      renderTexts();
    });
    state.booted = true;
    startHomePoll();
  }

  async function reloadData() {
    /* 설정·직원·작성자·게시글(+직원이면 문의함, 누구나 공개 비밀글 목록)을 한 번에 요청해
       첫 화면이 느려지지 않게 합니다 */
    const [settings, banner, all, posts, inquiries, pubInquiries, claimPending] = await Promise.all([
      DB.getSettings(),
      DB.getStaff(),
      DB.getAuthors(),
      DB.listPosts({ includePrivate: DB.isStaff(), sort: 'recent' }),
      DB.isStaff()
        ? DB.listInquiries()
            .then((rows) => { state.iqLoadError = ''; return rows; })
            .catch((e) => { console.warn('[inquiries] 목록 조회 실패', e); state.iqLoadError = (e && e.message) || '조회 실패'; return []; })
        : Promise.resolve([]),
      DB.getPublicInquiries()
        .then((rows) => { state.iqPublicError = ''; return rows; })
        .catch((e) => { console.warn('[inquiries] 공개 목록 조회 실패', e); state.iqPublicError = (e && e.message) || '조회 실패'; return []; }),
      /* 📥 접수함 헤더 배지 — claim_submissions 의 status='대기' 건수(데모 모드 포함). SQL 미적용 등 실패 시 0 */
      DB.isStaff() && typeof DB.countPendingClaimSubmissions === 'function'
        ? DB.countPendingClaimSubmissions()
            .catch((e) => { console.warn('[claim pending] 대기 건수 조회 실패', e); return 0; })
        : Promise.resolve(0)
    ]);
    state.settings = settings;
    state.banner = banner;
    state.all = all;
    state.posts = posts;
    state.inquiries = inquiries;
    state.claimPending = Number(claimPending) || 0;
    state.iqPublic = pubInquiries;
    state.iqPublicFetchedAt = Date.now();
    renderAll();
    renderTexts();
    renderAuth();
    renderInquiry();
  }

  /* =================================================================
     헤더 / 텍스트
     ================================================================= */
  function renderTexts() {
    const s = state.settings;
    const bi = brandInfo(s);
    /* 헤더 로고는 좁은 영역이라 지사명만, 부제에 회사명·한 줄 소개 */
    $('#brandName').innerHTML = `${esc(bi.branch)}<em id="brandSub">${esc(bi.company)} · ${esc(bi.tagline)}</em>`;
    document.title = `${bi.full} · ${bi.tagline}`;
    $('#footBrand').innerHTML = `${esc(bi.full)} <span>· ${esc(bi.tagline)}</span>`;
    $('#footMeta').textContent = `보험모집 종사자 소속·명칭: ${bi.full} · 준법감시인 확인 완료 · © 2026 PRIME ASSET. All rights reserved.`;
    $('#statPosts').innerHTML = `${num(state.posts.length)}<s>건</s>`;
    $('#statConsults').innerHTML = `${esc(s.consults_count || '0')}<s>건</s>`;
    $('#statReply').innerHTML = `${esc(s.reply_minutes || '-')}<s>분</s>`;
    $('#heroNote').innerHTML = `<b>${esc(s.note_title || '지점 상담 시간')}</b>${esc(s.note_body || '').replace(/\n/g, '<br>')}`;
    $('#infoHours').textContent = s.hours || '-';
    $('#infoSat').textContent = s.saturday || '-';
    $('#infoAddr').textContent = branchAddress(s);
    const mgr = state.banner.filter((x) => x.role === 'branch_manager').length;
    const agents = state.banner.filter((x) => x.role === 'agent').length;
    $('#infoPeople').textContent = `지사장 ${mgr} · 설계사 ${agents}`;
    $('#staffCount').textContent = `${state.banner.length}인`;

    /* 연락처가 모두 자리표시(010-0000-0000·빈 오픈채팅)면 '바로 연결' 문구를 쓰지 않습니다 */
    const reachable = state.banner.some((x) =>
      (x.phone && !isPlaceholderPhone(x.phone)) || !isPlaceholderChat(x.open_chat_url));
    const lede = $('#heroLede'), sdesc = $('#staffDesc');
    if (lede) {
      lede.textContent = reachable
        ? '실손·진단·자동차 보상 사례를 지점 설계사 4인이 직접 정리합니다. 작성자 배지를 누르면 그 설계사에게 바로 연결됩니다.'
        : '실손·진단·자동차 보상 사례를 지점 설계사 4인이 직접 정리합니다. 상담 연결은 연락처 등록 후 열립니다.';
    }
    if (sdesc) {
      sdesc.innerHTML = reachable
        ? '지사장 1인 · 설계사 3인 · <b>오픈채팅 / 전화 / 문자</b>로 바로 연결'
        : '지사장 1인 · 설계사 3인 · <b>연락처 준비 중</b>';
    }
    const btn = $('#openChatAll');
    if (btn) btn.firstChild.textContent = `${state.banner.length}인 오픈채팅 입장\n            `;
  }

  function renderAuth() {
    const area = $('#authArea');
    const s = state.session;
    if (s && DB.isStaff()) {
      const role = s.role;
      const pending = state.inquiries.filter((x) => x.status === '접수').length;
      const claimPending = Number(state.claimPending) || 0;
      area.innerHTML = `
        <div class="hd-row hd-user">
          <span class="hd-who"><span class="role-hide">${esc(s.name || '직원')}</span><em>${esc(DB.roleLabel(role))}</em></span>
          <button class="btn-pvt" id="staffBoardBtn" type="button" title="직원 전용(대외비) 게시판으로 바로 가기" aria-label="직원 전용 대외비 게시판으로 바로 가기">🔒 대외비</button>
          <button class="btn-ghost btn-claiminbox" id="claimInboxBtn" type="button" aria-label="접수함${claimPending ? ' ' + claimPending + '건 대기' : ''}" title="고객이 보낸 간편청구 접수함">📥 접수함${claimPending ? ` <em>${claimPending}</em>` : ''}</button>
          <button class="btn-ghost btn-inbox" id="inboxBtn" type="button">문의함${pending ? ` <em>${pending}</em>` : ''}</button>
          <span class="hd-brk" aria-hidden="true"></span>
          <button class="btn-write" id="writeBtn" type="button">${I.plus}글쓰기</button>
          ${DB.isManager() ? `<button class="btn-ghost" id="settingsBtn" type="button">설정</button>` : ''}
          <button class="btn-ghost" id="pwBtn" type="button" title="내 로그인 비밀번호 변경" aria-label="비밀번호 변경">비번 변경</button>
          <button class="btn-ghost" id="logoutBtn" type="button">로그아웃</button>
        </div>
        <span class="hd-cap">${esc(DB.roleLabel(role))} 계정으로 로그인됨 · 🔒 대외비 · 간편 문의·접수함 확인 가능</span>`;
    } else {
      area.innerHTML = `
        <div class="hd-row">
          <button class="btn-login" id="loginBtn" type="button">
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="10.5" width="16" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></svg>
            직원 로그인
          </button>
        </div>
        <span class="hd-cap">직원 전용 · 로그인하면 글쓰기가 열립니다</span>`;
    }
    syncClaimStaff();
    syncScrollPad();
  }

  /* 📥 접수함 헤더 버튼 배지 숫자만 갱신 (헤더 전체를 다시 그리지 않아 포커스·스크롤이 유지됩니다) */
  function updateClaimPendingBadge(n) {
    state.claimPending = Math.max(0, Number(n) || 0);
    const btn = $('#claimInboxBtn');
    if (!btn) return;
    const c = state.claimPending;
    btn.innerHTML = `📥 접수함${c ? ` <em>${c}</em>` : ''}`;
    btn.setAttribute('aria-label', `접수함${c ? ' ' + c + '건 대기' : ''}`);
  }

  /* 헤더 📥 접수함 클릭 → #claim 뷰의 📥 접수된 청구함 탭으로 바로 이동 */
  function openClaimInbox() {
    if (!DB.isStaff()) { openLogin(); return; }
    showView('claim', { scroll: false });
    if (window.PRIME_CLAIM && typeof window.PRIME_CLAIM.setMode === 'function') window.PRIME_CLAIM.setMode('inbox');
    window.scrollTo(0, 0);
  }

  /* 헤더 🔒 대외비 클릭 → 게시판의 '🔒 직원 전용(대외비)' 탭으로 바로 이동 (직원 전용) */
  function openStaffBoard() {
    if (!DB.isStaff()) { openLogin(); return; }
    state.category = 'private';
    showView('board');
    renderAll();
  }

  /* 간편청구(#claim) 화면의 고객/직원 분기.
     · 비로그인(고객): PDF 저장(무료)만 — 전환 탭과 자동 팩스(준비중) UI는 숨김
     · 직원 로그인(지사장·설계사·관리자): 📄 청구서 작성 · PDF / 📠 자동 팩스 (준비중) / 📥 접수된 청구함 탭을 함께 노출 */
  function syncClaimStaff() {
    /* 앱 상태의 로그인 세션 기준 — 로그아웃 직후(DB.signOut 완료 전)에 헤더를 다시 그릴 때
       접수함에 직원 화면이 잠깐 남아 불필요한 조회가 나가지 않게 합니다 */
    const staff = !!(state.session && window.DB && DB.isStaff());
    const sec = $('#claim');
    if (sec) sec.setAttribute('data-staff', staff ? '1' : '0');
    if (window.PRIME_CLAIM && typeof window.PRIME_CLAIM.setStaff === 'function') {
      window.PRIME_CLAIM.setStaff(staff, DB.getSession ? DB.getSession() : null);
    } else {
      const tabs = $('#claimTabs');
      if (tabs) tabs.hidden = !staff;
      $$('#claim .claim-staff-only').forEach((el) => { el.hidden = !staff; });
    }
  }

  /* 고객용 간편청구 링크 복사 — 클립보드에 복사하고 버튼 상태(복사됐어요)로 알립니다 (alert 사용 안 함) */
  let claimCopyTimer = null;
  async function copyClaimLink() {
    const btn = $('#claimLinkCopy');
    const st = $('#claimLinkCopyState');
    const baseLabel = '고객용 간편청구 링크 복사';
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(CLAIM_SHARE_URL);
        ok = true;
      }
    } catch (e) { ok = false; }
    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = CLAIM_SHARE_URL;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed'; ta.style.left = '-9999px'; ta.style.top = '0';
        document.body.appendChild(ta);
        ta.focus(); ta.select();
        ok = document.execCommand('copy');
        ta.remove();
      } catch (e2) { ok = false; }
    }
    if (btn) {
      const lab = $('#claimLinkCopyLabel') || btn;
      btn.classList.toggle('copied', ok);
      lab.textContent = ok ? '복사됐어요 ✓' : baseLabel;
      clearTimeout(claimCopyTimer);
      claimCopyTimer = setTimeout(() => {
        btn.classList.remove('copied');
        lab.textContent = baseLabel;
        if (st) st.textContent = '';
      }, 2600);
    }
    if (st) st.textContent = ok ? '복사됐어요 — 카톡에 붙여넣어 보내세요.' : '복사가 막혔어요. 주소창의 링크를 복사해 주세요: ' + CLAIM_SHARE_URL;
    if (st && !ok) st.classList.add('err'); else if (st) st.classList.remove('err');
  }

  function focusBoard() {
    if (state.view === 'home') {
      const b = $('#board');
      if (b) b.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      scrollTopSmooth();
    }
  }

  function bindStatic() {
    $('#searchForm').addEventListener('submit', (e) => {
      e.preventDefault();
      state.q = $('#searchInput').value.trim();
      if (state.view !== 'home' && state.view !== 'board') showView('board');
      renderAll();
      focusBoard();
    });
    let t = null;
    $('#searchInput').addEventListener('input', (e) => {
      clearTimeout(t);
      t = setTimeout(() => {
        state.q = e.target.value.trim();
        if (state.view !== 'home' && state.view !== 'board') showView('board');
        renderAll();
      }, 220);
    });
    $('#searchReset').addEventListener('click', () => {
      $('#searchInput').value = '';
      state.q = '';
      if (state.view !== 'home' && state.view !== 'board') showView('board');
      renderAll();
    });
    /* 게시판 단독 화면의 검색창 */
    const bsForm = $('#boardSearchForm');
    if (bsForm) bsForm.addEventListener('submit', (e) => {
      e.preventDefault();
      state.q = $('#boardSearchInput').value.trim();
      const si = $('#searchInput');
      if (si) si.value = state.q;
      renderAll();
      scrollTopSmooth();
    });
    let t2 = null;
    const bsInput = $('#boardSearchInput');
    if (bsInput) bsInput.addEventListener('input', (e) => {
      clearTimeout(t2);
      t2 = setTimeout(() => {
        state.q = e.target.value.trim();
        const si = $('#searchInput');
        if (si) si.value = state.q;
        renderAll();
      }, 220);
    });
    $('#sortBtn').addEventListener('click', () => {
      state.sort = state.sort === 'recent' ? 'views' : 'recent';
      $('#sortBtn').textContent = state.sort === 'recent' ? '최신순 ▾' : '조회순 ▾';
      renderList();
      renderSide();
    });
    const onTabClick = (e) => {
      const btn = e.target.closest('[data-cat]');
      if (!btn) return;
      const wasBoard = state.view === 'board';
      state.category = btn.dataset.cat;
      showView('board', { scroll: !wasBoard });
      renderAll();
    };
    ['#tabs', '#boardTabs'].forEach((sel) => {
      const box = $(sel);
      if (box) box.addEventListener('click', onTabClick);
    });
    $('#openChatAll').addEventListener('click', openConsultList);
    document.addEventListener('click', (e) => {
      // 로그인 / 글쓰기 / 설정 / 로그아웃 / 문의함 (헤더는 매번 다시 그려지므로 위임)
      if (e.target.closest('#loginBtn')) openLogin();
      else if (e.target.closest('#writeBtn')) openWrite();
      else if (e.target.closest('#settingsBtn')) openSettings();
      else if (e.target.closest('#pwBtn')) openChangePassword();
      else if (e.target.closest('#logoutBtn')) doLogout();
      else if (e.target.closest('#inboxBtn')) showView('inquiry');
      else if (e.target.closest('#claimInboxBtn')) openClaimInbox();
      else if (e.target.closest('#staffBoardBtn')) openStaffBoard();
    });
    /* 간편청구 접수함(claim-app.js)에서 목록이 바뀌면 헤더 접수함 배지를 맞춥니다 */
    document.addEventListener('p227:claim-pending', (e) => {
      updateClaimPendingBadge(e && e.detail ? e.detail.count : 0);
    });
    // 설계사 카드 클릭 → 프로필
    $('#staffCards').addEventListener('click', (e) => {
      const ask = e.target.closest('[data-ask-staff]');
      if (ask) { e.stopPropagation(); openStaffInquiry(ask.dataset.askStaff); return; }
      if (e.target.closest('a,button')) return;
      const card = e.target.closest('[data-card-id]');
      if (card) openProfile(card.dataset.cardId);
    });
    $('#staffCards').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      if (e.target.closest('a,button')) return;
      const card = e.target.closest('[data-card-id]');
      if (card) { e.preventDefault(); openProfile(card.dataset.cardId); }
    });
    // 게시글 목록 / 작성자 배지
    $('#postList').addEventListener('click', (e) => {
      const who = e.target.closest('[data-who]');
      if (who) { e.stopPropagation(); openProfile(who.dataset.who); return; }
      const row = e.target.closest('[data-post]');
      if (row) openDetail(row.dataset.post);
    });
    $('#postList').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const row = e.target.closest('[data-post]');
      if (row) { e.preventDefault(); openDetail(row.dataset.post); }
    });
    $('#rankList').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-rank-post]');
      if (btn) openDetail(btn.dataset.rankPost);
    });
    $$('[data-foot]').forEach((b) => b.addEventListener('click', () => openInfo(b.dataset.foot)));
  }

  /* =================================================================
     탭 / 목록 / 사이드
     ================================================================= */
  function counts() {
    const base = state.posts.filter((p) => p.is_private ? DB.isStaff() : true);
    const c = { all: base.length };
    CATS.forEach((cat) => { c[cat.key] = base.filter((p) => p.category === cat.key).length; });
    c.private = base.filter((p) => p.is_private).length;
    return c;
  }

  function renderTabs() {
    const c = counts();
    let html = `<button type="button" class="tab ${state.category === 'all' ? 'on' : ''}" role="tab" aria-selected="${state.category === 'all'}" data-cat="all">전체 <em>${c.all}</em></button>`;
    CATS.forEach((cat) => {
      const on = state.category === cat.key;
      html += `<button type="button" class="tab ${on ? 'on' : ''}" role="tab" aria-selected="${on}" data-cat="${esc(cat.key)}">${esc(cat.key)} <em>${c[cat.key]}</em></button>`;
    });
    if (DB.isStaff()) {
      const on = state.category === 'private';
      html += `<button type="button" class="tab locked ${on ? 'on' : ''}" role="tab" aria-selected="${on}" data-cat="private">🔒 직원 전용(대외비) <em>${c.private}</em></button>`;
    }
    ['#tabs', '#boardTabs'].forEach((sel) => {
      const box = $(sel);
      if (!box) return;
      box.innerHTML = html;
      // 접근성: 선택된 탭으로 스크롤 (모바일 가로 스크롤)
      const on = box.querySelector('.tab.on');
      if (on && box.scrollWidth > box.clientWidth) {
        box.scrollLeft = Math.max(0, on.offsetLeft - 12);
      }
    });
  }

  function filtered() {
    let rows = state.posts.filter((p) => (!p.is_private || DB.isStaff()));
    if (state.category === 'private') rows = rows.filter((p) => p.is_private);
    else if (state.category !== 'all') rows = rows.filter((p) => p.category === state.category);
    if (state.q) {
      const q = state.q.toLowerCase();
      rows = rows.filter((p) =>
        (p.title || '').toLowerCase().includes(q) ||
        (p.summary || '').toLowerCase().includes(q) ||
        (p.body || '').toLowerCase().includes(q));
    }
    rows.sort((a, b) => state.sort === 'views'
      ? (b.views || 0) - (a.views || 0)
      : new Date(b.created_at) - new Date(a.created_at));
    return rows;
  }

  function renderAll() {
    // 권한이 바뀌면(로그아웃 등) 접근할 수 없는 카테고리는 전체로 되돌립니다.
    if (state.category === 'private' && !DB.isStaff()) state.category = 'all';
    renderTabs();
    renderList();
    renderRank();
    renderFilter();
    $('#searchReset').classList.toggle('on', !!state.q);
    const bsi = $('#boardSearchInput');
    if (bsi && bsi.value !== state.q) bsi.value = state.q;
    // 상단 메뉴 활성 표시 동기화
    syncNav();
  }

  function syncNav() {
    let hiddenActive = false;
    $$('.nav button[data-nav]').forEach((b) => {
      const k = b.dataset.nav;
      let active;
      if (k === 'home') active = state.view === 'home';
      else if (k === 'about') active = state.view === 'about';
      else if (TOOL_VIEWS.indexOf(k) >= 0) active = state.view === k;
      else active = state.view === 'board' && ((k === state.category) || (k === 'all' && state.category === 'all'));
      b.classList.toggle('on', active);
      if (active && !b.classList.contains('nav-core')) hiddenActive = true;
    });
    const more = $('#navMore');
    if (more) {
      more.classList.toggle('has-on', hiddenActive);
      if (!hiddenActive) more.removeAttribute('aria-label');
      else more.setAttribute('aria-label', '전체 메뉴 (펼쳐진 메뉴 중 현재 화면이 있습니다)');
    }
  }

  /* 모바일 ≤760px: `☰ 전체 메뉴` 펼치기·접기 (나머지 8개 메뉴를 2열 그리드로 펼칩니다) */
  function setNavMenu(open) {
    const nav = document.querySelector('.nav');
    const btn = $('#navMore');
    if (!nav || !btn) return;
    const on = !!open;
    nav.classList.toggle('open', on);
    btn.setAttribute('aria-expanded', on ? 'true' : 'false');
  }

  function renderFilter() {
    const bar = $('#filterBar');
    const bits = [];
    if (state.q) bits.push(`<span class="chip">‘${esc(state.q)}’ 검색 <button type="button" data-clear="q" aria-label="검색어 지우기">×</button></span>`);
    if (state.category !== 'all') {
      const label = state.category === 'private' ? '🔒 직원 전용(대외비)' : state.category;
      bits.push(`<span class="chip">${esc(label)} <button type="button" data-clear="cat" aria-label="카테고리 해제">×</button></span>`);
    }
    bar.innerHTML = bits.join('') + (bits.length ? `<span>${filtered().length}건</span>` : '');
    bar.classList.toggle('on', bits.length > 0);
    $$('[data-clear]', bar).forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.clear === 'q') { state.q = ''; $('#searchInput').value = ''; }
      else state.category = 'all';
      renderAll();
    }));
  }

  function renderList() {
    const rows = filtered();
    const box = $('#postList');
    if (!rows.length) {
      box.innerHTML = `<div class="empty">${I.empty}<b>${state.q ? '검색 결과가 없습니다' : '아직 게시글이 없습니다'}</b>${
        state.q ? '다른 검색어로 찾아보시거나 카테고리를 바꿔 보세요.' : (DB.isStaff() ? '글쓰기 버튼으로 첫 글을 남겨 보세요.' : '지점 설계사가 정보를 정리해 올리면 이곳에 보입니다.')
      }</div>`;
      return;
    }
    box.innerHTML = rows.map((p) => {
      const a = authorOf(p.author_id) || { name: '지점', title: '', role: 'agent' };
      return `
      <article class="row" data-post="${esc(p.id)}" tabindex="0" role="button" aria-label="${esc(p.title)}">
        <div class="row-main">
          <div class="row-top">
            <span class="tag ${catCls(p.category)}">${esc(p.category)}</span>
            ${p.is_private ? `<span class="lock">${I.lock}직원 전용</span>` : ''}
            <span class="ttl">${esc(p.title)}</span>
            <button type="button" class="who" data-who="${esc(p.author_id)}" title="${esc(a.name)} 상담 연결">
              <i>${esc(initial(a.name))}</i>${esc(a.name)} ${esc((a.title || '').split('·')[0].trim())} <u>↗</u>
            </button>
          </div>
          <div class="sum">${esc(p.summary || String(p.body || '').split('\n')[0])}</div>
        </div>
        <div class="row-meta"><b>조회 ${num(p.views)}</b><br>${fmtDate(p.created_at)}</div>
      </article>`;
    }).join('');
  }

  function renderRank() {
    const rows = state.posts.filter((p) => (!p.is_private || DB.isStaff()))
      .slice().sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 5);
    const box = $('#rankList');
    if (!rows.length) { box.innerHTML = '<div class="info"><span>아직 집계된 글이 없습니다</span></div>'; return; }
    box.innerHTML = rows.map((p, i) => `
      <button type="button" class="rank" data-rank-post="${esc(p.id)}">
        <b>${i + 1}</b>
        <i><p>${esc(p.title)}</p><s>${num(p.views)} · ${esc(p.category)}</s></i>
      </button>`).join('');
  }

  function renderSide() { renderRank(); }

  function renderStaff() {
    const box = $('#staffCards');
    if (!state.banner.length) {
      box.innerHTML = '<div class="empty">설계사 정보를 불러오지 못했습니다.</div>';
      return;
    }
    box.innerHTML = state.banner.map((s) => {
      const lead = s.role === 'branch_manager';
      return `
      <article class="card ${lead ? 'lead' : ''} card-open" data-card-id="${esc(s.id)}" tabindex="0" role="button" aria-label="${esc(s.name)} 상담 연결">
        ${lead ? `<span class="badge">${I.crown}지사장</span>` : ''}
        <div class="top">
          <div class="ava">${esc(initial(s.name))}</div>
          <div><div class="nm">${esc(s.name)}</div><div class="rl">${esc(s.title || DB.roleLabel(s.role))}</div></div>
        </div>
        <div class="sp">${esc(s.specialty || '')}</div>
        <div class="btns">${contactBtns(s)}</div>
        <button type="button" class="cb-ask" data-ask-staff="${esc(s.id)}" aria-label="${esc(s.name)} 설계사에게 1분 간편 문의 남기기">💬 이 설계사에게 문의</button>
      </article>`;
    }).join('');
  }

  /* =================================================================
     설계사 프로필 / 상담 모달
     ================================================================= */
  function consultCard(staff) {
    if (!staff) return '';
    if (isContactless(staff)) {
      return `
      <div class="consult">
        <div class="ct">이 글 작성자</div>
        <div class="cm">
          <div class="ava">${esc(initial(staff.name))}</div>
          <div class="ci"><b>${esc(staff.name)}</b><span>${esc(staff.title || DB.roleLabel(staff.role))}</span></div>
        </div>
        <div class="cbtns" style="grid-template-columns:1fr">
          <button class="cb" type="button" data-consult-list>상담 설계사 4인 보기</button>
        </div>
      </div>`;
    }
    return `
      <div class="consult">
        <div class="ct">이 글 쓴 설계사에게 바로 상담</div>
        <div class="cm">
          <div class="ava">${esc(initial(staff.name))}</div>
          <div class="ci">
            <b>${esc(staff.name)}</b>
            <span>${esc(staff.title || DB.roleLabel(staff.role))} · ${esc(staff.specialty || '')}</span>
          </div>
        </div>
        <div class="cbtns">${contactBtns(staff)}</div>
      </div>`;
  }

  function openProfile(id, push) {
    const staff = authorOf(id);
    if (!staff) return;
    const isLead = staff.role === 'branch_manager';
    const isAdmin = staff.role === 'admin';
    openModal({
      size: 'narrow',
      title: isAdmin ? '사이트 관리자' : '상담 설계사',
      sub: isAdmin ? '관리자는 상담 배너에 표시되지 않습니다.' : '아래 버튼으로 바로 연결됩니다.',
      html: `
        <div class="pf-top">
          <div class="ava">${esc(initial(staff.name))}</div>
          <div class="pi">
            <h4>${esc(staff.name)} ${isLead ? '<span class="badge" style="position:static">' + I.crown + '지사장</span>' : ''}</h4>
            <div class="pl">${esc(staff.title || DB.roleLabel(staff.role))}</div>
          </div>
        </div>
        <div class="pf-sp">${esc(staff.specialty || '전문 분야가 등록되지 않았습니다.')}</div>
        ${isContactless(staff)
          ? `<p class="pf-note" style="margin-top:14px">사이트 관리자는 상담 배너에 표시되지 않습니다. 상담은 지점 설계사에게 연결해 주세요.</p>
             <div class="pf-acts" style="grid-template-columns:1fr">
               <button class="btn btn-navy" type="button" data-consult-list>상담 설계사 4인 보기</button>
             </div>`
          : `<div class="pf-info"><span>전화</span><b>${esc(staff.phone || '-')}</b></div>
             <div class="pf-info"><span>오픈채팅</span><b>${isPlaceholderChat(staff.open_chat_url) ? '미등록 (지사장 설정에서 등록)' : '등록됨'}</b></div>
             <div class="pf-acts">${contactBtns(staff, 'btn btn-line')}</div>`}
        <p class="pf-note">상담은 보험설계사와의 개별 상담으로 진행되며, 특정 상품의 모집·권유가 아닙니다. 계약 체결 여부는 고객 본인의 판단에 따릅니다.</p>`,
      mount: (body) => {
        const acts = body.querySelector('.pf-acts');
        if (acts) {
          const first = acts.querySelector('[data-contact="chat"]');
          if (first) { first.classList.remove('btn-line'); first.classList.add('btn-navy'); }
        }
        const go = body.querySelector('[data-consult-list]');
        if (go) go.addEventListener('click', () => openConsultList());
      }
    }, push);
  }

  function contactMini(staff) {
    if (!staff) return '';
    const tel = String(staff.phone || '').replace(/[^\d+]/g, '');
    const chat = safeUrl(staff.open_chat_url) || '#';
    return `<div class="mini-acts">
      <a class="mini fill" href="${esc(chat)}" target="_blank" rel="noopener noreferrer" data-contact="chat" data-id="${esc(staff.id)}" aria-label="${esc(staff.name)} 오픈채팅">${I.chat}</a>
      <a class="mini" href="tel:${esc(tel)}" data-contact="tel" data-id="${esc(staff.id)}" aria-label="${esc(staff.name)} 전화">${I.phone}</a>
      <a class="mini" href="sms:${esc(tel)}" data-contact="sms" data-id="${esc(staff.id)}" aria-label="${esc(staff.name)} 문자">${I.sms}</a>
    </div>`;
  }

  function openConsultList() {
    const staff = state.banner;
    openModal({
      title: '상담 설계사 연결',
      sub: '원하는 설계사에게 오픈채팅·전화·문자로 바로 연결됩니다.',
      html: `<div class="staff-pick">${staff.map((s) => `
        <div class="staff-row" style="cursor:default">
          <div class="ava">${esc(initial(s.name))}</div>
          <div class="sr"><b>${esc(s.name)} ${s.role === 'branch_manager' ? '<span class="rolepill">지사장</span>' : ''}</b><span>${esc(s.title || '')} · ${esc(s.specialty || '')}</span></div>
          ${contactMini(s)}
        </div>`).join('')}</div>
        <p class="pf-note">평일 상담 ${esc(state.settings.hours || '')} · ${esc(state.settings.saturday || '')}</p>`
    });
  }

  /* =================================================================
     내 보험 셀프 점검 — 방문자용
     · 입력값은 서버·DB·localStorage 어디에도 저장하지 않고
       이 브라우저 메모리에서만 계산합니다.
     ================================================================= */
  const QC_META = {
    cancer: { label: '암 진단비', w: 14, need: '특약별 진단비 금액과 소액암·유사암 지급 비율을 확인해 보세요.' },
    brain: { label: '뇌혈관질환 진단비', w: 10, need: '뇌졸중·뇌출혈 등 지급 대상 질환과 진단 조건을 확인해 보세요.' },
    heart: { label: '허혈성 심장질환 진단비', w: 10, need: '협심증·심근경색 지급 대상과 진단 조건을 확인해 보세요.' },
    surgery: { label: '수술비(질병·상해)', w: 8, need: '1~5종 수술 분류 기준과 수술비 특약 가입 여부를 확인해 보세요.' },
    silson: { label: '실손의료비', w: 16, need: '가입한 세대의 자기부담률과 비급여 특약 가입 여부를 확인해 보세요.' },
    highcost: { label: '표적·면역항암 등 고액 치료비', w: 9, need: '표적항암약물·방사선·로봇수술 등 최신 치료 특약의 가입 여부와 지급 한도를 확인해 보세요.' },
    care: { label: '간병인·치매(장기요양)', w: 9, need: '간병인 사용일당·간호간병통합서비스·장기요양등급 보장 여부를 확인해 보세요.' },
    driver: { label: '운전자보험', w: 8, need: '교통사고처리지원금 한도와 변호사선임비·무보험차상해 특약을 확인해 보세요.' },
    liability: { label: '일상생활배상책임', w: 6, need: '가족 단위 보장 여부와 보상 한도를 확인해 보세요.' },
    disability: { label: '후유장해(질병·상해)', w: 10, need: '장해율 3%부터 지급되는지와 지급률표를 확인해 보세요.' }
  };

  const QC_TIERS = [
    { min: 85, t: '핵심 보장이 두루 갖춰져 있습니다', d: '체크하신 항목은 대체로 갖춰져 있습니다. 금액과 지급 조건이 충분한지는 증권과 약관에서 한 번 더 확인해 보세요.' },
    { min: 65, t: '큰 틀은 갖췄고, 몇 가지는 확인이 필요합니다', d: '주요 보장은 갖추신 편입니다. 체크하지 않은 항목의 가입 여부와 금액을 증권에서 확인해 보세요.' },
    { min: 45, t: '점검해 볼 항목이 여럿 있습니다', d: '체크하지 않은 항목이 여럿 있습니다. 가입이 없을 수도 있고, 있어도 기억나지 않을 수 있으니 증권에서 확인해 보세요.' },
    { min: 0, t: '기본 보장부터 확인해 보시면 좋겠습니다', d: '체크된 항목이 적습니다. 지금 가입한 보장을 먼저 확인하고, 궁금한 점은 설계사에게 물어보세요.' }
  ];

  const QC_HIST = {
    none: '',
    family: '가족력(암·뇌·심장 등)이 있다고 답하셨습니다. 진단비 보장 금액과 함께 정기 검진 일정을 확인해 보세요.',
    hospital: '최근 5년 내 입원·수술·통원 이력이 있다고 답하셨습니다. 새 계약이나 보장 변경 시 알릴 의무(질문표)를 확인하고, 기존 계약의 청구 누락이 없는지도 함께 확인해 보세요.',
    both: '가족력과 최근 5년 병원 이용이 모두 있다고 답하셨습니다. 진단비 금액·정기 검진과 함께, 새 계약 시 알릴 의무(질문표) 내용을 확인해 보세요.'
  };

  function scrollTopSmooth() {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, left: 0, behavior: reduce ? 'auto' : 'smooth' });
  }

  /* 메뉴 전환: 헤더는 그대로 두고 본문 영역(VIEWS[name] 섹션들)만 보여 줍니다 */
  function showView(name, opts) {
    if (!VIEWS[name]) name = 'home';
    state.view = name;
    const show = VIEWS[name];
    VIEW_SECS.forEach((sel) => {
      const el = $(sel);
      if (el) el.hidden = show.indexOf(sel) < 0;
    });
    const tools = $('#boardTools');
    if (tools) tools.hidden = name !== 'board';
    document.body.setAttribute('data-view', name);
    syncNav();
    /* 공유 링크용 해시 (#claimdocs · #newyear …). 도구·소개 화면일 때만 붙입니다. */
    if (!opts || opts.hash !== false) {
      try {
        const base = location.pathname + location.search;
        /* 간편청구를 전용 링크(#claim?agent=kim)로 연 경우에는 그 링크를 유지합니다 */
        const hashName = (name === 'claim' && state.claimAgentParam)
          ? 'claim?agent=' + encodeURIComponent(state.claimAgentParam)
          : name;
        history.replaceState(null, '', HASH_VIEWS.indexOf(name) >= 0 ? '#' + hashName : base);
      } catch (e) { /* 파일 모드 등 해시를 바꿀 수 없는 환경은 건너뜁니다 */ }
    }
    /* 화면을 바꾸면 스크롤을 맨 위(헤더 아래 첫 화면)로 되돌립니다 */
    /* 간편청구 화면은 로그인 상태에 따라 1안/2안 탭을 숨기거나 보여 줍니다 */
    if (name === 'claim') syncClaimStaff();
    if (!opts || opts.scroll !== false) scrollTopSmooth();
    /* 홈 화면에 들어오면 최근 문의 카드를 최신 상태로 맞춥니다 */
    if (name === 'home') { renderHomeInquiries(); refreshHomeInquiriesQuiet(); }
  }

  function qcSetStep(n) {
    state.qcStep = n;
    [1, 2, 3].forEach((i) => {
      const pane = $('#qcPane' + i);
      if (pane) { pane.hidden = i !== n; }
      const dot = $('.qc-steps [data-dot="' + i + '"]');
      if (dot) {
        dot.classList.toggle('on', i === n);
        dot.classList.toggle('done', i < n);
      }
    });
  }

  function qcGenNote() {
    const radio = $('input[name="qcGen"]:checked');
    const box = $('#qcGenNote');
    if (!box) return;
    if (!radio) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = '<b>' + esc(radio.dataset.name) + ' — ' + esc(radio.dataset.line) + '</b>' + esc(radio.dataset.note);
  }

  function qcRenderResult() {
    const checked = $$('input[name="qcChk"]:checked').map((x) => x.value);
    const score = checked.reduce((s, v) => s + ((QC_META[v] || {}).w || 0), 0);
    const tier = QC_TIERS.find((t) => score >= t.min) || QC_TIERS[QC_TIERS.length - 1];
    const histEl = $('input[name="qcHist"]:checked');
    const hist = histEl ? histEl.value : 'none';
    const genEl = $('input[name="qcGen"]:checked');
    const need = Object.keys(QC_META).filter((k) => checked.indexOf(k) < 0);

    const okHtml = checked.length
      ? checked.map((k) => '<li><b>' + esc(QC_META[k].label) + '</b></li>').join('')
      : '<li class="qcr-empty">체크된 항목이 없습니다. 증권에서 가입 보장을 한 번 확인해 보세요.</li>';
    const needHtml = need.length
      ? need.map((k) => '<li><b>' + esc(QC_META[k].label) + '</b><span>' + esc(QC_META[k].need) + '</span></li>').join('')
      : '<li class="qcr-empty">체크되지 않은 항목이 없습니다. 금액과 지급 조건만 증권에서 확인해 보세요.</li>';

    const genHtml = genEl
      ? '<div class="qcr-hint"><b>' + esc(genEl.dataset.name) + ' 실손보험 메모</b> ' + esc(genEl.dataset.line) + ' ' + esc(genEl.dataset.note) + '</div>'
      : '';
    const histHtml = QC_HIST[hist] ? '<div class="qcr-hint"><b>가족력 · 병원 이용</b> ' + esc(QC_HIST[hist]) + '</div>' : '';

    $('#qcResult').innerHTML = `
      <div class="qc-head">
        <span class="qc-no">STEP 03</span>
        <h3>내 보험 셀프 점검 결과</h3>
        <p>체크하신 내용만으로 정리한 참고 결과입니다. 실제 보장은 증권과 약관으로 확인해 주세요.</p>
      </div>

      <div class="qcr-top">
        <div class="qcr-score">
          <div class="donut" style="--p:${score}"><span><b>${score}</b><s>/100</s></span></div>
          <div class="qcr-cap">준비도 점검 점수<br>(보장 충분도 평가 아님)</div>
        </div>
        <div class="qcr-sum">
          <span class="qcr-eyebrow">CHECK RESULT</span>
          <h3>${esc(tier.t)}</h3>
          <p>${esc(tier.d)}</p>
          <div class="qcr-tags">
            <span class="qcr-tag">체크 <b>${checked.length}</b>개</span>
            <span class="qcr-tag">확인 필요 <b>${need.length}</b>개</span>
            <span class="qcr-tag">${esc(genEl ? genEl.dataset.name : '실손 세대 미확인')}</span>
          </div>
        </div>
      </div>

      <div class="qcr-cols">
        <div class="qcr-box ok">
          <div class="bt"><i></i>잘 챙긴 부분 (${checked.length})</div>
          <ul>${okHtml}</ul>
        </div>
        <div class="qcr-box need">
          <div class="bt"><i></i>점검이 필요한 항목 (${need.length})</div>
          <ul>${needHtml}</ul>
        </div>
      </div>

      ${genHtml}
      ${histHtml}

      <div class="qcr-cta">
        <div class="cl">
          <b>점검 결과로 지점 설계사님께 편하게 물어보기</b>
          <p>점검 내용을 보내실 필요 없습니다. "이런 항목이 기억나지 않는다" 정도로 말씀하셔도 됩니다.</p>
        </div>
        <div class="acts">
          <button class="qbtn" type="button" id="qcAsk">설계사님께 물어보기
            <svg viewBox="0 0 24 24" aria-hidden="true" style="width:11px;height:11px;stroke:#20180A;stroke-width:2;fill:none"><path d="M9 5l7 7-7 7"/></svg>
          </button>
          <button class="qbtn ghost" type="button" id="qcConsult">오픈채팅·전화·문자</button>
        </div>
      </div>

      <div class="qcr-privacy">${I.lock}
        <span><b>입력값은 저장되지 않습니다.</b> 체크하신 내용은 서버·데이터베이스로 전송되지 않고 이 브라우저 안에서만 계산되며, 새로고침하면 사라집니다. 회원가입도 없습니다.</span>
      </div>

      <div class="qcr-foot">
        <p>이 점검은 체크한 항목의 비중을 합산한 참고용 안내입니다. 보장의 충분함이나 보험금 지급을 판단한 결과가 아니며, 실제 보장 여부·지급 조건은 가입하신 상품의 약관·특약과 진료 내용에 따라 다릅니다. 점수는 보험사·설계사에게 전달되지 않습니다.</p>
        <button class="qc-back" type="button" id="qcAgain">다시 점검하기</button>
        <button class="qc-back" type="button" id="qcEdit">2단계로 돌아가기</button>
      </div>`;

    const ask = $('#qcAsk');
    if (ask) ask.addEventListener('click', () => {
      showView('about');
      const prof = $('#profiles');
      prof.classList.add('qc-flash');
      setTimeout(() => prof.classList.remove('qc-flash'), 2600);
      toast('지점 설계사 카드의 오픈채팅·전화·문자로 편하게 물어보세요.');
    });
    const consult = $('#qcConsult');
    if (consult) consult.addEventListener('click', () => openConsultList());
    const again = $('#qcAgain');
    if (again) again.addEventListener('click', () => { qcReset(); scrollTopSmooth(); });
    const edit = $('#qcEdit');
    if (edit) edit.addEventListener('click', () => qcSetStep(2));
  }

  function qcReset() {
    $$('input[name="qcGen"]').forEach((x) => { x.checked = false; x.closest('.qc-gen').classList.remove('on'); });
    $$('input[name="qcChk"]').forEach((x) => { x.checked = false; x.closest('.qc-item').classList.remove('on'); });
    $$('input[name="qcHist"]').forEach((x, i) => {
      x.checked = i === 0;
      x.closest('.qc-hist').classList.toggle('on', i === 0);
    });
    const box = $('#qcGenNote');
    if (box) { box.hidden = true; box.innerHTML = ''; }
    qcSetStep(1);
    state.qcStep = 1;
  }

  function bindSelfCheck() {
    const teaser = $('#qcTeaserBtn');
    if (teaser) teaser.addEventListener('click', () => showView('selfcheck'));

    const gens = $('#qcGens');
    if (gens) gens.addEventListener('change', (e) => {
      if (!e.target.matches('input[name="qcGen"]')) return;
      $$('.qc-gen', gens).forEach((l) => l.classList.toggle('on', l.querySelector('input').checked));
      qcGenNote();
    });

    const pane2 = $('#qcPane2');
    if (pane2) pane2.addEventListener('change', (e) => {
      const t = e.target;
      if (t.matches('input[name="qcChk"]')) t.closest('.qc-item').classList.toggle('on', t.checked);
      if (t.matches('input[name="qcHist"]')) {
        $$('.qc-hist', pane2).forEach((l) => l.classList.toggle('on', l.querySelector('input').checked));
      }
    });

    const next1 = $('#qcNext1');
    if (next1) next1.addEventListener('click', () => {
      if (!$('input[name="qcGen"]:checked')) { toast('실손보험 세대를 먼저 선택해 주세요. 모르시면 ‘잘 모름’을 골라 주세요.'); return; }
      qcSetStep(2);
      scrollTopSmooth();
    });
    const back2 = $('#qcBack2');
    if (back2) back2.addEventListener('click', () => qcSetStep(1));
    const next2 = $('#qcNext2');
    if (next2) next2.addEventListener('click', () => {
      qcRenderResult();
      qcSetStep(3);
      scrollTopSmooth();
    });

    // 기본 상태
    $$('input[name="qcHist"]').forEach((x, i) => x.closest('.qc-hist').classList.toggle('on', i === 0 && x.checked));
  }

  /* =================================================================
     실손 유지 vs 5세대 전환 비교기
     · 입력값은 서버·DB·localStorage 어디에도 저장하지 않고
       이 브라우저 메모리에서만 계산합니다.
     · 5세대 실손 수치는 2026.5.6 출시 기준 공개 자료를 근거로 한 추정입니다.
     ================================================================= */
  const SL_GEN = {
    1: { name: '1세대', factor: [0.22, 0.27], self: 0.10, line: '보험료가 높은 대신 자기부담이 낮은 세대' },
    2: { name: '2세대', factor: [0.31, 0.37], self: 0.20, line: '표준화 약관 · 비급여도 기본 보장' },
    3: { name: '3세대', factor: [0.50, 0.62], self: 0.30, line: '3대 비급여 특약 분리 · 자기부담 30%' },
    4: { name: '4세대', factor: [0.65, 0.75], self: 0.30, line: '급여·비급여 분리 · 재가입 5년' }
  };

  // 연간 비급여 진료비와 그중 도수·체외충격파·비급여 주사(5세대 보장 제외) 비중의 가정값입니다.
  const SL_FREQ = {
    low: { name: '거의 안 감', spend: 200000, excl: 0.15 },
    mid: { name: '연 1~2회', spend: 800000, excl: 0.40 },
    high: { name: '자주 감 · 도수·주사', spend: 3000000, excl: 0.70 }
  };

  const SL_ROWS = [
    { l: '비중증 비급여 자기부담',
      v: { 1: '0~20% (회사·상품별)', 2: '20% 수준', 3: '30% (3대 비급여 특약)', 4: '30% (통원 Max[30%, 3만원])' },
      n: '50% (통원 Max[50%, 5만원])' },
    { l: '비급여 연간 보장한도',
      v: { 1: '상품별 (사실상 제한 없음)', 2: '상품별 (급여·비급여 합산)', 3: '비급여 연 5,000만원 수준', 4: '비급여 연 5,000만원 · 통원 회당 20만원' },
      n: '연 1,000만원 · 통원 일당 20만원 · 입원 회당 300만원' },
    { l: '도수·체외충격파·비급여 주사',
      v: { 1: '보장 (자기부담 낮음)', 2: '기본 보장에 포함된 상품형이 있음', 3: '특약 가입 시 보장 (횟수·금액 한도)', 4: '보장 (특약, 한도 내)' },
      n: '보장 제외 — 전액 본인 부담' },
    { l: '중증 비급여 (암·뇌·심장)',
      v: { 1: '보장', 2: '보장', 3: '보장', 4: '보장' },
      n: '연 5,000만원 · 자기부담 30%' },
    { l: '통원 자기부담 최소금액',
      v: { 1: '없음~2만원 (상품별)', 2: '1~2만원', 3: '2만원', 4: '3만원' },
      n: '5만원 (비중증 기준)' },
    { l: '급여 통원 자기부담',
      v: { 1: '0~20% (상품별)', 2: '20%', 3: '20%', 4: 'Max[20%, 1·2만원]' },
      n: 'Max[건보 본인부담률, 20%, 1·2만원]' },
    { l: '임신·출산·발달장애 급여',
      v: { 1: '상품별', 2: '상품별', 3: '상품별', 4: '대개 보장 없음' },
      n: '신규 보장' },
    { l: '재가입 주기',
      v: { 1: '재가입 조항 없는 계약이 다수', 2: '15년 (초기 계약은 조항 없음)', 3: '15년', 4: '5년 (2026.7월부터 순차 재가입)' },
      n: '5년' },
    { l: '중증 입원 자기부담 상한',
      v: { 1: '없음', 2: '없음', 3: '없음', 4: '없음' },
      n: '상급·종합병원 입원 연 500만원' }
  ];

  function wonKo(n) {
    const v = Math.round(Math.abs(n) / 1000) * 1000;
    if (v === 0) return '0원';
    const man = Math.floor(v / 10000);
    const cheon = Math.floor((v % 10000) / 1000);
    let s = '';
    if (man) s += man + '만';
    if (cheon) s += (man ? ' ' : '') + cheon + '천';
    return s + '원';
  }

  function slRun() {
    const genEl = $('input[name="slGen"]:checked');
    const premEl = $('#slPrem');
    const freqEl = $('input[name="slFreq"]:checked');
    if (!genEl) {
      toast('현재 가입한 실손 세대를 먼저 선택해 주세요.');
      $('#slGens').scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const prem = Number(String(premEl.value || '').replace(/[^\d]/g, ''));
    if (!prem || prem < 1000) {
      toast('월 실손 보험료를 입력해 주세요. 구간 버튼을 눌러도 됩니다.');
      premEl.focus({ preventScroll: true });
      premEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    state.sl = { gen: Number(genEl.value), prem, freq: freqEl ? freqEl.value : 'low' };
    slRender();
    const res = $('#slResult');
    res.hidden = false;
    $('#slForm').hidden = true;
    res.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function slRender() {
    const { gen, prem, freq } = state.sl;
    const g = SL_GEN[gen] || SL_GEN[1];
    const f = SL_FREQ[freq] || SL_FREQ.low;

    const annual = prem * 12;
    const mlo = prem * g.factor[0];
    const mhi = prem * g.factor[1];
    const midM = (mlo + mhi) / 2;
    const lo = mlo * 12;
    const hi = mhi * 12;
    const mid = midM * 12;
    const disc = (gen === 1 || gen === 2) ? mid / 2 : null;
    const oldSelf = f.spend * g.self;
    const newSelf = f.spend * (f.excl + (1 - f.excl) * 0.5);
    const oldTotal = annual + oldSelf;
    const newTotal = mid + newSelf;
    const newTotalD = disc == null ? null : disc + newSelf;
    const save = oldTotal - newTotal;
    const saveD = newTotalD == null ? null : oldTotal - newTotalD;
    const maxTotal = Math.max(oldTotal, newTotal);
    const bar = (v) => Math.max(6, Math.round((v / maxTotal) * 100));

    /* ---------------- 결론 ---------------- */
    let vcls, vtitle, vdesc;
    if (save >= 300000) {
      vcls = 'good';
      vtitle = '지금 조건이라면 전환 쪽이 유리할 수 있습니다';
      vdesc = `연간 보험료가 약 <b>${wonKo(annual - mid)}</b> 줄고, 비급여 본인부담은 약 <b>${wonKo(newSelf - oldSelf)}</b> 늘어납니다. 두 가지를 합치면 연 약 <b>${wonKo(save)}</b>이 남습니다. 중증(암·뇌·심장) 비급여 보장은 그대로 두고 가벼운 비급여의 자기부담만 키운 구조라, 병원 이용이 적은 편이면 검토해 볼 만합니다.`;
    } else if (save >= 0) {
      vcls = 'warn';
      vtitle = save >= 100000
        ? '이득이 크지 않습니다 — 숫자를 한 번 더 확인하세요'
        : '절감 폭이 작습니다 — 보장 축소만큼 이득인지 보세요';
      vdesc = `보험료로 약 <b>${wonKo(annual - mid)}</b>을 아끼지만 비급여 본인부담이 약 <b>${wonKo(newSelf - oldSelf)}</b> 늘어, 합치면 연 약 <b>${wonKo(save)}</b> 남는 정도입니다. 큰 차이가 아니니 최근 2~3년 보험금 수령 내역과 앞으로 예정된 치료를 확인한 뒤 정하세요.`;
    } else {
      vcls = 'bad';
      vtitle = '지금은 유지 쪽이 나을 수 있습니다';
      vdesc = `보험료로 약 <b>${wonKo(annual - mid)}</b>을 아끼지만 비급여 본인부담이 약 <b>${wonKo(newSelf - oldSelf)}</b> 늘어, 합치면 연 약 <b>${wonKo(-save)}</b> 더 나갑니다. 도수·주사치료를 줄일 계획이 아니라면 지금은 유지가 낫습니다.` +
        (gen === 1 || gen === 2 ? ' 기존 계약을 유지하면서 보험료를 낮추는 선택형 할인 특약도 함께 비교해 보세요.' : '');
    }
    if (disc != null) {
      vdesc += saveD >= 0
        ? ` 계약전환 할인 대상(2013.3 이전·재가입 조항 없음)이라면 3년 동안은 연 약 <b>${wonKo(saveD)}</b>이 절감됩니다. 3년 뒤 정상 보험료로 돌아오면 위 계산과 같아집니다.`
        : ` 계약전환 할인 대상(2013.3 이전·재가입 조항 없음)이라도 3년 동안 연 약 <b>${wonKo(-saveD)}</b>을 더 부담합니다. 3년 뒤에는 차이가 더 커집니다.`;
    }

    const genNote = {
      1: '1세대는 재가입 조항이 없는 계약이 많아, 전환하지 않으면 지금 조건을 계속 유지할 수 있습니다. 다만 보험료는 해마다 올라갑니다(2026년 실손보험료 평균 7.8% 인상).',
      2: '초기 2세대(2013년 3월 이전·재가입 조항 없음)는 계약전환 할인 대상입니다. 신청 기간은 2026년 11월 23일 ~ 2027년 5월 22일입니다.',
      3: '3세대는 재가입 주기 15년입니다. 재가입 시점이 다가오면 그때 판매 중인 상품으로 바뀌므로, 그 전까지는 지금 조건이 유지됩니다.',
      4: '4세대는 재가입 주기 5년이라 지금 유지해도 재가입 때 5세대로 바뀝니다. 보험사 재가입 안내문의 유예기간을 꼭 확인하세요.'
    }[gen];

    /* ---------------- 주의 · 분쟁 포인트 ---------------- */
    const warns = [];
    warns.push({ t: '한 번 넘어가면 되돌리기 어렵습니다', hot: true,
      d: '전환 청약 후 3개월 안이면 그사이 보험금 지급사유가 생겨도 철회할 수 있고, 지급사유가 없으면 6개월까지 철회됩니다. 다만 철회는 계약자별 1회뿐이고, 철회한 뒤 다시 5세대로 가려면 심사를 거쳐야 합니다. 3개월·6개월 되는 날을 달력에 적어 두세요.' });
    if (freq === 'high') {
      warns.push({ t: '지금 조건에서는 총지출이 늘어납니다', hot: true,
        d: '도수치료 회당 15만원을 10회 받으면 150만원입니다. 4세대는 45만원만 내고 나머지를 돌려받지만, 5세대는 보장 대상이 아니라 150만원 전부 본인 부담입니다. 보험료 절감액보다 이 증가분이 커지면 전환이 손해입니다.' });
    } else {
      warns.push({ t: '비급여를 쓰기 시작하면 계산이 뒤집힙니다', hot: false,
        d: '도수치료·체외충격파·비급여 주사는 5세대에서 아예 보장되지 않습니다. 지금은 이용이 적어도 앞으로 치료가 예정돼 있다면(허리·어깨·무릎 등) 그 비용은 전부 본인 몫이 됩니다.' });
    }
    warns.push({ t: '비급여를 많이 쓰면 다음 해 특약 보험료가 할증됩니다', hot: false,
      d: '직전 1년 비급여 보험금이 300만원 이상이면 다음 1년 특약2 보험료가 최대 300%까지 오릅니다(4세대 비급여 특약도 같은 기준). 반대로 2년간 비급여 보험금이 없으면 다음 1년 보험료 10%를 할인받습니다.' });
    if (gen === 1 || gen === 2) {
      warns.push({ t: '3년 반값 할인은 영구가 아닙니다', hot: false,
        d: '계약전환 할인은 2026년 11월 23일~2027년 5월 22일 신청분에 한해 전환 후 3년간 5세대 보험료의 50%를 깎아 줍니다. 3년이 지나면 정상 보험료에 연령 상승분까지 더해집니다.' });
      warns.push({ t: '선택형 할인 특약은 되돌릴 수 없습니다', hot: false,
        d: '기존 계약을 유지한 채 ① 도수·체외충격파·비급여 주사 면책 ② 비급여 MRI·MRA 면책 ③ 자기부담률 20% 적용 중 원하는 것만 골라 보험료를 낮출 수 있습니다(전부 선택 시 60대 여성 기준 1세대 37%·2세대 27% 경감). 다만 청약 철회·해지는 1회로 제한되고, 해지 뒤에는 다시 가입할 수 없습니다.' });
    }
    if (gen === 4) {
      warns.push({ t: '4세대는 유지해도 5년 뒤 5세대로 넘어갑니다', hot: true,
        d: '4세대는 재가입 주기 5년이라 2026년 7월부터 순차적으로 재가입 안내가 나가고 있습니다. 재가입하면 5세대 상품으로 바뀌고, 유예기간을 넘겨 계약이 끝나면 신규 심사를 받아야 해 병력에 따라 가입이 거절될 수 있습니다. 전환 시점을 놓치는 것이 더 위험할 수 있습니다.' });
    }
    warns.push({ t: '중증·비중증 경계에 걸리는 치료가 있습니다', hot: false,
      d: '5세대는 건강보험 산정특례 대상(암·뇌혈관·심장·희귀난치)만 중증으로 봅니다. 골절·외상 같은 급성기 비급여 치료가 비중증으로 분류되면 보장이 50%·연 1,000만원으로 줄어듭니다. 운동·사고로 다칠 일이 잦다면 이 경계를 꼭 확인하세요.' });
    warns.push({ t: '부당승환·끼워팔기 권유에 주의하세요', hot: false,
      d: '전환 신청 전 6개월 안이나 할인 기간 중에 실손 외 보장(암·수술비 등)을 해지하면 전환 할인을 받지 못합니다. 모집인의 아웃바운드 전화 권유는 금지되어 있고 숙려기간 2영업일이 주어집니다. 보장 축소를 이유로 한 추가 상품 가입 권유는 그 자리에서 거절하셔도 됩니다.' });
    warns.push({ t: '표시된 보험료는 평균값 기준 추정입니다', hot: false,
      d: '같은 세대라도 나이·성별·회사·가입 시점에 따라 보험료가 크게 다릅니다. 5세대도 주계약만, 주계약+특약1, 주계약+특약1+특약2 중 무엇을 고르느냐에 따라 달라지며, 특약1만 더하면 4세대의 절반 수준까지 내려갑니다.' });

    const warnHtml = warns.map((w) => `<li><b>${esc(w.t)}${w.hot ? '<em>중요</em>' : ''}</b>${esc(w.d)}</li>`).join('');

    /* ---------------- 상담 배너 ---------------- */
    const lead = (state.banner && state.banner[0]) || null;
    const leadBtns = lead ? contactBtns(lead, 'sl-cb') : '';
    const hours = (state.settings && state.settings.hours) || '평일 09:30 – 18:00';
    const ctaHtml = `
      <div class="sl-cta">
        <div class="cl">
          <span class="sl-tag">CONSULT · 지점 설계사 4인</span>
          <b>이 결과, 지사장·팀장에게 그대로 물어보세요</b>
          <p>입력값은 저장되지 않습니다. 화면에 보이는 조건만 말씀하셔도 됩니다. 오픈채팅·전화·문자로 바로 답합니다.</p>
        </div>
        <div class="acts">
          <button type="button" class="sl-qbtn" id="slAskAll">4인 상담 연결
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>
          </button>
          ${leadBtns ? `<div class="sl-cbrow">${leadBtns}</div>` : ''}
        </div>
      </div>
      ${lead ? `<div class="sl-ctanote">${esc(lead.name)} ${lead.role === 'branch_manager' ? '(지사장)' : ''} · ${esc(hours)}</div>` : ''}`;

    const rowsHtml = SL_ROWS.map((r) => `<tr><td>${esc(r.l)}</td><td data-th="${esc(g.name)} 유지">${esc(r.v[gen] || '-')}</td><td class="n" data-th="5세대 전환">${esc(r.n)}</td></tr>`).join('');

    $('#slResult').innerHTML = `
      <div class="qc-head">
        <span class="qc-no">STEP 02</span>
        <h3>${esc(g.name)} 유지 vs 5세대 전환</h3>
        <p>월 <b>${num(prem)}원</b> · 비급여 <b>${esc(f.name)}</b> 기준입니다. 결과는 참고용이며 보험사 상담으로 확인해 주세요.</p>
      </div>

      <div class="sl-kpis">
        <div class="sl-kpi">
          <span>지금 내는 월 보험료</span>
          <b>${num(prem)}원</b>
          <s>${esc(g.name)} · 연 ${num(annual)}원</s>
        </div>
        <div class="sl-kpi">
          <span>5세대 예상 월 보험료</span>
          <b>약 ${wonKo(mlo)}~${wonKo(mhi)}</b>
          <s>${esc(g.name)} 대비 약 ${Math.round((1 - midM / prem) * 100)}% 낮은 수준${disc != null ? ' · 할인 적용 시 월 약 ' + wonKo(disc / 12) : ''}</s>
        </div>
        <div class="sl-kpi hl${save < 0 ? ' up' : ''}">
          <span>연간 총부담 차이 (추정)</span>
          <b>약 ${wonKo(Math.abs(save))} ${save >= 0 ? '절감' : '증가'}</b>
          <s>보험료 + 비급여 본인부담 · 할인 전 기준</s>
        </div>
      </div>

      <div class="sl-barhint">연간 보험료 + 비급여 본인부담(추정) — 짧을수록 부담이 적습니다</div>
      <div class="sl-bars">
        <div class="sl-bar"><span class="k">${esc(g.name)} 유지</span><span class="t"><i style="width:${bar(oldTotal)}%"></i></span><b>${wonKo(oldTotal)}</b></div>
        <div class="sl-bar new"><span class="k">5세대 전환</span><span class="t"><i style="width:${bar(newTotal)}%"></i></span><b>${wonKo(newTotal)}</b></div>
      </div>

      <div class="sl-tblwrap">
        <table class="sl-tbl">
          <thead><tr><th>비교 항목</th><th>${esc(g.name)} 유지</th><th>5세대 전환</th></tr></thead>
          <tbody>
            <tr><td>월 보험료 (추정)</td><td class="money" data-th="${esc(g.name)} 유지">${num(prem)}원</td><td class="n" data-th="5세대 전환">약 ${wonKo(mlo)} ~ ${wonKo(mhi)}</td></tr>
            <tr><td>연 보험료 (추정)</td><td class="money" data-th="${esc(g.name)} 유지">${num(annual)}원</td><td class="n" data-th="5세대 전환">약 ${wonKo(lo)} ~ ${wonKo(hi)}</td></tr>
            ${rowsHtml}
          </tbody>
        </table>
      </div>
      <p class="sl-note">5세대 보험료는 주계약(급여)+특약1(중증)+특약2(비중증)을 모두 가입한 기준입니다. 특약1만 더하면 4세대의 절반 수준까지 내려갑니다. 5세대 수치는 2026년 5월 6일 출시 기준 공개 자료(금융위원회·금융감독원·손해보험협회)를 정리한 것이고, 연간 비급여 진료비는 '${esc(f.name)}' 기준 ${wonKo(f.spend)}으로 가정해 그중 ${Math.round(f.excl * 100)}%를 도수·체외충격파·비급여 주사로 보았습니다. 보험연구원은 자기부담률 변화만 반영한 5세대의 1인당 지급보험금 감소를 월 약 1만원(연 12만원)으로 추정했습니다.</p>

      <div class="sl-verdict ${vcls}">
        <span class="sl-vtag">RESULT</span>
        <b>${esc(vtitle)}</b>
        <p>${vdesc}</p>
        <p>${esc(genNote)}</p>
      </div>

      <div class="sl-warn">
        <div class="bt"><i></i>전환 전 꼭 확인할 점 · 분쟁 포인트 ${warns.length}가지</div>
        <ol>${warnHtml}</ol>
      </div>

      ${ctaHtml}

      <div class="sl-foot">
        <div class="sl-privacy">${I.lock}<span><b>입력값은 저장되지 않습니다.</b> 세대·보험료·이용 빈도는 서버·데이터베이스로 전송되지 않고 이 브라우저 안에서만 계산되며, 새로고침하면 사라집니다. 회원가입도 없습니다.</span></div>
        <p class="sl-comp"><b>준법 안내 —</b> 본 비교기는 보험 관련 정보 제공을 목적으로 하는 참고용 도구이며, 특정 상품의 모집·권유·광고가 아닙니다. 전환을 권유하지 않으며, 표시된 보험료·자기부담금은 공개된 평균값을 이용한 추정치입니다. 실제 보험료와 보장 내용은 가입한 보험사·상품·가입 시점·나이에 따라 달라지고, 전환 가능 여부와 조건은 해당 보험사가 정합니다. 전환 여부는 본인의 의료 이용과 보험금 수령 내역을 확인한 뒤 보험사 상담을 통해 결정하시기 바랍니다. 게시된 내용의 무단 복제·배포를 금합니다.</p>
        <p class="sl-src">근거 자료: 금융위원회 「5세대 실손보험 Q&A」(2026.5) · 금융위 보도자료(2026.11.19, 2026.11.23 계약전환·선택형 할인 시행) · 손해보험협회 4·5세대 실손 상품구조 비교 · 금융감독원 실손 재가입 가이드라인(2026.6).</p>
        <div class="sl-again">
          <button class="qc-back" type="button" id="slAgain">조건 바꿔 다시 계산</button>
          <button class="qc-back" type="button" id="slProfiles">설계사 4인 카드 보기</button>
        </div>
      </div>`;

    const ask = $('#slAskAll');
    if (ask) ask.addEventListener('click', () => openConsultList());
    const again = $('#slAgain');
    if (again) again.addEventListener('click', () => {
      $('#slResult').hidden = true;
      $('#slForm').hidden = false;
      scrollTopSmooth();
    });
    const prof = $('#slProfiles');
    if (prof) prof.addEventListener('click', () => {
      showView('about');
      const p = $('#profiles');
      p.classList.add('qc-flash');
      setTimeout(() => p.classList.remove('qc-flash'), 2600);
    });
  }

  function bindSilson() {
    const chips = $('#slChips');
    const prem = $('#slPrem');
    if (chips) chips.addEventListener('click', (e) => {
      const b = e.target.closest('.sl-chip');
      if (!b) return;
      prem.value = b.dataset.v;
      $$('.sl-chip', chips).forEach((x) => x.classList.toggle('on', x === b));
      prem.focus({ preventScroll: true });
    });
    if (prem) {
      prem.addEventListener('input', () => $$('.sl-chip').forEach((x) => x.classList.remove('on')));
      prem.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); slRun(); }
      });
    }
    const gens = $('#slGens');
    if (gens) gens.addEventListener('change', (e) => {
      if (!e.target.matches('input[name="slGen"]')) return;
      $$('.qc-gen', gens).forEach((l) => l.classList.toggle('on', l.querySelector('input').checked));
    });
    const freq = $('#slFreq');
    if (freq) freq.addEventListener('change', (e) => {
      if (!e.target.matches('input[name="slFreq"]')) return;
      $$('.qc-hist', freq).forEach((l) => l.classList.toggle('on', l.querySelector('input').checked));
    });
    const run = $('#slRun');
    if (run) run.addEventListener('click', slRun);
    // 기본 선택 표시
    $$('input[name="slFreq"]').forEach((x) => x.closest('.qc-hist').classList.toggle('on', x.checked));
  }

  /* =================================================================
     보험 분쟁 Q&A
     · 카드는 최초 1회만 그리고, 필터·검색은 hidden 토글로 처리해
       아코디언 열림 상태가 유지됩니다.
     ================================================================= */
  const DQ_ALL = '전체';
  const dqCases = () => (window.DISPUTE_CASES || []);
  const dqCats = () => [DQ_ALL].concat(window.DISPUTE_CATS || []);

  function dqHay(c) {
    const parts = [c.q, c.sub, c.cat].concat(c.codes || []);
    [c.a1, c.a2, c.a3].forEach((s) => {
      if (!s) return;
      if (s.lead) parts.push(s.lead);
      (s.rows || []).forEach((r) => parts.push(r[0] || '', r[1] || ''));
    });
    return parts.join(' ').toLowerCase();
  }

  function dqSection(no, title, sec, cls) {
    if (!sec) return '';
    const lead = sec.lead ? `<p class="dq-lead">${esc(sec.lead)}</p>` : '';
    const rows = (sec.rows || []).map((r) =>
      `<li>${r[0] ? `<b>${esc(r[0])}</b>` : ''}${esc(r[1] || '')}</li>`).join('');
    return `<div class="dq-sec ${cls || ''}">
      <div class="bt"><i>${no}</i>${title}</div>${lead}<ul>${rows}</ul>
    </div>`;
  }

  function renderDq() {
    const list = $('#dqList');
    if (!list) return;
    const rows = dqCases();
    list.innerHTML = rows.map((c) => `
      <article class="dq-card" data-case="${esc(c.id)}" data-cat="${esc(c.cat)}" data-hay="${esc(dqHay(c))}">
        <button class="dq-q" type="button" aria-expanded="false" aria-controls="${esc(c.id)}-p">
          <span class="dq-tag">${esc(c.cat)}</span>
          <span class="dq-text"><b>Q. ${esc(c.q)}</b><em>${esc(c.sub || '')}</em></span>
          <span class="dq-codes">${(c.codes || []).map((x) => `<i>${esc(x)}</i>`).join('')}</span>
          <span class="dq-x" aria-hidden="true"></span>
        </button>
        <div class="dq-p" id="${esc(c.id)}-p" hidden>
          ${dqSection(1, '핵심 쟁점 &amp; 약관 기준', c.a1)}
          ${dqSection(2, '금감원 분쟁조정 · 판례 흐름', c.a2)}
          ${dqSection(3, '설계사 · 고객 체크포인트', c.a3, 'dq-check')}
        </div>
      </article>`).join('');
    $('#dqCnt').textContent = `${rows.length}건`;
    renderDqCats();
    applyDq();
  }

  function renderDqCats() {
    const box = $('#dqCats');
    if (!box) return;
    const rows = dqCases();
    box.innerHTML = dqCats().map((cat) => {
      const n = cat === DQ_ALL ? rows.length : rows.filter((c) => c.cat === cat).length;
      const on = state.dq.cat === cat;
      return `<button type="button" class="dq-cat ${on ? 'on' : ''}" role="tab" aria-selected="${on}" data-dq-cat="${esc(cat)}">${esc(cat)} <em>${n}</em></button>`;
    }).join('');
  }

  function setDqCard(card, on) {
    if (!card) return;
    card.classList.toggle('on', on);
    const btn = $('.dq-q', card);
    const panel = $('.dq-p', card);
    if (btn) btn.setAttribute('aria-expanded', on ? 'true' : 'false');
    if (panel) panel.hidden = !on;
    if (on) state.dq.open = card.dataset.case;
    else if (state.dq.open === card.dataset.case) state.dq.open = null;
  }

  function toggleDqCard(card) {
    const wasOpen = card.classList.contains('on');
    $$('.dq-card.on', $('#dqList')).forEach((el) => { if (el !== card) setDqCard(el, false); });
    setDqCard(card, !wasOpen);
  }

  function applyDq() {
    const { cat, q } = state.dq;
    const needle = q.trim().toLowerCase();
    let shown = 0;
    $$('.dq-card', $('#dqList')).forEach((card) => {
      const okCat = cat === DQ_ALL || card.dataset.cat === cat;
      const okQ = !needle || (card.dataset.hay || '').indexOf(needle) >= 0;
      const on = okCat && okQ;
      card.hidden = !on;
      if (on) shown += 1;
      else if (card.classList.contains('on')) setDqCard(card, false);
    });
    const empty = $('#dqEmpty');
    if (empty) empty.hidden = shown > 0;
    $$('.dq-cat', $('#dqCats')).forEach((b) => {
      const on = b.dataset.dqCat === cat;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    const meta = $('#dqMeta');
    if (meta) {
      const bits = [];
      if (needle) bits.push(`‘${esc(q.trim())}’ 검색`);
      if (cat !== DQ_ALL) bits.push(esc(cat));
      const hasFilter = bits.length > 0;
      meta.innerHTML = `<span>${hasFilter ? bits.join(' · ') + ' ' : '전체 '}<b>${shown}</b>건</span>` +
        (hasFilter
          ? '<button class="reset" type="button" data-dq-reset="1">조건 초기화 ×</button>'
          : '<span>카드를 누르면 쟁점 · 분쟁조정 흐름 · 체크포인트가 열립니다</span>');
    }
  }

  function renderDqCta() {
    const box = $('#dqCta');
    if (!box) return;
    const staff = state.banner || [];
    const lead = staff.find((s) => s.role === 'branch_manager') || staff[0];
    const hours = (state.settings && state.settings.hours) || '';
    box.innerHTML = `
      <div class="cl">
        <span class="c-tag">CONSULT · 지점 설계사 ${staff.length || 5}인</span>
        <b>이 사례, 우리 지점 설계사에게 그대로 물어보세요</b>
        <p>결론은 증권과 약관을 놓고 봐야 나옵니다. 화면 내용을 그대로 말씀하셔도 됩니다.</p>
      </div>
      <div class="acts">
        <button class="dq-qbtn" type="button" id="dqConsult">4인 상담 연결 ${I.arrow}</button>
        ${lead ? `<div class="dq-crow">${contactBtns(lead, 'dq-cb')}</div>` : ''}
      </div>
      ${lead ? `<div class="dq-ctanote" style="flex:1 1 100%">${esc(lead.name)} ${lead.role === 'branch_manager' ? '지사장' : ''} 바로 연결 · ${esc(hours)}</div>` : ''}`;
  }

  function bindDispute() {
    const cats = $('#dqCats');
    if (cats) cats.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-dq-cat]');
      if (!btn) return;
      state.dq.cat = btn.dataset.dqCat;
      applyDq();
    });

    const list = $('#dqList');
    if (list) list.addEventListener('click', (e) => {
      const q = e.target.closest('.dq-q');
      if (!q) return;
      toggleDqCard(q.closest('.dq-card'));
    });

    const form = $('#dqForm');
    const input = $('#dqInput');
    if (form) form.addEventListener('submit', (e) => {
      e.preventDefault();
      state.dq.q = input ? input.value : '';
      applyDq();
    });
    if (input) {
      let t = null;
      input.addEventListener('input', () => {
        clearTimeout(t);
        t = setTimeout(() => { state.dq.q = input.value; applyDq(); }, 180);
      });
    }

    const meta = $('#dqMeta');
    if (meta) meta.addEventListener('click', (e) => {
      if (!e.target.closest('[data-dq-reset]')) return;
      state.dq.cat = DQ_ALL;
      state.dq.q = '';
      if (input) input.value = '';
      applyDq();
    });

    document.addEventListener('click', (e) => {
      if (e.target.closest('#dqConsult')) openConsultList();
    });
  }

  /* =================================================================
     자주 묻는 보험 질문 10선 (고객용 · 2026-12-21)
     · 상담에서 가장 많이 나오는 질문을 ① 핵심 답 ② 이렇게 확인하세요
       ③ 주의할 점(설계사 체크)으로 정리합니다.
     · 일반 정보이며 특정 상품의 모집·권유·광고가 아닙니다. 기본 데이터로 바로 표시.
     ================================================================= */
  const FQ_ALL = '전체';
  const FQ_ITEMS = [
    {
      id: 'fq01', cat: '실손',
      q: '실손보험 5세대 전환, 나도 대상인가요?',
      sub: '2013년 3월 전 가입·재가입 조건 없는 1·2세대 · 신청 2027.5.22까지',
      a1: {
        lead: '2013년 3월 이전에 가입했고 재가입 조건이 없는 1·2세대 실손이면 5세대로 전환할 때 3년 동안 보험료 50% 할인을 받을 수 있습니다. 대상인지는 내보험찾아줌이나 보험사 앱에서 가입 이력으로 확인해 보세요.',
        rows: [
          ['대상', '2013년 3월 이전 가입 + 재가입 주기 없는 1·2세대 실손'],
          ['할인', '전환 후 3년간 5세대 보장보험료 50%'],
          ['신청 기간', '2026.11.23 ~ 2027.5.22 (전환은 별도 심사 없이 진행)']
        ]
      },
      a2: {
        rows: [
          ['가입일 확인', '증권 또는 보험사 앱에서 실손 최초 가입일과 재가입 조건을 봅니다. 4세대(2021.7~2026.5)는 할인 대상이 아닙니다.'],
          ['의료 이용 비교', '지난 3년 실손보험료와 받은 보험금을 비교하고, 도수치료·비급여 주사 이용량을 확인합니다.'],
          ['달라지는 보장', '5세대는 급여 20%, 비급여 중증 30%·비중증 50% 자기부담이고 도수치료·체외충격파·비급여 주사는 비중증에서 빠집니다.'],
          ['전환 전 확인', '전환 청약 전 6개월 안에 실손 외 기존 보장을 해지하면 할인을 받지 못합니다.']
        ]
      },
      a3: {
        rows: [
          ['할인만 보지 않기', '3년 할인 뒤에는 5세대 자기부담이 그대로 적용됩니다. 의료 이용이 많은 분은 전환 후 부담이 커질 수 있어요.'],
          ['숙려·철회', '보장개시일부터 2영업일 숙려기간, 숙려기간 종료 후 6개월 이내 1회 청약철회(3개월 이후는 보험사고 없을 때).'],
          ['부당승환 금지', '기존 계약 해지를 조건으로 전환을 권하지 않습니다. 설명을 충분히 듣고 본인이 결정하시면 됩니다.']
        ]
      }
    },
    {
      id: 'fq02', cat: '실손',
      q: '도수치료·비급여 주사는 실손으로 얼마나 돌려받나요?',
      sub: '세대·특약마다 자기부담률과 한도가 달라요',
      a1: {
        lead: '실손은 세대와 가입한 특약에 따라 자기부담률과 한도가 다릅니다. “얼마까지 받는다”는 상품별 한도가 정해져 있으니 증권의 특약 조항을 먼저 봐야 합니다.',
        rows: [
          ['4세대', '비급여 30% 자기부담. 통원은 3만 원과 30% 중 큰 금액 공제'],
          ['5세대', '비중증 특약에서 도수치료·체외충격파·비급여 주사제 제외. 중증 특약은 30% 자기부담'],
          ['1~3세대', '가입 시기·특약별 자기부담과 연간 한도가 달라 약관 확인']
        ]
      },
      a2: {
        rows: [
          ['증권 확인', '실손 세대와 비급여(3대 비급여) 특약 가입 여부, 연간 횟수·금액 한도를 봅니다.'],
          ['서류 챙기기', '진료비 계산서·영수증과 세부내역서(급여·비급여 구분), 도수치료 처방·치료 기록, 비급여 주사 처방전.'],
          ['청구 방법', '병원·약국 서류를 모아 보험사 앱이나 청구 대행으로 접수합니다. 청구 기간(3년) 안에 하면 됩니다.']
        ]
      },
      a3: {
        rows: [
          ['면책 항목', '예방·미용·건강증진 목적이나 약관에서 보장하지 않는 시술은 지급되지 않습니다.'],
          ['보험료 할증', '4세대는 비급여 이용량에 따라 갱신 보험료가 할인·할증되고, 재가입 주기는 5년입니다.'],
          ['단정 금지', '같은 치료라도 상품·가입 시기별 한도가 달라 결과를 단정하지 말고 약관 기준으로 안내합니다.']
        ]
      }
    },
    {
      id: 'fq03', cat: '실손',
      q: '실손보험이 두 개인데 병원비를 두 번 받을 수 있나요?',
      sub: '실제 부담한 의료비 한도 안에서 비례보상',
      a1: {
        lead: '아니요. 실손은 실제로 부담한 의료비 한도 안에서 보상하기 때문에 두 개면 각 보험사가 약관에 정한 비율로 나눠 지급합니다. 받는 금액 합계가 실제 부담액을 넘지는 않습니다.',
        rows: [
          ['비례보상', '각 계약의 보장책임액 비율로 분담(실손 표준약관 제37조)'],
          ['단체+개인', '회사 단체 실손과 개인 실손이 겹쳐도 같은 방식으로 비례보상'],
          ['정액 담보', '진단비·수술비·입원일당은 이 계산에 들어가지 않고 따로 지급']
        ]
      },
      a2: {
        rows: [
          ['두 계약 확인', '가입일자와 입원·통원 한도, 자기부담률을 나란히 비교합니다.'],
          ['계산식 확인', '2016년 1월 1일 이후 체결 계약은 “보장대상의료비 최고액 − 공제금액 최소액” 기준이고, 그 전 계약은 가입 당시 약관을 따릅니다.'],
          ['지급 내역 확인', '청구 후 각 보험사 지급 내역서의 공제금액·분담액이 내 약관과 맞는지 봅니다.']
        ]
      },
      a3: {
        rows: [
          ['이득이 되는 중복은 없음', '보험료는 두 번 내고 보상은 한도 안에서 나눠 받으므로, 보험료가 이중으로 나가는 건 아닌지 점검하세요.'],
          ['해지 주의', '중복을 이유로 기존 계약을 함부로 해지하게 안내하지 않습니다. 새 가입 전 기존 실손 가입 여부를 먼저 확인합니다.'],
          ['청구 안내', '한 회사에 청구해도 되고, 두 회사에 나눠 청구해도 됩니다. 회사별 요청 서류를 확인하세요.']
        ]
      }
    },
    {
      id: 'fq04', cat: '실손',
      q: '2027년 실손보험료는 얼마나 오르나요?',
      sub: '평균 8~9% 전망 · 최종 확정 전 · 갱신일부터 적용',
      a1: {
        lead: '2026년 12월 20일 보도 기준으로 2027년 실손보험료는 전 세대 평균 8~9% 인상이 전망됩니다. 아직 최종 확정 전이고, 1월 1일에 한꺼번에 오르지 않아요.',
        rows: [
          ['인상 폭', '전 세대 평균 8~9% 전망(확정 전, 이르면 이번 주 발표 예정)'],
          ['적용 시점', '1월 1일 일괄이 아니라 각 증권에 적힌 갱신일부터'],
          ['세대별 차이', '1·2세대 4~6%, 3세대 15% 안팎, 4세대 18~20% 수준이 거론(업계 건의안)']
        ]
      },
      a2: {
        rows: [
          ['내 세대·갱신월', '증권에서 실손 세대와 갱신월을 확인합니다.'],
          ['갱신 안내문', '안내문이 오면 내 보험료·세대·최근 3년 수령액을 먼저 봅니다.'],
          ['4세대 재가입', '4세대는 5년 주기 재가입 안내를 받으면 5세대 상품으로 바뀝니다. 유예기간을 넘기면 다시 심사를 받을 수 있어요.']
        ]
      },
      a3: {
        rows: [
          ['전망으로만 안내', '최종 발표 전에는 “8~9% 확정”이라고 말하지 않고 “전망”으로만 안내합니다.'],
          ['부당승환 주의', '인상률을 이유로 해지·전환을 부추기지 않습니다. 선택형 할인특약은 청약철회·해지 1회 제한, 재가입 불가입니다.'],
          ['줄이는 방법', '불필요한 특약 정리, 선택형 할인특약, 실손 5세대 전환 할인(대상자)을 손익 비교 후 안내합니다.']
        ]
      }
    },
    {
      id: 'fq05', cat: '가입·고지',
      q: '간편심사(유병자)보험의 3·2·5 고지의무가 뭔가요?',
      sub: '3개월 진찰·검사 · 2년 입원·수술 · 5년 중대질병',
      a1: {
        lead: '유병자보험은 질문표가 짧은 간편심사 상품으로 보통 3·2·5 구조를 씁니다. 질문표에 실제로 적힌 문항에만 사실대로 답하면 됩니다.',
        rows: [
          ['3개월', '진찰·검사를 받고 추가 검사나 치료가 필요하다는 소견을 들었는지'],
          ['2년', '입원하거나 수술을 받았는지'],
          ['5년', '암·뇌출혈·급성심근경색 등 중대질병으로 진단·입원·수술을 받았는지']
        ]
      },
      a2: {
        rows: [
          ['질문표 확인', '가입할 상품의 청약서 질문표를 직접 봅니다. 상품마다 기간(3·3·5, 3·5·5, 3·10·5)과 질병 목록이 다릅니다.'],
          ['병력 확인', '국민건강보험공단 진료 내역이나 병원 진단서로 기억나는 병력을 확인합니다.'],
          ['답변 확인', '답변 내용을 서면·녹음으로 확인하고, 모르는 것은 임의로 추측해 답하지 않습니다.']
        ]
      },
      a3: {
        rows: [
          ['고지의무 위반', '상법 제651조 — 고의 또는 중대한 과실로 중요 사항을 알리지 않으면 회사가 계약을 해지하거나 보험금을 감액할 수 있습니다.'],
          ['통원·투약', '간편심사는 통원·투약을 묻지 않는 경우가 많지만, 표준체(3·1·5)와 혼동하지 말아야 합니다.'],
          ['가족력', '가족력만으로 가입 가능·거절을 단정하지 않습니다. 인수 기준은 상품별 질문표와 회사 심사에 따릅니다.']
        ]
      }
    },
    {
      id: 'fq06', cat: '가입·고지',
      q: '보험을 해지하고 새 보험으로 갈아타도 될까요?',
      sub: '해지는 되돌릴 수 없어요 — 비교와 승인 확인이 먼저',
      a1: {
        lead: '해지는 한 번 하면 되돌릴 수 없고, 나이가 들거나 건강 상태가 바뀌면 예전 같은 조건으로 다시 가입하기 어려울 수 있습니다. 새 계약은 심사를 다시 받고 면책·감액 기간도 처음부터 시작됩니다.',
        rows: [
          ['해지의 결과', '해약환급금만 받고 보장이 끝나며, 재가입 시 나이·건강 상태로 심사를 다시 받음'],
          ['새 계약', '면책기간·감액기간·재가입 주기가 새로 시작'],
          ['다른 방법', '보험료가 부담되면 감액완납, 특약 정리, 납입 방식 변경도 검토']
        ]
      },
      a2: {
        rows: [
          ['기존 증권 정리', '보장·보험료·해약환급금·납입 기간을 확인합니다.'],
          ['새 보험 승인 먼저', '새 계약이 승인된 뒤에 기존 해지를 결정하셔도 늦지 않습니다.'],
          ['같은 기준 비교', '보장 범위·지급 조건·보험료를 같은 기준으로 나란히 놓고 비교합니다.']
        ]
      },
      a3: {
        rows: [
          ['부당승환 금지', '기존 계약 해지를 조건으로 새 계약을 권하는 행위는 금지됩니다. 고객 요청과 설명 내용이 확인되어야 합니다.'],
          ['실손 전환 주의', '실손 5세대 전환 청약 전 6개월 내 또는 전환 후 3년 내 실손 외 기존 보장을 해지하면 할인을 받지 못합니다.'],
          ['설명 의무', '보장 변경·해지에 따른 불이익을 설명하고 고객이 이해했는지 확인합니다.']
        ]
      }
    },
    {
      id: 'fq07', cat: '가입·고지',
      q: '계약하고 나서 마음이 바뀌면 취소할 수 있나요?',
      sub: '보험증권 받은 날부터 15일과 청약일부터 30일 중 먼저 오는 기간',
      a1: {
        lead: '일반 보험은 보험증권을 받은 날부터 15일과 청약한 날부터 30일 중 먼저 오는 날까지 청약을 철회할 수 있습니다. 이미 보험금을 받은 건은 철회가 어렵습니다.',
        rows: [
          ['일반 보험', '보험증권 받은 날부터 15일과 청약일부터 30일 중 먼저 도래하는 기간'],
          ['실손 5세대 전환', '보장개시일부터 2영업일 숙려기간 + 숙려기간 종료 후 6개월 이내 1회 철회'],
          ['환급', '철회 접수일부터 3영업일 이내 납입 보험료 반환']
        ]
      },
      a2: {
        rows: [
          ['날짜 확인', '청약일과 보험증권을 받은 날을 확인합니다.'],
          ['철회 방법', '보험사가 정한 방법(서면·앱·고객센터 등)으로 철회 의사를 밝힙니다.'],
          ['실손 전환은 별도', '숙려기간 종료 후 3개월이 지나면 보험사고가 없을 때만 철회할 수 있고, 철회 이력이 있으면 할인 재청약이 제한됩니다.']
        ]
      },
      a3: {
        rows: [
          ['보험금 지급 후', '청약철회 당시 이미 보험금 지급사유가 발생했다면 철회 효력이 생기지 않습니다.'],
          ['권리 제한 특약', '청약철회 권리를 제한하거나 불리하게 하는 특약은 무효입니다(금융소비자보호법 제46조).'],
          ['상품별 확인', '상품별로 철회 기간이 더 길거나 별도 규정이 있을 수 있어 약관과 상품설명서를 확인합니다.']
        ]
      }
    },
    {
      id: 'fq08', cat: '가족·건강',
      q: '어린이보험은 성인보험과 어떻게 다른가요?',
      sub: '소아 질환·상해·태아 특약이 어린이보험에 담김',
      a1: {
        lead: '어린이보험은 태아 때부터 가입할 수 있고 소아 특유 질환·상해·후유장해·선천이상 관련 담보에 집중됩니다. 성인용 보험을 아이 이름으로 가입하면 이런 소아 특화 담보가 빠질 수 있습니다.',
        rows: [
          ['어린이보험', '태아·소아 질환, 골절·화상 등 어린이 상해, 후유장해 중심'],
          ['성인보험 활용', '성인병·암 등 성인 중심 담보. 아이 이름으로 가입해도 소아 특화 담보는 없음'],
          ['보강', '성인병·암 보장은 자라면서 필요에 맞춰 추가로 점검']
        ]
      },
      a2: {
        rows: [
          ['아이 나이·태아 여부', '태아보험이면 출생 후 선천이상 알릴 의무와 면책기간을 확인합니다.'],
          ['기존 보장 확인', '실손·학교보험·부모 보험의 자녀 특약과 겹치는지 봅니다.'],
          ['보험료 예산', '납입면제·만기환급 여부에 따라 보험료가 달라지므로 가계 예산과 납입 기간을 함께 봅니다.']
        ]
      },
      a3: {
        rows: [
          ['법정대리인 동의', '미성년자는 법정대리인(친권자)이 계약하고 동의합니다.'],
          ['과장 금지', '“어린이보험 하나로 모든 보장이 끝난다”는 식의 안내는 하지 않습니다.'],
          ['가족력 확인', '가족력과 기존 보험을 확인해 필요한 것만 설명합니다.']
        ]
      }
    },
    {
      id: 'fq09', cat: '가족·건강',
      q: '치매·간병은 어떤 보험으로 대비하나요?',
      sub: '공적 장기요양 + 민간 치매진단비·간병인보험 구분',
      a1: {
        lead: '치매·간병은 국가 제도와 민간 보험을 함께 봅니다. 노인장기요양보험은 등급 판정 후 재가·시설 급여를 지원하는 공적 제도이고, 민간 보험은 치매진단비·간병인보험 같은 담보로 보완합니다.',
        rows: [
          ['공적 제도', '65세 이상 또는 65세 미만 노인성 질병 → 공단 등급 판정 후 재가·시설 급여'],
          ['치매진단비', '중증·경증 등 약관 분류와 진단 확정 조건에 따라 지급'],
          ['간병인보험', '재가(방문)·시설·요양원별 지급 요건과 한도가 다름']
        ]
      },
      a2: {
        rows: [
          ['나이·건강 상태', '부모님·본인의 나이와 현재 건강 상태로 가입 가능한 상품을 확인합니다.'],
          ['약관 확인', '치매진단비의 중증·경증 기준, 면책기간, 간병인 사용 확인서류와 한도를 봅니다.'],
          ['공적 제도 안내', '장기요양 등급 신청 방법과 본인부담도 함께 안내합니다.']
        ]
      },
      a3: {
        rows: [
          ['과장 금지', '“간병비를 전부 받는다”는 식의 안내는 하지 않습니다.'],
          ['가족력', '치매 가족력은 고지 대상이 아니지만, 다른 과거 병력은 질문표에 따라 확인합니다.'],
          ['고령 가입', '65세 이상은 인수 제한·할증이 있을 수 있어 가족력만으로 가입 가능 여부를 단정하지 않습니다.']
        ]
      }
    },
    {
      id: 'fq10', cat: '자동차',
      q: '자동차보험 운전자 범위, 어떻게 정하는 게 좋나요?',
      sub: '실제로 몰고 있는 사람 기준 · 한정 범위 밖은 자차 보장 제한',
      a1: {
        lead: '운전자 범위는 실제로 그 차를 몰고 있는 사람에 맞춰 정합니다. 기본은 기명피보험자 1인이나 부부한정이고, 부모·배우자·자녀가 운전하면 가족운전자 한정으로 넓힙니다.',
        rows: [
          ['좁히면', '보험료가 낮아지지만, 한정 범위 밖 운전자의 사고는 자기차량손해(자차)·자기신체사고 보장이 제한될 수 있음'],
          ['넓히면', '‘누구나 운전’은 편하지만 보험료가 올라감'],
          ['연령특약', '만 26세·30세·35세 등 연령 한정도 같은 방식으로 적용']
        ]
      },
      a2: {
        rows: [
          ['자주 운전하는 가족', '부모·배우자·자녀 중 실제로 운전하는 사람과 연령대를 확인합니다.'],
          ['보험료 비교', '가족운전자 한정과 누구나 운전, 연령특약별로 보험료를 비교합니다.'],
          ['자녀 면허', '자녀가 면허를 따면 운전자 추가·연령특약을 함께 확인합니다.']
        ]
      },
      a3: {
        rows: [
          ['한정 범위 밖 사고', '대인·대물은 보장되는 경우가 많지만, 자차·자손은 보장이 제한될 수 있어 약관을 확인해야 합니다.'],
          ['2027년 갱신', '2026년 바뀐 자동차보험 기준(경상환자 8주룰·향후치료비)은 2027년 갱신 계약 대부분에 적용됩니다.'],
          ['보험료만 보지 않기', '보험료를 아끼려고 범위를 좁혔다가 사고 때 자차 보장을 못 받는 일이 없도록 안내합니다.']
        ]
      }
    }
  ];

  const fqCats = () => [FQ_ALL].concat(FQ_ITEMS.map((x) => x.cat).filter((c, i, a) => a.indexOf(c) === i));

  function fqHay(it) {
    const parts = [it.q, it.sub, it.cat];
    [it.a1, it.a2, it.a3].forEach((s) => {
      if (!s) return;
      if (s.lead) parts.push(s.lead);
      (s.rows || []).forEach((r) => parts.push(r[0] || '', r[1] || ''));
    });
    return parts.join(' ').toLowerCase();
  }

  function renderFq() {
    const list = $('#fqList');
    if (!list) return;
    list.innerHTML = FQ_ITEMS.map((it) => `
      <article class="dq-card" data-fq="${esc(it.id)}" data-cat="${esc(it.cat)}" data-hay="${esc(fqHay(it))}">
        <button class="dq-q" type="button" aria-expanded="false" aria-controls="${esc(it.id)}-p">
          <span class="dq-tag">${esc(it.cat)}</span>
          <span class="dq-text"><b>Q. ${esc(it.q)}</b><em>${esc(it.sub || '')}</em></span>
          <span class="dq-x" aria-hidden="true"></span>
        </button>
        <div class="dq-p" id="${esc(it.id)}-p" hidden>
          ${dqSection(1, '핵심 답', it.a1)}
          ${dqSection(2, '이렇게 확인하세요', it.a2)}
          ${dqSection(3, '주의할 점 · 설계사 체크', it.a3, 'dq-check')}
        </div>
      </article>`).join('');
    const cnt = $('#fqCnt');
    if (cnt) cnt.textContent = `${FQ_ITEMS.length}문항`;
    renderFqCats();
    applyFq();
  }

  function renderFqCats() {
    const box = $('#fqCats');
    if (!box) return;
    box.innerHTML = fqCats().map((cat) => {
      const n = cat === FQ_ALL ? FQ_ITEMS.length : FQ_ITEMS.filter((c) => c.cat === cat).length;
      const on = state.fq.cat === cat;
      return `<button type="button" class="dq-cat ${on ? 'on' : ''}" role="tab" aria-selected="${on}" data-fq-cat="${esc(cat)}">${esc(cat)} <em>${n}</em></button>`;
    }).join('');
  }

  function setFqCard(card, on) {
    if (!card) return;
    card.classList.toggle('on', on);
    const btn = $('.dq-q', card);
    const panel = $('.dq-p', card);
    if (btn) btn.setAttribute('aria-expanded', on ? 'true' : 'false');
    if (panel) panel.hidden = !on;
    if (on) state.fq.open = card.dataset.fq;
    else if (state.fq.open === card.dataset.fq) state.fq.open = null;
  }

  function toggleFqCard(card) {
    const wasOpen = card.classList.contains('on');
    $$('.dq-card.on', $('#fqList')).forEach((el) => { if (el !== card) setFqCard(el, false); });
    setFqCard(card, !wasOpen);
  }

  function applyFq() {
    const { cat, q } = state.fq;
    const needle = q.trim().toLowerCase();
    let shown = 0;
    $$('.dq-card', $('#fqList')).forEach((card) => {
      const okCat = cat === FQ_ALL || card.dataset.cat === cat;
      const okQ = !needle || (card.dataset.hay || '').indexOf(needle) >= 0;
      const on = okCat && okQ;
      card.hidden = !on;
      if (on) shown += 1;
      else if (card.classList.contains('on')) setFqCard(card, false);
    });
    const empty = $('#fqEmpty');
    if (empty) empty.hidden = shown > 0;
    $$('.dq-cat', $('#fqCats')).forEach((b) => {
      const on = b.dataset.fqCat === cat;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    const meta = $('#fqMeta');
    if (meta) {
      const bits = [];
      if (needle) bits.push(`‘${esc(q.trim())}’ 검색`);
      if (cat !== FQ_ALL) bits.push(esc(cat));
      const hasFilter = bits.length > 0;
      meta.innerHTML = `<span>${hasFilter ? bits.join(' · ') + ' ' : '전체 '}<b>${shown}</b>문항</span>` +
        (hasFilter
          ? '<button class="reset" type="button" data-fq-reset="1">조건 초기화 ×</button>'
          : '<span>질문을 누르면 핵심 답 · 확인할 것 · 주의할 점이 열립니다</span>');
    }
  }

  function renderFqCta() {
    const box = $('#fqCta');
    if (!box) return;
    const staff = state.banner || [];
    const lead = staff.find((s) => s.role === 'branch_manager') || staff[0];
    const hours = (state.settings && state.settings.hours) || '';
    box.innerHTML = `
      <div class="cl">
        <span class="c-tag">CONSULT · 지점 설계사 ${staff.length || 5}인</span>
        <b>내 보험에 해당되는지 설계사에게 확인해 보세요</b>
        <p>질문에 답이 있어도 실제 적용은 증권·약관을 봐야 합니다. 궁금한 질문 번호만 말씀하셔도 돼요.</p>
      </div>
      <div class="acts">
        <button class="dq-qbtn" type="button" id="fqConsult">4인 상담 연결 ${I.arrow}</button>
        ${lead ? `<div class="dq-crow">${contactBtns(lead, 'dq-cb')}</div>` : ''}
      </div>
      ${lead ? `<div class="dq-ctanote" style="flex:1 1 100%">${esc(lead.name)} ${lead.role === 'branch_manager' ? '지사장' : ''} 바로 연결 · ${esc(hours)}</div>` : ''}`;
    const b = box.querySelector('#fqConsult');
    if (b) b.addEventListener('click', openConsultList);
  }

  function fqShareLink() {
    const base = (location.origin && location.origin !== 'null')
      ? location.origin + location.pathname
      : 'https://plannerday.github.io/prime227/';
    return base + '#faq';
  }

  function fqShareText() {
    return [
      '[자주 묻는 보험 질문 10선]',
      '보험 상담에서 가장 많이 나오는 질문 10가지를 한 줄 답과 함께 정리했습니다.',
      '',
      ...FQ_ITEMS.map((it, i) => `${i + 1}. ${it.q}`),
      '',
      `모아 보기 → ${fqShareLink()}`,
      '',
      '※ 일반 정보이며 특정 상품 권유가 아닙니다. 개별 계약·약관에 따라 다릅니다.'
    ].join('\n');
  }

  function bindFaq() {
    renderFq();
    const cats = $('#fqCats');
    if (cats) cats.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-fq-cat]');
      if (!btn) return;
      state.fq.cat = btn.dataset.fqCat;
      applyFq();
    });

    const list = $('#fqList');
    if (list) list.addEventListener('click', (e) => {
      const q = e.target.closest('.dq-q');
      if (!q) return;
      toggleFqCard(q.closest('.dq-card'));
    });

    const form = $('#fqForm');
    const input = $('#fqInput');
    if (form) form.addEventListener('submit', (e) => {
      e.preventDefault();
      state.fq.q = input ? input.value : '';
      applyFq();
    });
    if (input) {
      let t = null;
      input.addEventListener('input', () => {
        clearTimeout(t);
        t = setTimeout(() => { state.fq.q = input.value; applyFq(); }, 180);
      });
    }

    const meta = $('#fqMeta');
    if (meta) meta.addEventListener('click', (e) => {
      if (!e.target.closest('[data-fq-reset]')) return;
      state.fq.cat = FQ_ALL;
      state.fq.q = '';
      if (input) input.value = '';
      applyFq();
    });

    const copyBtn = $('#fqCopy');
    if (copyBtn) copyBtn.addEventListener('click', async () => {
      const ok = await copyText(fqShareText());
      toast(ok ? '질문·답변 요약과 링크를 복사했습니다. 카톡에 붙여 넣어 보내세요.' : '복사가 막혔습니다. 주소를 길게 눌러 복사해 주세요.', ok ? 'ok' : 'err');
    });

    document.addEventListener('click', (e) => {
      if (e.target.closest('#fqConsult')) openConsultList();
    });
  }

  /* =================================================================
     글 상세
     ================================================================= */
  async function openDetail(id, push) {
    let post = state.posts.find((p) => p.id === id) || await DB.getPost(id);
    if (!post) { toast('글을 찾을 수 없습니다.'); return; }
    if (post.is_private && !DB.isStaff()) {
      toast('직원 전용(대외비) 글입니다. 직원 로그인 후 열람할 수 있습니다.');
      return;
    }
    // 조회수 +1
    const cur = await DB.incrementViews(id);
    if (cur != null) {
      post.views = cur;
      const target = state.posts.find((p) => p.id === id);
      if (target) target.views = cur;
    }
    const author = authorOf(post.author_id);
    const embed = ytEmbed(post.youtube_url);
    const drive = driveInfo(post.drive_url);
    const canEdit = DB.canEdit(post);

    const html = `
      <div class="art-head">
        <div class="art-tags">
          <span class="tag ${catCls(post.category)}">${esc(post.category)}</span>
          ${post.is_private ? `<span class="lock">${I.lock}직원 전용(대외비)</span>` : ''}
        </div>
        <h2 class="art-title">${esc(post.title)}</h2>
        <div class="art-meta">
          ${author ? `<button type="button" class="who" data-who="${esc(author.id)}"><i>${esc(initial(author.name))}</i>${esc(author.name)} ${esc((author.title || '').split('·')[0].trim())} <u>↗</u></button>` : '<span>지점</span>'}
          <span>${fmtFull(post.created_at)}</span>
          <span class="dot"></span>
          <i>조회 ${num(post.views)}</i>
          ${post.updated_at && post.updated_at !== post.created_at ? `<span class="dot"></span><i>수정 ${fmtFull(post.updated_at)}</i>` : ''}
        </div>
      </div>
      ${post.is_private ? `<div class="art-pvt">${I.lock}<span><b>직원 전용 대외비</b> — 로그인한 지점 직원만 열람할 수 있는 글입니다. 외부 공유·캡처 전달을 금합니다.</span></div>` : ''}
      <div class="art-body">${nl2p(post.body)}</div>
      ${embed ? `
        <div class="embed">
          <div class="ratio"><iframe src="${esc(embed)}" title="강의 영상" loading="lazy" allow="compute-pressure; accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>
          <div class="cap">${I.film}강의 영상 · 유튜브에서 재생됩니다</div>
        </div>` : ''}
      ${drive ? `
        <a class="drivecard" href="${esc(drive.url)}" target="_blank" rel="noopener noreferrer">
          <div class="ic">${I.drive}</div>
          <div class="dc"><b>강의 자료 · 구글 드라이브</b><span>${esc(drive.label)}</span></div>
          <div class="go">열기 ↗</div>
        </a>` : ''}
      ${post.image_url ? `<div class="art-img"><img src="${esc(post.image_url)}" alt="${esc(post.title)} 이미지" loading="lazy"></div>` : ''}
      ${consultCard(author)}`;

    openModal({
      size: 'wide',
      title: post.is_private ? '직원 전용 글' : '게시글',
      sub: '',
      html,
      foot: canEdit
        ? `<div class="left">
             <button class="btn btn-line" type="button" id="editPost">${I.pencil}수정</button>
             <button class="btn btn-danger" type="button" id="delPost">${I.trash}삭제</button>
           </div>
           <button class="btn btn-line" type="button" data-close="1">닫기</button>`
        : `<button class="btn btn-navy" type="button" data-close="1">닫기</button>`,
      mount: (body, foot) => {
        body.addEventListener('click', (e) => {
          const who = e.target.closest('[data-who]');
          if (who) { e.preventDefault(); openProfile(who.dataset.who, true); return; }
          if (e.target.closest('[data-consult-list]')) openConsultList();
        });
        foot.querySelector('#editPost')?.addEventListener('click', () => openWrite(post));
        foot.querySelector('#delPost')?.addEventListener('click', () => confirmDelete(post));
      }
    }, push);
  }

  function confirmDelete(post) {
    openModal({
      size: 'narrow',
      title: '글을 삭제할까요?',
      html: `<p style="font-size:12.5px;line-height:1.8;color:var(--body)">‘${esc(post.title)}’ 글을 삭제합니다. 삭제한 글은 되돌릴 수 없습니다.</p>`,
      foot: `<button class="btn btn-line" type="button" data-close="1">취소</button>
             <button class="btn btn-primary" type="button" id="delOk" style="background:#9E3B31;color:#fff">삭제</button>`,
      mount: (body, foot) => {
        foot.querySelector('#delOk').addEventListener('click', async () => {
          try {
            await DB.deletePost(post.id);
            closeAllModals();
            await reloadData();
            renderStaff();
            toast('글을 삭제했습니다.', 'ok');
          } catch (err) {
            console.error(err);
            toast('삭제하지 못했습니다. ' + (err.message || ''), 'err');
          }
        });
      }
    }, true);
  }

  /* =================================================================
     글쓰기 / 수정
     ================================================================= */
  function ytEmbed(url) {
    const raw = String(url || '').trim();
    if (!raw) return '';
    if (/^[A-Za-z0-9_-]{11}$/.test(raw)) return `https://www.youtube-nocookie.com/embed/${raw}`;
    try {
      const u = new URL(raw);
      let id = '';
      const host = u.hostname.replace(/^www\./, '');
      if (host === 'youtu.be') id = u.pathname.slice(1);
      else if (host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
        if (u.pathname === '/watch') id = u.searchParams.get('v') || '';
        else if (/^\/(shorts|embed|live|v)\//.test(u.pathname)) id = u.pathname.split('/')[2] || '';
      }
      id = (id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 11);
      return id.length >= 6 ? `https://www.youtube-nocookie.com/embed/${id}` : '';
    } catch (e) { return ''; }
  }

  function driveInfo(url) {
    const raw = String(url || '').trim();
    if (!raw) return null;
    try {
      const u = new URL(raw);
      if (!/drive\.google\.com$|docs\.google\.com$/i.test(u.hostname.replace(/^www\./, ''))) {
        return { url: raw, label: raw };
      }
      let id = '';
      const m = u.pathname.match(/\/file\/d\/([A-Za-z0-9_-]+)/) || u.pathname.match(/\/folders\/([A-Za-z0-9_-]+)/);
      if (m) id = m[1];
      if (!id) id = u.searchParams.get('id') || '';
      const kind = u.pathname.includes('/folders/') ? '폴더' : '파일';
      return { url: raw, label: id ? `드라이브 ${kind} · ${id.slice(0, 18)}${id.length > 18 ? '…' : ''}` : raw };
    } catch (e) { return null; }
  }

  function openWrite(post) {
    if (!DB.isStaff()) { openLogin(); return; }
    const editing = !!post;
    openModal({
      size: 'wide',
      title: editing ? '글 수정' : '글쓰기',
      sub: editing ? '수정한 내용은 저장 즉시 반영됩니다.' : `작성자: ${state.session.name} ${DB.roleLabel(state.session.role)} · 저장하면 바로 게시됩니다.`,
      html: `
        <form id="postForm" novalidate>
          <div class="field">
            <label for="f-title">제목 <span class="req">*</span></label>
            <input class="inp" id="f-title" maxlength="90" placeholder="예) 백내장 수술 실손 청구 시 챙길 서류" value="${esc(post ? post.title : '')}">
          </div>
          <div class="row2">
            <div class="field">
              <label for="f-cat">카테고리 <span class="req">*</span></label>
              <select class="sel" id="f-cat">
                ${CATS.map((c) => `<option value="${esc(c.key)}" ${post && post.category === c.key ? 'selected' : ''}>${esc(c.key)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="f-sum">한 줄 요약</label>
              <input class="inp" id="f-sum" maxlength="140" placeholder="목록에 보일 한 줄 (비우면 본문 첫 줄)" value="${esc(post ? post.summary || '' : '')}">
            </div>
          </div>
          <div class="field">
            <label for="f-body">본문 <span class="req">*</span></label>
            <textarea class="ta" id="f-body" rows="9" placeholder="사례·서류·주의할 점을 정리해 주세요. 줄바꿈은 그대로 표시됩니다.">${esc(post ? post.body : '')}</textarea>
          </div>

          <label class="check ${post && post.is_private ? 'on' : ''}" id="pvtWrap">
            <input type="checkbox" id="f-pvt" ${post && post.is_private ? 'checked' : ''}>
            <div>
              <span class="ct">${I.lock}직원 전용 대외비 (로그인 직원만 열람)</span>
              <span class="cd">체크하면 로그인한 지점 직원만 이 글을 볼 수 있습니다. 방문자·고객에게는 목록에도 보이지 않으며, 검색으로도 찾을 수 없습니다.</span>
            </div>
          </label>

          <div class="group" style="margin-top:14px">
            <div class="gtitle">${I.film}강의 · 자료 링크 (선택)</div>
            <div class="field">
              <label for="f-yt">유튜브 URL</label>
              <div class="attach">
                <input class="inp" id="f-yt" placeholder="https://www.youtube.com/watch?v=..." value="${esc(post ? post.youtube_url || '' : '')}">
                <button class="btn btn-line" type="button" id="ytBtn">임베드 확인</button>
              </div>
              <div class="hint">주소를 붙여넣으면 아래에 재생 화면이 바로 표시됩니다. (watch · youtu.be · shorts 주소 모두 가능)</div>
            </div>
            <div class="preview" id="ytWrap" hidden>
              <div class="ratio"><iframe id="ytFrame" title="유튜브 미리보기" allow="compute-pressure; accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>
            </div>
            <div class="field" style="margin-top:11px">
              <label for="f-drive">구글 드라이브 자료</label>
              <div class="attach">
                <input class="inp" id="f-drive" placeholder="https://drive.google.com/file/d/.../view" value="${esc(post ? post.drive_url || '' : '')}">
                <button class="btn btn-line" type="button" id="driveBtn">드라이브 링크 첨부</button>
              </div>
              <div class="filechip" id="driveChip" hidden>
                <span class="fc"><b>구글 드라이브 자료가 첨부되었습니다</b><span id="driveLabel"></span></span>
                <button class="x" type="button" id="driveClear" aria-label="첨부 해제">×</button>
              </div>
            </div>
            <div class="field" style="margin-top:11px">
              <label for="f-img">이미지 (URL 또는 파일)</label>
              <div class="attach">
                <input class="inp" id="f-img" placeholder="이미지 주소(URL)" value="${esc(post && /^https?:/i.test(post.image_url || '') ? post.image_url : '')}">
                <button class="btn btn-line" type="button" id="imgBtn">파일 선택</button>
                <input type="file" id="f-file" accept="image/*" hidden>
              </div>
              <div class="filechip" id="imgChip" hidden>
                <img id="imgThumb" alt="첨부 이미지 미리보기">
                <span class="fc"><b id="imgName">첨부 이미지</b><span id="imgSize"></span></span>
                <button class="x" type="button" id="imgClear" aria-label="이미지 해제">×</button>
              </div>
            </div>
          </div>
          <div class="err" id="formErr"></div>
        </form>`,
      foot: `<button class="btn btn-line" type="button" data-close="1">취소</button>
             <button class="btn btn-primary" type="button" id="savePost">${editing ? '수정 저장' : '등록하기'}</button>`,
      autofocus: false,
      mount: (body, foot) => {
        const $f = (id) => body.querySelector(id);
        const yt = $f('#f-yt'), ytWrap = $f('#ytWrap'), ytFrame = $f('#ytFrame');
        let attachedImage = post && post.image_url && !/^https?:/i.test(post.image_url) ? post.image_url : '';
        const drive = $f('#f-drive'), driveChip = $f('#driveChip'), driveLabel = $f('#driveLabel');
        const img = $f('#f-img'), imgChip = $f('#imgChip'), imgThumb = $f('#imgThumb'), imgName = $f('#imgName'), imgSize = $f('#imgSize');
        const pvt = $f('#f-pvt'), pvtWrap = $f('#pvtWrap');

        const applyYt = () => {
          const url = ytEmbed(yt.value);
          if (url) {
            ytFrame.src = url;
            ytWrap.hidden = false;
          } else {
            ytFrame.removeAttribute('src');
            ytWrap.hidden = true;
          }
        };
        let ytT = null;
        yt.addEventListener('input', () => { clearTimeout(ytT); ytT = setTimeout(applyYt, 350); });
        $f('#ytBtn').addEventListener('click', () => {
          applyYt();
          if (!ytEmbed(yt.value)) toast('유튜브 주소를 확인해 주세요. (watch · youtu.be · shorts)', 'err');
        });
        applyYt();

        const applyDrive = () => {
          const d = driveInfo(drive.value);
          if (d) {
            driveChip.hidden = false;
            driveLabel.textContent = d.label;
          } else {
            driveChip.hidden = true;
          }
        };
        drive.addEventListener('input', applyDrive);
        $f('#driveBtn').addEventListener('click', () => {
          applyDrive();
          if (!driveInfo(drive.value)) {
            drive.focus();
            toast('공유 링크를 붙여넣은 뒤 다시 눌러 주세요. (예: drive.google.com/file/d/...)');
          } else {
            toast('드라이브 자료를 첨부했습니다.', 'ok');
          }
        });
        $f('#driveClear').addEventListener('click', () => { drive.value = ''; applyDrive(); });
        applyDrive();

        const showImage = (src, name, size) => {
          if (!src) { imgChip.hidden = true; return; }
          imgThumb.src = src;
          imgName.textContent = name || '첨부 이미지';
          imgSize.textContent = size || '';
          imgChip.hidden = false;
        };
        if (attachedImage) showImage(attachedImage, '첨부한 이미지', '');
        else if (img.value) showImage(img.value, '이미지 URL', '');
        img.addEventListener('input', () => { attachedImage = ''; showImage(img.value, '이미지 URL', ''); });
        $f('#imgClear').addEventListener('click', () => { attachedImage = ''; img.value = ''; showImage(''); });
        $f('#imgBtn').addEventListener('click', () => $f('#f-file').click());
        $f('#f-file').addEventListener('change', async (e) => {
          const file = e.target.files && e.target.files[0];
          if (!file) return;
          if (!/^image\//.test(file.type)) { toast('이미지 파일만 첨부할 수 있습니다.', 'err'); return; }
          if (file.size > 12 * 1024 * 1024) { toast('12MB 이하 이미지를 사용해 주세요.', 'err'); return; }
          try {
            const dataUrl = await shrinkImage(file);
            attachedImage = dataUrl;
            img.value = '';
            showImage(dataUrl, file.name, `원본 ${(file.size / 1024 / 1024).toFixed(1)}MB → 자동 압축`);
            toast('이미지를 첨부했습니다.', 'ok');
          } catch (err) {
            console.error(err);
            toast('이미지를 읽지 못했습니다.', 'err');
          }
        });

        pvt.addEventListener('change', () => pvtWrap.classList.toggle('on', pvt.checked));
        pvtWrap.addEventListener('click', (e) => {
          if (e.target === pvt || e.target.closest('.cd,.ct')) return;
        });

        foot.querySelector('#savePost').addEventListener('click', async () => {
          const err = $f('#formErr');
          const title = $f('#f-title').value.trim();
          const category = $f('#f-cat').value;
          let bodyText = $f('#f-body').value.trim();
          let summary = $f('#f-sum').value.trim();
          err.classList.remove('on');
          if (!title) { err.textContent = '제목을 입력해 주세요.'; err.classList.add('on'); $f('#f-title').focus(); return; }
          if (!bodyText) { err.textContent = '본문을 입력해 주세요.'; err.classList.add('on'); $f('#f-body').focus(); return; }
          if (!summary) summary = bodyText.split('\n').filter(Boolean)[0].slice(0, 140);

          const imageUrl = attachedImage || (img.value.trim() && /^https?:/i.test(img.value.trim()) ? img.value.trim() : '');
          if (img.value.trim() && !attachedImage && !/^https?:/i.test(img.value.trim())) {
            err.textContent = '이미지 주소는 http:// 또는 https:// 로 시작해야 합니다.'; err.classList.add('on'); return;
          }
          const payload = {
            title, category, summary, body: bodyText,
            is_private: pvt.checked,
            youtube_url: ytEmbed(yt.value) ? yt.value.trim() : '',
            drive_url: driveInfo(drive.value) ? drive.value.trim() : '',
            image_url: imageUrl
          };
          const btn = foot.querySelector('#savePost');
          btn.disabled = true;
          btn.textContent = '저장 중…';
          try {
            if (editing) {
              await DB.updatePost(post.id, payload);
              closeAllModals();
              await reloadData();
              renderStaff();
              toast('글을 수정했습니다.', 'ok');
              openDetail(post.id);
            } else {
              const created = await DB.createPost(payload);
              closeAllModals();
              await reloadData();
              renderStaff();
              toast(payload.is_private ? '🔒 직원 전용 글로 등록했습니다.' : '글을 등록했습니다.', 'ok');
              if (created && created.id) openDetail(created.id);
            }
          } catch (e2) {
            console.error(e2);
            err.textContent = '저장하지 못했습니다. ' + (e2.message || '잠시 후 다시 시도해 주세요.');
            err.classList.add('on');
            btn.disabled = false;
            btn.textContent = editing ? '수정 저장' : '등록하기';
          }
        });
      }
    }, !!post);
  }

  function shrinkImage(file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onerror = () => reject(new Error('read error'));
      fr.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('decode error'));
        img.onload = () => {
          const maxW = 1100;
          const scale = Math.min(1, maxW / img.width);
          const w = Math.round(img.width * scale);
          const h = Math.round(img.height * scale);
          const cv = document.createElement('canvas');
          cv.width = w; cv.height = h;
          const ctx = cv.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const out = cv.toDataURL('image/jpeg', 0.82);
          if (out.length > 1_400_000) reject(new Error('too large'));
          else resolve(out);
        };
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }

  /* =================================================================
     로그인
     ================================================================= */
  function openLogin() {
    if (DB.mode === 'demo') {
      const pickable = state.all.slice().sort((a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99));
      const admin = pickable.find((s) => s.role === 'admin');
      const mgr = pickable.find((s) => s.role === 'branch_manager');
      const agent = pickable.find((s) => s.role === 'agent');
      openModal({
        size: 'narrow',
        title: '직원 로그인',
        sub: '데모 모드 — 비밀번호 없이 역할을 바꿔가며 테스트할 수 있습니다.',
        html: `
          <div class="login-note"><b>지금은 데모 모드입니다.</b> 아래 역할을 눌러 로그인하면 글쓰기·대외비 잠금·지점 설정 수정까지 실제로 동작합니다. Supabase 키를 넣으면 실제 계정(이메일·비밀번호) 로그인으로 바뀝니다.</div>
          <div class="gtitle">역할 전환 테스트</div>
          <div class="role-switch">
            <button type="button" class="role-btn" data-demo="${esc(admin ? admin.id : '')}"><b>관리자</b><span>총괄 · 전체 권한</span></button>
            <button type="button" class="role-btn" data-demo="${esc(mgr ? mgr.id : '')}"><b>지사장</b><span>지점 운영 · 배너 노출</span></button>
            <button type="button" class="role-btn" data-demo="${esc(agent ? agent.id : '')}"><b>설계사</b><span>본인 글 · 대외비 열람</span></button>
          </div>
          <div class="gtitle" style="margin-top:16px">계정 ${pickable.length}개</div>
          <div class="staff-pick">
            ${pickable.map((s) => `
              <button type="button" class="staff-row" data-demo="${esc(s.id)}">
                <span class="ava">${esc(initial(s.name))}</span>
                <span class="sr"><b>${esc(s.name)} <span class="rolepill">${esc(DB.roleLabel(s.role))}</span></b><span>${esc(s.title || '')}${s.role === 'admin' ? ' · 배너 미노출' : ''}</span></span>
                <span class="go">로그인 →</span>
              </button>`).join('')}
          </div>`,
        mount: (body) => {
          body.addEventListener('click', (e) => {
            const b = e.target.closest('[data-demo]');
            if (!b || !b.dataset.demo) return;
            try {
              DB.signInDemo(b.dataset.demo);
              state.session = DB.getSession();
              closeAllModals();
              renderAuth();
              reloadData().then(() => { renderTabs(); renderSide(); renderStaff(); });
              toast(`${b.querySelector('b') ? b.querySelector('b').textContent : state.session.name} 계정으로 로그인했습니다.`, 'ok');
            } catch (err) {
              toast(err.message || '로그인하지 못했습니다.', 'err');
            }
          });
        }
      });
      return;
    }

    openModal({
      size: 'narrow',
      title: '직원 로그인',
      sub: '아이디(예: lim, kim) 또는 이메일로 로그인할 수 있습니다 · 직원 전용',
      html: `
        <div class="login-note"><b>직원 전용</b>입니다. <b>아이디</b>만 입력하면 <b>@prime227.local</b> 계정으로 로그인됩니다(예: <b>kim</b> → kim@prime227.local). 이메일 계정은 이메일 주소를 그대로 넣으면 됩니다. 계정은 지사장(또는 관리자)이 Supabase에서 발급합니다.</div>
        <form id="loginForm">
          <div class="field"><label for="l-email">아이디 또는 이메일</label><input class="inp" id="l-email" type="text" autocomplete="username" autocapitalize="off" spellcheck="false" placeholder="아이디 또는 이메일 (예: lim, kim, gamepop3@naver.com)"></div>
          <div class="field"><label for="l-pw">비밀번호</label><input class="inp" id="l-pw" type="password" autocomplete="current-password" placeholder="••••••••"></div>
          <div class="err" id="loginErr"></div>
        </form>`,
      foot: `<button class="btn btn-line" type="button" data-close="1">취소</button>
             <button class="btn btn-primary" type="button" id="loginGo">로그인</button>`,
      mount: (body, foot) => {
        const go = async () => {
          const rawId = body.querySelector('#l-email').value.trim();
          const pw = body.querySelector('#l-pw').value;
          const err = body.querySelector('#loginErr');
          err.classList.remove('on');
          if (!rawId || !pw) { err.textContent = '아이디(또는 이메일)와 비밀번호를 입력해 주세요.'; err.classList.add('on'); return; }
          /* 짧은 아이디(lim, kim, yang, hong)는 @prime227.local 을 붙여 로그인 · @가 있으면 이메일 그대로 */
          const email = rawId.indexOf('@') >= 0 ? rawId : (rawId.toLowerCase() + '@prime227.local');
          const btn = foot.querySelector('#loginGo');
          btn.disabled = true; btn.textContent = '확인 중…';
          try {
            const sess = await DB.signIn(email, pw);
            if (!sess || sess.staff === false) {
              await DB.signOut();
              throw new Error('지점 직원으로 등록되지 않은 계정입니다. 지사장에게 계정 등록을 요청해 주세요.');
            }
            state.session = DB.getSession();
            closeAllModals();
            renderAuth();
            await reloadData();
            renderStaff();
            toast(`${state.session.name} ${DB.roleLabel(state.session.role)}로 로그인했습니다.`, 'ok');
          } catch (e2) {
            err.textContent = String((e2 && e2.message) || '').indexOf('Invalid login credentials') >= 0 ? '아이디(또는 이메일) 또는 비밀번호가 맞지 않습니다.' : ((e2 && e2.message) || '로그인하지 못했습니다.');
            err.classList.add('on');
            btn.disabled = false; btn.textContent = '로그인';
          }
        };
        foot.querySelector('#loginGo').addEventListener('click', go);
        body.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
      }
    });
  }

  /* =================================================================
     비밀번호 변경 (로그인한 직원 본인 계정)
     ================================================================= */
  function openChangePassword() {
    if (!DB.isStaff()) { openLogin(); return; }
    const demo = DB.mode === 'demo';
    openModal({
      size: 'narrow',
      title: '비밀번호 변경',
      sub: '새 비밀번호를 입력해 주세요 · 6자 이상',
      html: `
        ${demo
          ? '<div class="login-note"><b>지금은 데모 모드입니다.</b> 실제 비밀번호는 바뀌지 않고, 입력 검증과 변경 화면만 연습합니다.</div>'
          : '<div class="login-note">본인 계정의 로그인 비밀번호를 바꿉니다. 변경하면 <b>다음 로그인부터</b> 새 비밀번호를 사용합니다.</div>'}
        <form id="pwForm">
          <div class="field"><label for="np-pw">새 비밀번호</label><input class="inp" id="np-pw" type="password" autocomplete="new-password" placeholder="6자 이상"></div>
          <div class="field"><label for="np-pw2">새 비밀번호 확인</label><input class="inp" id="np-pw2" type="password" autocomplete="new-password" placeholder="한 번 더 입력"></div>
          <div class="err" id="pwErr" role="alert"></div>
        </form>`,
      foot: `<button class="btn btn-line" type="button" data-close="1">취소</button>
             <button class="btn btn-primary" type="button" id="pwGo">변경하기</button>`,
      mount: (body, foot) => {
        const go = async () => {
          const a = body.querySelector('#np-pw').value;
          const b = body.querySelector('#np-pw2').value;
          const err = body.querySelector('#pwErr');
          const showErr = (m) => { err.textContent = m; err.classList.add('on'); };
          err.classList.remove('on');
          if (!a || !b) { showErr('새 비밀번호를 두 칸 모두 입력해 주세요.'); return; }
          if (a.length < 6) { showErr('새 비밀번호는 6자 이상이어야 합니다.'); return; }
          if (a !== b) { showErr('새 비밀번호와 확인이 서로 일치하지 않습니다.'); return; }
          const btn = foot.querySelector('#pwGo');
          btn.disabled = true; btn.textContent = '변경 중…';
          try {
            await DB.updatePassword(a);
            closeAllModals();
            toast(demo
              ? '비밀번호를 변경했습니다. 다음 로그인부터 새 비밀번호를 사용해 주세요. (데모 모드 시연 — 실제 비밀번호는 바뀌지 않습니다.)'
              : '비밀번호를 변경했습니다. 다음 로그인부터 새 비밀번호를 사용해 주세요.', 'ok');
          } catch (e2) {
            showErr((e2 && e2.message) || '비밀번호를 변경하지 못했습니다. 잠시 후 다시 시도해 주세요.');
            btn.disabled = false; btn.textContent = '변경하기';
          }
        };
        foot.querySelector('#pwGo').addEventListener('click', go);
        body.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
      }
    });
  }

  async function doLogout() {
    modalViews.length = 0; paintModal();
    /* ① 누르는 즉시 방문자 화면으로 바꿔 반응이 바로 보이게 합니다 */
    state.session = null;
    state.inquiries = [];
    state.claimPending = 0;
    renderAuth();
    toast('로그아웃했습니다. 방문자 화면으로 돌아갑니다.');
    /* ② 이 기기의 세션·토큰을 정리합니다(서버 응답을 기다리지 않음). DB.onAuth 리스너도 새로고침합니다 */
    try {
      await DB.signOut();
    } catch (e) {
      console.error('[logout] 세션 정리 중 오류', e);
    }
    renderAuth();
    renderAll();      // 대외비 탭·비공개 글을 즉시 화면에서 뺍니다 (데이터 재조회를 기다리지 않음)
    renderInquiry();  // 직원 문의함 → 고객용 간편 문의 폼으로 전환
    try {
      await reloadData();
      renderStaff();
      renderDqCta();
      renderCdCta();
      renderNyCta();
      renderTexts();
    } catch (e) {
      console.error('[logout] 데이터 새로고침 실패', e);
    }
  }

  /* =================================================================
     지점·설계사 설정 (지사장 / 관리자)
     ================================================================= */
  async function openSettings() {
    if (!DB.isManager()) { toast('지사장 또는 관리자만 설정을 바꿀 수 있습니다.', 'err'); return; }
    const staffAll = await DB.getStaffAdmin();
    const s = state.settings;
    const bi = brandInfo(s);
    const f = (id, label, val, ph, type) => `
      <div class="field">
        <label for="${id}">${label}</label>
        <input class="inp" id="${id}" type="${type || 'text'}" value="${esc(val || '')}" placeholder="${esc(ph || '')}">
      </div>`;

    openModal({
      size: 'xwide',
      title: '지점 · 설계사 설정',
      sub: '여기서 바꾼 내용이 고객 화면에 바로 반영됩니다. (이름·전화번호·오픈채팅 주소 포함)',
      html: `
        <div class="group">
          <div class="gtitle">지점 기본 정보</div>
          <div class="set-grid">
            ${f('s-org', '회사명', bi.company, '프라임에셋')}
            ${f('s-branch', '지사명', bi.branch, '임현주지사')}
            ${f('s-tag', '한 줄 소개', s.tagline, '보험 정보 커뮤니티')}
            ${f('s-addr', '지점 위치(주소)', branchAddress(s) === '-' ? '' : s.address, '서울시 …')}
            ${f('s-hours', '평일 상담 시간', s.hours, '평일 09:30 – 18:00')}
            ${f('s-sat', '토요일 안내', s.saturday, '예약 상담만 운영')}
            ${f('s-consults', '올해 상담 연결(건)', s.consults_count, '1,240')}
            ${f('s-reply', '평균 회신 시간(분)', s.reply_minutes, '12')}
          </div>
          <div class="field" style="margin-top:10px">
            <label for="s-noteT">상담시간 안내 — 제목</label>
            <input class="inp" id="s-noteT" value="${esc(s.note_title || '')}" placeholder="지점 상담 시간">
          </div>
          <div class="field">
            <label for="s-noteB">상담시간 안내 — 내용</label>
            <textarea class="ta" id="s-noteB" rows="2" style="min-height:62px">${esc(s.note_body || '')}</textarea>
          </div>
        </div>

        <div class="group">
          <div class="gtitle">계정 ${staffAll.length}개 · 이름 / 직책 / 전문분야 / 연결처</div>
          ${staffAll.map((st) => `
            <div class="staff-edit" data-staff="${esc(st.id)}">
              <div class="se-head">
                <span class="ava">${esc(initial(st.name))}</span>
                <div><b>${esc(st.name)}</b> <span>${esc(DB.roleLabel(st.role))}${st.role === 'admin' ? ' · 최고 관리자' : ''}</span></div>
                <div style="margin-left:auto">
                  <label class="se-show">
                    <input type="checkbox" data-show ${st.role === 'admin' ? 'disabled' : (st.show_in_banner !== false ? 'checked' : '')}>
                    배너 노출
                  </label>
                </div>
              </div>
              <div class="g2">
                <div class="field"><label>이름</label><input class="inp" data-field="name" value="${esc(st.name)}" maxlength="20"></div>
                <div class="field"><label>직책</label><input class="inp" data-field="title" value="${esc(st.title || '')}" maxlength="30"></div>
                <div class="field"><label>한 줄 전문분야</label><input class="inp" data-field="specialty" value="${esc(st.specialty || '')}" maxlength="60"></div>
                <div class="field"><label>전화번호</label><input class="inp" data-field="phone" value="${esc(st.phone || '')}" placeholder="010-0000-0000" inputmode="tel"></div>
                <div class="field" style="grid-column:1/-1"><label>오픈채팅 주소</label><input class="inp" data-field="open_chat_url" value="${esc(st.open_chat_url || '')}" placeholder="https://open.kakao.com/o/..."></div>
              </div>
              ${st.role === 'admin' ? '<div class="hint">관리자는 고객 화면의 상담 배너에 노출되지 않습니다(모든 권한은 그대로 유지).</div>' : ''}
            </div>`).join('')}
        </div>
        <div class="err" id="setErr"></div>`,
      foot: `${DB.mode === 'demo' ? '<div class="left"><button class="btn btn-line" type="button" id="resetDemo">데모 데이터 초기화</button></div>' : ''}
             <button class="btn btn-line" type="button" data-close="1">취소</button>
             <button class="btn btn-primary" type="button" id="saveSettings">저장</button>`,
      autofocus: false,
      mount: (body, foot) => {
        const val = (id) => body.querySelector('#' + id).value.trim();
        foot.querySelector('#saveSettings').addEventListener('click', async () => {
          const err = body.querySelector('#setErr');
          err.classList.remove('on');
          const staff = Array.from(body.querySelectorAll('[data-staff]')).map((row) => {
            const st = staffAll.find((x) => x.id === row.dataset.staff);
            const get = (k) => row.querySelector(`[data-field="${k}"]`).value.trim();
            return {
              id: row.dataset.staff, role: st.role, sort_order: st.sort_order,
              name: get('name') || st.name, title: get('title'), specialty: get('specialty'),
              phone: get('phone'), open_chat_url: get('open_chat_url'),
              show_in_banner: st.role === 'admin' ? false : row.querySelector('[data-show]').checked
            };
          });
          if (staff.some((x) => !x.name)) { err.textContent = '이름은 비워 둘 수 없습니다.'; err.classList.add('on'); return; }
          const btn = foot.querySelector('#saveSettings');
          btn.disabled = true; btn.textContent = '저장 중…';
          try {
            await DB.saveSettings({
              org_name: val('s-org'), branch_name: val('s-branch'), tagline: val('s-tag'),
              address: val('s-addr'), hours: val('s-hours'), saturday: val('s-sat'),
              consults_count: val('s-consults'), reply_minutes: val('s-reply'),
              note_title: val('s-noteT'), note_body: body.querySelector('#s-noteB').value.trim()
            });
            await DB.saveStaff(staff);
            closeAllModals();
            await reloadData();
            renderStaff();
            renderAuth();
            toast('지점 설정을 저장했습니다. 고객 화면에 바로 반영됩니다.', 'ok');
          } catch (e2) {
            console.error(e2);
            err.textContent = '저장하지 못했습니다. ' + (e2.message || '');
            err.classList.add('on');
            btn.disabled = false; btn.textContent = '저장';
          }
        });
        const reset = foot.querySelector('#resetDemo');
        if (reset) reset.addEventListener('click', async () => {
          DB.resetDemo();
          state.session = DB.getSession();
          closeAllModals();
          await reloadData();
          renderStaff();
          renderAuth();
          toast('데모 데이터를 처음 상태로 되돌렸습니다.', 'ok');
        });
      }
    });
  }

  /* =================================================================
     안내 모달 (지점 소개 / 개인정보 / 준법)
     ================================================================= */
  function openInfo(kind) {
    const s = state.settings;
    if (kind === 'about') {
      const bi = brandInfo(s);
      openModal({
        title: '지점 소개',
        size: 'narrow',
        html: `
          <p style="font-size:12.5px;line-height:1.9;color:var(--body)">
            <b style="color:var(--navy)">${esc(bi.full)}</b>는 보험 보상·청구 정보를 지점 설계사가 직접 정리해 공유하는 공간입니다.
            상담은 지점 설계사 4인(지사장 1 · 설계사 3)이 맡고 있습니다.
          </p>
          <div class="pf-info" style="margin-top:12px"><span>상담 시간</span><b>${esc(s.hours || '-')}</b></div>
          <div class="pf-info"><span>토요일</span><b>${esc(s.saturday || '-')}</b></div>
          <div class="pf-info"><span>위치</span><b>${esc(branchAddress(s))}</b></div>
          <p class="pf-note">${esc(s.note_body || '')}</p>`
      });
      return;
    }
    const text = kind === 'privacy'
      ? ['개인정보처리방침', [
        '1. 수집 항목 — 상담 연결 과정에서 고객이 자발적으로 제공한 이름·연락처·상담 내용. 사이트는 별도의 회원가입 없이 이용할 수 있으며, 방문자의 개인정보를 수집하지 않습니다.',
        '2. 이용 목적 — 보험 보상·청구 상담 및 안내. 그 밖의 목적으로 사용하지 않습니다.',
        '3. 보유 기간 — 상담 종료 후 관련 법령이 정한 기간. 이후 지체 없이 파기합니다.',
        '4. 직원 전용(대외비) 게시글은 지점 직원만 열람할 수 있으며, 외부에 공유되지 않습니다.',
        '5. 문의 — 지점 대표 번호 또는 오픈채팅으로 연락해 주시면 확인해 드립니다.'
      ]]
      : ['준법 안내', [
        '본 사이트는 보험 관련 정보 제공을 목적으로 운영되며, 특정 상품의 모집·권유·광고가 아닙니다.',
        '게시된 보상 사례와 청구 서류는 개별 계약 약관과 사고 내용에 따라 결과가 달라질 수 있습니다. 게시된 내용은 일반적인 정보이며, 개별 계약의 지급 여부를 보장하지 않습니다.',
        '상담 연결은 보험설계사와의 개별 상담으로 이루어지며, 계약 체결 여부는 고객 본인의 판단에 따릅니다.',
        '보험계약자가 기존 보험계약을 해지하고 새로운 보험계약을 체결하는 과정에서 보험료 인상, 보장 내용 변경, 면책·감액기간 재적용 등 불이익이 발생할 수 있습니다.',
        '계약 체결 전 상품설명서 및 약관을 반드시 확인하시기 바랍니다.',
        '보험모집 종사자의 소속·명칭과 모집 질서 준수 사항은 관련 법령 및 GA 내부 기준을 따릅니다.',
        '게시글과 자료의 무단 복제·배포를 금합니다.'
      ]];
    openModal({
      title: text[0],
      size: 'narrow',
      html: text[1].map((p) => `<p style="font-size:11.5px;line-height:1.9;color:var(--body);margin-bottom:9px">${esc(p)}</p>`).join('')
    });
  }

  /* =================================================================
     상황별 보험금 청구 서류 찾기 (고객용)
     · 고객이 상황을 고르면 병원에서 뗄 서류와 챙길 팁을 보여 줍니다.
     · 개인정보 입력 폼은 없고, 어디에도 저장하지 않습니다.
     ================================================================= */
  const CD_LIST = [
    {
      key: 'clinic', emoji: '🤧', label: '감기·통원', sub: '외래 진료·약값',
      head: '감기·장염 등으로 외래 진료를 받았어요',
      coverage: ['실손의료비 (통원)', '처방 약제비'],
      docs: [
        { t: '진료비 계산서·영수증', d: '외래 진료를 본 날짜와 금액이 나오는 정식 영수증. 카드 전표는 안 됩니다.' },
        { t: '진료비 세부산정내역서', d: '비급여 항목이 있으면 꼭 챙기고, 급여만 받은 진료라면 없어도 되는 경우가 많습니다.' },
        { t: '진료기록지 또는 진단서', d: '청구서에 질병명(상병코드)을 적어야 해요. 보험사가 요구하면 진단서로 떼 주세요.' },
        { t: '약국 약제비 영수증', d: '처방전으로 약을 받은 날의 영수증. 병원 영수증과 따로 챙깁니다.' }
      ],
      extras: ['처방전 사본 (약제비 청구 시)', '검사 결과지 (혈액·영상 검사를 했다면)'],
      tips: [
        '통원은 <b>방문한 날 하루 단위</b>로 계산됩니다. 같은 날 병원과 약국을 갔으면 각각 청구해요.',
        '세대마다 <b>통원 자기부담 최소금액</b>이 다릅니다(1·2세대 1~2만 원대, 3세대 2만 원, 4세대 3만 원, 5세대 비중증 5만 원 수준). 금액이 작으면 실손으로 받는 게 거의 없을 수 있어요.',
        '약국 영수증에는 처방전 번호가 있어야 병원 진료와 연결됩니다.',
        '감기 같은 단순 질병 진료는 <b>실손의료비</b>에서만 보상되고, 진단비·수술비와는 관계없어요.'
      ],
      say: '실손 청구용으로 진료비 영수증하고 세부내역서, 질병명이 적힌 서류까지 같이 뗄 수 있을까요?',
      caution: '같은 날 여러 병원을 갔으면 병원별로 영수증이 따로 필요합니다. 약제비는 병원 영수증과 합쳐서 한 번에 청구해도 됩니다.'
    },
    {
      key: 'admit', emoji: '🏥', label: '입원', sub: '질병·사고 입원 치료',
      head: '병원에 입원해서 치료를 받았어요',
      coverage: ['실손의료비 (입원)', '입원일당 (가입한 경우)', '수술비 (수술을 했다면)'],
      docs: [
        { t: '입·퇴원확인서', must: true, d: '입원일과 퇴원일이 적힌 확인서. 입원일당 청구에도 필요합니다.' },
        { t: '진료비 계산서·영수증', d: '퇴원할 때 정산한 최종 영수증.' },
        { t: '진료비 세부산정내역서', d: '입원 기간의 항목별 진료비 내역. 비급여·병실료 확인용.' },
        { t: '진단서 (질병명·상병코드 포함)', d: '왜 입원했는지가 적혀 있어야 해요. 보험사 양식이 있으면 함께 받습니다.' },
        { t: '퇴원 약 처방전·약제비 영수증', d: '퇴원하면서 받은 약이 있으면 따로 챙깁니다.' }
      ],
      extras: ['수술을 했다면 수술기록지 또는 수술확인서', '중환자실·상급병실 이용 내역 (세부내역서에 포함)', '치료 경과 기록지 (장기 입원 시)'],
      tips: [
        '입원실은 <b>일반병실 기준</b>으로 보장되고, 상급병실·1인실 차액은 보장되지 않는 경우가 많습니다.',
        '입원일당은 <b>가입한 특약</b>이 있어야 나옵니다. 질병 입원인지 상해 입원인지에 따라 금액이 다릅니다.',
        '퇴원 후에는 병원 수납창구가 아니라 <b>원무과</b>에서 서류를 다시 떼야 하는 경우가 있어요. 퇴원 전에 미리 신청하세요.',
        '입원 기간이 길면 보험사가 <b>진료 기록</b>을 추가로 요청할 수 있습니다.'
      ],
      say: '입원 확인서하고 진료비 세부내역서, 상병코드 들어간 진단서까지 한 번에 발급해 주세요.',
      caution: '질병·상해 구분과 입원일수는 진단서·입퇴원확인서에 적힌 날짜가 기준입니다. 입원일당의 최소 입원일 조건은 약관을 확인하세요.'
    },
    {
      key: 'surgery', emoji: '🩺', label: '수술', sub: '질병·상해 수술비',
      head: '수술을 받았어요 (질병·상해)',
      coverage: ['실손의료비', '수술비 특약 (1~5종·질병/상해)', '질병·상해 입원일당'],
      docs: [
        { t: '수술확인서 또는 수술기록지', must: true, d: '수술명·수술일·수술 부위가 적힌 서류. 수술비 청구의 핵심입니다.' },
        { t: '진단서 (질병명·상병코드)', d: '수술한 이유가 되는 질병·상해명. 청구서와 글자까지 맞춰 주세요.' },
        { t: '진료비 계산서·영수증', d: '수술비가 포함된 최종 영수증.' },
        { t: '진료비 세부산정내역서', d: '수술료·재료비·검사비 항목별 내역.' },
        { t: '입·퇴원확인서', d: '입원해서 수술했다면 필수. 통원 수술이면 진료 기록으로 대신합니다.' }
      ],
      extras: ['병리조직검사 결과지 (암·종양이 의심되는 수술)', '영상 판독지 (MRI·CT·내시경)', '수술 전후 사진 (피부·외상 등)'],
      tips: [
        '수술비 특약은 <b>약관의 수술분류표</b>에서 몇 종에 해당하는지로 금액이 정해집니다. 가입 시점의 분류표를 봐야 해요.',
        '청구서·진단서·수술기록지의 <b>수술명이 다르면 보완 요청</b>이 옵니다. 같은 표현으로 맞춰 주세요.',
        '내시경·복강경 같은 시술은 <b>수술로 인정되는지</b>가 상품마다 다릅니다.',
        '실손에서 자기부담금을 뺀 나머지와 수술비 특약을 <b>같은 사고로 함께</b> 청구할 수 있습니다.'
      ],
      say: '수술비 청구용 수술 확인서에 수술명이랑 수술일이 자세히 나오게 해 주세요. 진단서도 같이요.',
      caution: '수술일 기준으로 가입한 계약의 약관이 적용됩니다. 감액 기간(가입 초기 일부만 지급)이 있는 상품은 지급률이 달라집니다.'
    },
    {
      key: 'injury', emoji: '🦴', label: '골절·상해', sub: '넘어짐·부딪힘·운동 중 부상',
      head: '넘어지거나 부딪혀서 다쳤어요 (골절·상해)',
      coverage: ['상해 실손의료비', '상해·골절 진단비', '상해 입원일당·수술비', '후유장해 (치료가 끝난 뒤 남은 장해)'],
      docs: [
        { t: '진단서 (상해 원인·부위 포함)', must: true, d: '언제 어떻게 다쳤고 어디가 골절·상해인지. 외부 충격이라는 원인이 드러나야 합니다.' },
        { t: '방사선(X-ray)·CT·MRI 판독지', d: '골절·인대 손상 여부를 확인하는 영상 기록.' },
        { t: '진료비 계산서·영수증', d: '응급실·외래·입원 진료비.' },
        { t: '진료비 세부산정내역서', d: '깁스·보조기·주사 등 항목별 내역.' },
        { t: '입·퇴원확인서', d: '입원했다면 필수.' }
      ],
      extras: ['사고사실확인원·사고 증빙 (교통사고·폭행·제3자 과실이면 필수)', '수술기록지 (수술 시)', '판독의 소견이 포함된 영상 판독지'],
      tips: [
        '<b>상해 진단비</b>는 질병이 아니라 외부 충격으로 생긴 상해라는 점이 진단서에 드러나야 지급됩니다.',
        '다른 사람 과실로 다쳤다면 먼저 상대 보험(자동차·배상책임) 처리와 <b>중복 처리 순서</b>를 확인하세요.',
        '치료가 끝나고 <b>후유장해</b>가 남으면 장해진단서를 받아 별도로 청구합니다. 보통 사고일 기준 180일이 지난 뒤 평가해요.',
        '운동 중 다쳤다면 골절·인대 외에 <b>연골·인대 손상</b>도 영상 기록으로 남겨 두세요.'
      ],
      say: '어떻게 다쳤는지랑 골절 부위가 진단서에 나오게 해 주시고, 영상 판독지도 한 부 받을 수 있을까요?',
      caution: '사고가 난 날짜와 진료 날짜가 다르면 인과관계를 소명해야 합니다. 사고 직후 병원을 못 갔다면 그 경위를 메모해 두세요.'
    },
    {
      key: 'dental', emoji: '🦷', label: '치과', sub: '충치·보철·임플란트·교정',
      head: '치과 치료를 받았어요',
      coverage: ['실손의료비 (급여 치과 진료)', '치아보험 (별도 특약·상품)', '만 65세 이상 임플란트·틀니 (건강보험)'],
      docs: [
        { t: '진단서 또는 치료확인서', must: true, d: '치아 번호·진단명·치료 내용(크라운·신경치료·임플란트 등).' },
        { t: '치료 전·후 방사선 사진', d: '파노라마·CT 등. 보철·임플란트는 전후 사진이 있어야 심사가 빠릅니다.' },
        { t: '진료비 계산서·영수증', d: '급여·비급여를 구분한 영수증.' },
        { t: '진료비 세부산정내역서', d: '재료비·보철료를 항목별로 확인.' },
        { t: '치과보험사 청구서', d: '치아보험은 보험사 양식에 치과의원 확인·날인이 필요합니다.' }
      ],
      extras: ['치료 계획서 (브릿지·교정·전체 보철처럼 기간이 긴 치료)', '치과의원 직인 날인 (보험사 양식)'],
      tips: [
        '치아보험은 <b>보장 개시일(보통 90일~1년)</b>이 지나야 보장되고, 재료·치료 종류마다 한도가 정해져 있습니다. 가입 전 병력도 확인하세요.',
        '실손은 <b>급여로 받은 치과 치료</b>(신경치료·발치·스케일링 일부 등)만 기본 보장합니다. 임플란트·크라운 같은 비급여는 세대별로 달라요(5세대는 비중증 비급여 자기부담 50%·연 1,000만 원).',
        '만 65세 이상은 <b>틀니·임플란트에 건강보험이 적용</b>됩니다(적용 범위와 본인부담률은 진료 전 확인).',
        '같은 치아를 반복해서 치료했다면 진료기록이 심사에 도움이 됩니다.'
      ],
      say: '보험 청구용으로 치아 번호 적힌 진단서, 치료 전 사진, 영수증하고 세부내역서까지 떼 주세요.',
      caution: '치료 시작 전에 보험사에 보장 여부를 미리 확인하면 나중에 지급이 안 되는 일을 줄일 수 있습니다. 치료 완료 후에는 보험사가 확인서를 요청할 수 있습니다.'
    },
    {
      key: 'cancer', emoji: '🎗️', label: '암·중대질환', sub: '암·뇌·심장 진단·치료',
      head: '암·뇌혈관·심장질환으로 진단받았어요',
      coverage: ['암·뇌·심장 진단비', '암·순환계 통합치료비 특약', '실손의료비 (중증 비급여 포함)', '수술비·표적항암 등 특약'],
      docs: [
        { t: '진단서 (암 종류·병기·확정진단일·상병코드)', must: true, d: '진단비의 기준이 되는 서류. 확정 진단일이 정확해야 합니다.' },
        { t: '병리조직검사 결과지', d: '암 진단의 핵심 근거. 유사암·소액암 구분에도 쓰입니다.' },
        { t: '영상검사 판독지 (CT·MRI·PET)', d: '병기·전이 여부 확인.' },
        { t: '진료비 계산서·영수증', d: '치료비(수술·항암·방사선)별로 챙깁니다.' },
        { t: '진료비 세부산정내역서', d: '비급여 항암약물·표적치료 내역.' },
        { t: '입·퇴원확인서·수술기록지', d: '입원·수술 치료를 했다면 함께.' }
      ],
      extras: ['항암치료 확인서·처방 기록', '전원·전조치료 확인서 (다른 병원에서 옮겼다면)'],
      tips: [
        '진단비는 <b>확정 진단일</b>이 기준입니다. 청구서의 진단일과 진단서의 확정일을 맞춰 주세요.',
        '<b>원발·전이·재발</b>을 구분하는 상품이 많습니다. 발병 부위와 전이 여부를 진단서에 명확히 적어 주세요.',
        '같은 암이라도 <b>갑상선암·유사암·소액암</b>은 지급률이 다를 수 있어요.',
        '실손 5세대는 암·뇌·심장 같은 <b>중증 비급여</b>를 연 5,000만 원·자기부담 30%로 유지합니다. 비급여 항암약물은 세부내역서·처방 기록이 있어야 구분됩니다.'
      ],
      say: '진단서에 암 종류랑 병기, 확정 진단일이 꼭 들어가게 해 주시고, 병리 결과지랑 영상 판독지도 같이 받을 수 있을까요?',
      caution: '진단비는 진단 후 바로 청구하세요. 치료가 길어지면 진단비와 치료비를 따로 청구하는 게 보완을 줄입니다. 지급은 약관의 감액·면책 기간에 따라 달라질 수 있습니다.'
    },
    {
      key: 'nonreimb', emoji: '💆', label: '도수·비급여 치료', sub: '도수·체외충격파·비급여 주사·MRI',
      head: '도수치료·비급여 주사·MRI 같은 비급여 치료를 받았어요',
      coverage: ['실손의료비 비급여 특약', '3대 비급여 (도수·체외충격파·비급여 주사)'],
      docs: [
        { t: '진단서 또는 의사 소견서', must: true, d: '질병명과 치료 필요성. 도수치료가 필요하다는 소견이 있어야 합니다.' },
        { t: '진료비 세부산정내역서', d: '도수·충격파·주사 등 항목별 코드와 횟수가 나오는 내역서.' },
        { t: '회차별 진료비 영수증', d: '받은 날짜와 횟수가 보이게 회차별로 끊어 주세요.' },
        { t: '진료기록지 (치료 경과)', d: '어느 부위를 몇 회 받았는지 치료 경과 기록.' },
        { t: '처방전 (비급여 주사제)', d: '어떤 주사를 맞았는지 확인용.' }
      ],
      extras: ['비급여 MRI 촬영·판독지', '물리치료 처방 내역서'],
      tips: [
        '<b>가입 세대</b>가 가장 중요합니다. 3세대는 3대 비급여 특약에 가입했을 때만, 4세대는 비급여 특약, <b>5세대는 도수·체외충격파·비급여 주사가 보장에서 제외</b>됩니다.',
        '3세대 이후는 <b>연간 횟수·금액 한도</b>와 자기부담률(30% 수준, 5세대 비중증은 50%)이 있습니다.',
        '치료 받기 전에 <b>보험사에 보장 여부를 확인</b>해 두면, 나중에 전액 본인 부담이 되는 일을 줄입니다.',
        '한도가 남았는지 보험사 앱에서 확인하고, <b>회차별로</b> 영수증을 모아 두세요.'
      ],
      say: '도수치료에 질병명이랑 치료 필요성 소견을 넣어 주시고, 회차별로 날짜가 보이는 영수증을 주세요.',
      caution: '5세대 실손은 비중증 비급여 자기부담 50%·연 1,000만 원이고 도수·체외충격파·비급여 주사는 전액 본인 부담입니다. 4세대도 재가입 시 5세대로 바뀝니다.'
    },
    {
      key: 'traffic', emoji: '🚗', label: '교통사고·운전자', sub: '자동차보험·운전자보험',
      head: '교통사고를 당했거나 냈어요',
      coverage: ['자동차보험 (대인배상·대물배상)', '운전자보험 (형사·행정 비용)', '자동차보험 자기신체사고·자동차상해', '실손의료비 (본인부담 부분)'],
      docs: [
        { t: '교통사고사실확인원', must: true, d: '경찰서 발급. 사고 일시·장소·상황이 적힌 기본 서류.' },
        { t: '진단서 (상해 부위·치료 기간)', d: '치료기간·입원 기간이 적혀 있어야 대인 접수가 됩니다.' },
        { t: '영상 판독지 (X-ray·CT·MRI)', d: '골절·인대·내부 손상 확인.' },
        { t: '진료비 계산서·영수증', d: '병원·한의원 진료비.' },
        { t: '입·퇴원확인서', d: '통원 치료기간·입원일 확인.' }
      ],
      extras: ['의사 소견서 (향후치료비 청구 시)', '보험사 대인 접수 서류 (회사 양식)', '처분 결과 통지서·수사 관련 서류 (운전자보험)', '합의·판결 관련 서류 (변호사선임비·합의금 청구 시)'],
      tips: [
        '대인배상은 <b>상대 차 보험사</b>, 내 몸은 <b>내 차 보험의 자기신체사고·자동차상해</b> 또는 <b>실손</b>으로 받습니다.',
        '2026년 9월 10일 이후 사고부터, 염좌·타박상 경상환자가 <b>8주를 넘겨 치료</b>하려면 치료 필요성 검토를 받아야 합니다(임산부·만 7세 이하 영유아 제외).',
        '향후치료비는 1~11급 중상환자 중 장래 치료 필요성이 인정되는 경우에만 지급하고, 경상환자는 실제 쓴 치료비를 보장합니다(2026-10-25 이후 책임개시 계약부터).',
        '<b>운전자보험은 자동차보험과 별개</b>입니다. 교통사고처리지원금·벌금·변호사선임비처럼 자동차보험이 덮지 않는 형사·행정 비용을 보장하니 가입 조건을 확인하세요.',
        '실손은 자동차보험에서 받지 못한 본인부담 부분만 청구합니다. 같은 치료비를 두 번 받지는 않아요.'
      ],
      say: '교통사고사실확인원하고 진단서(치료기간 포함), 영상 판독지까지 대인 접수용으로 준비해 주세요.',
      caution: '사고가 난 날짜와 차량의 책임개시일(약관이 적용되는 날짜)을 적어 두세요. 상대 차가 있다면 상대 차 약관의 시작일까지 확인해야 합니다.'
    }
  ];

  const cdFind = (key) => CD_LIST.find((s) => s.key === key) || null;

  function renderCdCats() {
    const box = $('#cdCats');
    if (!box) return;
    const cnt = $('#cdCnt');
    if (cnt) cnt.textContent = `${CD_LIST.length}가지 상황`;
    box.innerHTML = CD_LIST.map((s) => {
      const on = state.cd.key === s.key;
      return `<button type="button" class="cd-cat ${on ? 'on' : ''}" role="tab" aria-selected="${on}" data-cd="${esc(s.key)}">
        <b><span aria-hidden="true">${s.emoji}</span>${esc(s.label)}</b>
        <span>${esc(s.sub)}</span>
      </button>`;
    }).join('');
  }

  function cdCopyText(s) {
    const lines = [`[상황별 보험금 청구 서류 — ${s.label}]`, `· ${s.head}`, '', '[필수 서류]'];
    s.docs.forEach((d, i) => lines.push(`${i + 1}. ${d.t} — ${d.d}`));
    if (s.extras && s.extras.length) {
      lines.push('', '[있으면 챙기면 좋은 서류]');
      s.extras.forEach((e) => lines.push(`· ${e}`));
    }
    lines.push('', '[챙길 팁]');
    s.tips.forEach((t) => lines.push('· ' + String(t).replace(/<[^>]+>/g, '')));
    lines.push('', `[병원에서] ${s.say}`, '', '※ 실제 필요 서류와 지급 여부는 가입한 보험회사 약관과 진료 내용에 따라 달라집니다.');
    return lines.join('\n');
  }

  function renderCdResult(scroll) {
    const box = $('#cdResult');
    if (!box) return;
    const s = cdFind(state.cd.key);
    if (!s) {
      box.innerHTML = `<div class="cd-result-empty"><b>위에서 상황을 하나 골라 주세요.</b><br>고르는 즉시 병원에서 떼야 할 서류와 챙길 팁이 나옵니다. 입력하실 정보는 없습니다.</div>`;
      return;
    }
    box.innerHTML = `
      <div class="cd-res-head">
        <div class="hl">
          <span class="qc-no">STEP 02 · ${esc(s.label)}</span>
          <h3>${s.emoji} ${esc(s.head)}</h3>
          <div class="cd-chips">${s.coverage.map((c) => `<span class="cd-chip">${esc(c)}</span>`).join('')}</div>
        </div>
      </div>
      <div class="cd-cols">
        <div class="cd-box must">
          <div class="bt"><i></i>병원에서 떼야 할 서류 ${s.docs.length}가지</div>
          <ol class="cd-docs">
            ${s.docs.map((d) => `<li><b>${esc(d.t)}${d.must ? '<em>우선</em>' : ''}</b><span>${esc(d.d)}</span></li>`).join('')}
          </ol>
          ${(s.extras && s.extras.length) ? `<div class="cd-sub">있으면 함께 챙기면 좋은 서류</div>
          <ul class="cd-extras">${s.extras.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}
        </div>
        <div class="cd-box">
          <div class="bt"><i></i>챙길 팁 · 놓치기 쉬운 점</div>
          <ul class="cd-tips">${s.tips.map((t) => `<li>${t}</li>`).join('')}</ul>
          <div class="cd-say"><b>병원 수납·원무과에서 이렇게 말해 보세요</b>“${esc(s.say)}”</div>
        </div>
      </div>
      <div class="cd-caution"><b>잠깐 — </b>${esc(s.caution)}</div>
      <div class="cd-tools">
        <button class="cd-copy" type="button" id="cdCopy">${I.file}서류 체크리스트 복사</button>
        <button class="cd-copy" type="button" id="cdConsult2">${I.chat}설계사에게 물어보기</button>
      </div>`;
    const c2 = $('#cdConsult2');
    if (c2) c2.addEventListener('click', openConsultList);
    if (scroll && window.matchMedia('(max-width: 760px)').matches) {
      setTimeout(() => box.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
    }
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) { /* 아래 대체 방법으로 */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  function bindClaimDocs() {
    const cats = $('#cdCats');
    if (cats) cats.addEventListener('click', (e) => {
      const b = e.target.closest('[data-cd]');
      if (!b) return;
      state.cd.key = b.dataset.cd;
      renderCdCats();
      renderCdResult(true);
    });
    const box = $('#cdResult');
    if (box) box.addEventListener('click', async (e) => {
      if (!e.target.closest('#cdCopy')) return;
      const s = cdFind(state.cd.key);
      if (!s) return;
      const ok = await copyText(cdCopyText(s));
      toast(ok ? '서류 체크리스트를 복사했습니다. 카톡·메모에 붙여 넣어 쓰세요.' : '복사가 막혔습니다. 목록을 길게 눌러 복사해 주세요.', ok ? 'ok' : 'err');
    });
    renderCdCats();
    renderCdResult(false);
  }

  function renderCdCta() {
    const box = $('#cdCta');
    if (!box) return;
    const staff = state.banner || [];
    const lead = staff.find((s) => s.role === 'branch_manager') || staff[0];
    const hours = (state.settings && state.settings.hours) || '';
    box.innerHTML = `
      <div class="cl">
        <span class="c-tag">CONSULT · 지점 설계사 ${staff.length || 5}인</span>
        <b>이 서류가 맞는지, 설계사에게 사진 한 장으로 물어보세요</b>
        <p>병원에서 받은 서류를 찍어 보내 주시면 빠진 항목을 확인해 드립니다. 이름·주민등록번호는 가리고 보내셔도 됩니다.</p>
      </div>
      <div class="acts">
        <button class="dq-qbtn" type="button" id="cdConsult">4인 상담 연결 ${I.arrow}</button>
        ${lead ? `<div class="dq-crow">${contactBtns(lead, 'dq-cb')}</div>` : ''}
      </div>
      ${lead ? `<div class="dq-ctanote" style="flex:1 1 100%">${esc(lead.name)} ${lead.role === 'branch_manager' ? '지사장' : ''} 바로 연결 · ${esc(hours)}</div>` : ''}`;
    const b = box.querySelector('#cdConsult');
    if (b) b.addEventListener('click', openConsultList);
  }

  /* =================================================================
     2027년 새해 달라지는 보험 핵심 7가지 (고객용)
     · 2026-12-31까지 공표된 공식 자료 기준(기준일 2027-01-01). 확정과 시행 예정을 구분합니다.
     ================================================================= */
  const NY_CARDS = [
    {
      status: '확정 · 5월 22일 마감', cls: 'ok',
      title: '실손 5세대 전환 할인, 신청은 2027년 5월 22일까지',
      wallet: '대상이면 3년 동안 5세대 보험료의 50%만 냅니다.',
      points: [
        '대상은 2013년 3월 이전에 가입했고 재가입 조건이 없는 1·2세대 계약입니다. 보험사가 먼저 권하지는 못하고, 본인이 요청해야 신청할 수 있습니다.',
        '5세대는 비급여를 중증(한도 5,000만 원·자기부담 30%)과 비중증(연 1,000만 원·50%)으로 나눕니다. 도수치료·체외충격파·비급여 주사는 보장에서 빠집니다.',
        '전환 뒤 3개월 안이면 보험금을 받았어도, 6개월 안이면 수령이 없을 때 되돌릴 수 있습니다(계약자당 1회).'
      ],
      todo: '지난 3년 실손보험료와 받은 보험금을 비교해 보세요. 유지한다면 선택형 할인특약(도수·MRI 면책 등)도 함께 견줘 보시고요.'
    },
    {
      status: '확정 · 평균 9.2% 인상', cls: 'ok',
      title: '1월 실손 갱신, 2027년 평균 9.2% 인상…내 인상률은 안내장에서 확인',
      wallet: '갱신 안내장에서 내 보험료·내 세대·최근 3년 수령액부터 봅니다.',
      points: [
        '생명·손해보험협회 발표(2026.12.23) 기준 2027년 실손보험료는 전 세대 평균 약 9.2% 오릅니다(1세대 8%대, 2~4세대 9%대). 2026년 평균 7.8%보다 1.4%포인트 높은 수준입니다.',
        '9.2%는 보험사 평균이라 내 인상률은 갱신일·나이·회사 손해율에 따라 다릅니다. 2027년에 갱신이 돌아오지 않는 1·2세대 계약은 보험료가 그대로일 수 있습니다.',
        '4세대는 재가입 주기가 5년이라 재가입 안내를 받으면 5세대 상품으로 바뀝니다. 안내문의 유예기간을 넘기면 신규 심사를 받아야 해 병력에 따라 가입이 어려울 수 있습니다.'
      ],
      todo: '1월에 갱신된다면 안내장이 오기 전에 보험사 앱에서 내 세대와 지난 3년 수령액을 확인해 두세요.'
    },
    {
      status: '2027년 갱신분부터 적용', cls: 'ok',
      title: '자동차보험, 1월 1일 새 제도는 없지만 2026년 약관이 갱신분에 적용됩니다',
      wallet: '2027년 갱신 계약 대부분이 향후치료비·8주 기준의 영향을 받습니다.',
      points: [
        '향후치료비는 1~11급 중상환자 중 장래 치료 필요성이 객관적으로 인정되는 경우에만 지급하고, 염좌·타박상 같은 12~14급 경상환자는 실제 쓴 치료비를 보장합니다(2026-10-25 이후 책임개시 계약부터).',
        '2026년 9월 10일 이후 사고부터는 경상환자가 8주를 넘겨 치료하려면 치료 필요성 검토를 받아야 합니다. 임산부와 만 7세 이하 영유아는 원칙적으로 빠집니다.',
        '운전자보험은 자동차보험과 별개 상품입니다. 벌금·형사합의금·변호사선임비처럼 자동차보험이 덮지 않는 형사·행정 비용을 다루니, 가입한 조건(지급사유·한도)을 갱신 때 함께 확인해 두세요.'
      ],
      todo: '내 자동차보험 갱신일과 사고일 기준 약관을 확인하세요. 사고가 나면 상대 차 보험의 약관 시작일도 봐야 합니다.'
    },
    {
      status: '2027.12.31까지 · 연장 미정', cls: 'wait',
      title: '다자녀 가구 자동차 취득세 감면, 2027년이 현행 기준 마지막 해입니다',
      wallet: '18세 미만 자녀 2명 50%(최대 70만 원), 3명 이상 면제(최대 140만 원).',
      points: [
        '6인승 이하 승용차, 가구당 1대, 2027년 12월 31일까지 취득분이 대상입니다. 2028년 이후 연장 여부는 아직 정해지지 않았습니다.',
        '다자녀 고속도로 통행료 할인(주말·공휴일 2자녀 10%·3자녀 20%, 2029년 8월 21일까지)과 KTX 다자녀 할인은 기간이 남아 있습니다.',
        '다자녀 기준이 제도마다 다릅니다(취득세 18세 미만 2명 / 고속도로 19세 미만 2명 / KTX 25세 미만 2명). 신청해야 받는 혜택이 대부분이라 1월에 한 번 정리해 두면 편합니다.'
      ],
      todo: '올해 안에 차를 바꿀 계획이면 취득세 감면 신청 시점을, 내년에 바꿀 거라면 2028년 연장 여부를 확인하세요.'
    },
    {
      status: '2026년 귀속분 · 2027년 1~2월 신고', cls: 'ok',
      title: '연말정산, 보장성보험료 공제는 기본공제에 올린 사람부터 확인하세요',
      wallet: '보장성보험료 연 100만 원 한도 세액공제 12%(장애인전용 15%).',
      points: [
        '부모님·자녀 명의 보장성보험료도 기본공제에 올린 사람만 공제받을 수 있습니다. 올리지 못하면 그 영수증은 공제에서 빠집니다.',
        '2026년 귀속 연말정산은 2027년 1~2월에 하고, 12월 31일까지 쓴 돈과 12월분 보험료가 반영됩니다. 12월분이 밀리면 내년 몫으로 넘어갑니다.',
        '신용·체크카드 대중교통 사용액의 40% 별도 세액공제는 2027년 사용분부터 없어집니다. 2026년에 쓴 교통비는 종전 규정대로 공제되니 올해 사용분은 확인해 두세요.'
      ],
      todo: '1월에 챙길 영수증 3종 — 보장성보험료 납입증명서, 부모님·자녀 명의 보험 증권(기본공제 여부), 카드 사용 내역.'
    },
    {
      status: '2027년 3월 시행 예정', cls: 'wait',
      title: '의료자문 소비자 선택권 강화 — 상급종합병원 진단은 원칙적으로 자문 제한',
      wallet: '2027년 3월부터 보험사가 상급종합병원 진단으로 의료자문을 하는 건 원칙적으로 제한됩니다.',
      points: [
        '금융감독원이 생명·손해보험협회와 함께 「의료자문 표준내부통제기준」을 2026년 12월 28일 개정했습니다. 보험사 내규 개정과 전산 정비를 거쳐 2027년 3월부터 시행 예정입니다.',
        '상급종합병원(2026년 12월 기준 47곳)의 진단·수술·입원치료에 대한 의료자문은 원칙적으로 제한하고, 객관적인 필요성이 있을 때만 소비자보호 임원 등이 참여하는 의료자문관리위원회의 사전 심의를 거쳐 실시합니다.',
        '회사가 자체 의료자문을 할 때도 여러 의료기관을 제시해 고객과 협의로 자문기관을 정하고, 주치의 소견을 포함한 의료자료를 자문의에게 넘기며, 질의 내용은 미리 안내해 동의를 받아야 합니다. 요청하면 의사 성명·면허번호를 비식별 처리한 자문회신서 원문을 받을 수 있습니다.',
        '보험금 부지급을 유발하는 성과평가지표(KPI)는 폐지되고, 의료자문 중개업체는 연 1회 이상 현장 점검을 받습니다. 대한의사협회 시범사업은 2027년 6월 말까지 연장됩니다.'
      ],
      todo: '보험금 청구 뒤 의료자문 이야기가 나오면 무엇을 왜 묻는지 먼저 확인하고, 동의 전에 질의 내용을 보험사에 요청해 확인하세요. 시행 뒤에도 지급 여부는 약관과 심사 결과에 따라 정해집니다.'
    },
    {
      status: '2027년 1월 1일 시행', cls: 'ok',
      title: '보험 판매수수료 분급제 — 새로 가입하는 보장성 보험부터 최대 4년 분급',
      wallet: '이미 가입한 보험의 보장 내용은 그대로이고, 1월 1일 이후 새로 체결하는 계약에 적용됩니다.',
      points: [
        '2027년 1월 1일 이후 체결하는 보장성 보험계약(일반손해보험·자동차보험 제외)부터 설계사에게 지급하는 판매수수료가 선지급수수료와 유지관리수수료(매월 분급)로 나뉩니다. 2027~2028년 계약은 최대 4년, 2029년 1월 이후 계약은 최대 7년 분급입니다.',
        '수수료 총액을 줄이는 것이 아니라 지급 시기를 나누는 제도입니다. 수수료 지급한도는 계약체결비용과 표준해약공제액(종신사망보험은 1.4배) 중 적은 금액을 넘지 않도록 상한이 정해집니다.',
        'GA 소속 설계사에 대한 1,200%룰은 2026년 7월부터 적용 중이고, 1차연도 수수료 외에 정착지원금·시책 수수료까지 포함해 한도를 계산합니다. 상품별 수수료율은 보험사가 GA와 협의해 정하며, 새 기준은 2027년 1월 초에 확인될 전망입니다.'
      ],
      todo: '1월에 새로 가입하는 상품은 설계사 수수료 기준이 바뀐다고 해서 고객 보험료나 보장이 달라지는 것은 아니라는 점을 함께 안내하세요.'
    }
  ];

  function renderNewYear() {
    const box = $('#nyCards');
    if (!box) return;
    box.innerHTML = NY_CARDS.map((c, i) => `
      <article class="ny-card">
        <div class="ny-top"><span class="no">${String(i + 1).padStart(2, '0')}</span><em class="ny-pill ${c.cls}">${esc(c.status)}</em></div>
        <h4>${esc(c.title)}</h4>
        <p class="ny-wallet"><span>내 지갑에는</span>${esc(c.wallet)}</p>
        <ul class="ny-list">${c.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
        <div class="ny-todo"><b>지금 해 둘 일</b>${esc(c.todo)}</div>
      </article>`).join('');
  }

  function nyShareLink() {
    const base = (location.origin && location.origin !== 'null')
      ? location.origin + location.pathname
      : 'https://plannerday.github.io/prime227/';
    return base + '#newyear';
  }

  function nyShareText() {
    return [
      '[2027년 새해 달라지는 보험 핵심 7가지]',
      '새해 복 많이 받으세요! 2027년에 달라지는 보험·보험료 관련 내용 중 꼭 알아 두시면 좋은 7가지만 추려 정리했습니다.',
      '',
      '1. 실손 5세대 전환 할인 — 2027년 5월 22일 신청 마감 (대상이면 3년간 보험료 50%)',
      '2. 실손보험료 1월 갱신 — 2027년 평균 9.2% 인상, 내 인상률은 안내장에서 확인',
      '3. 자동차보험 — 1월 1일 새 제도는 없고, 2026년 바뀐 약관이 갱신분에 적용',
      '4. 다자녀 자동차 취득세 감면 — 2027년이 현행 기준 마지막 해 (연장 미정)',
      '5. 연말정산 — 보장성보험료 세액공제는 기본공제에 올린 사람부터 확인',
      '6. 의료자문 제도 개선 — 2027년 3월부터 상급종합병원 진단 의료자문 원칙적 제한',
      '7. 판매수수료 분급제 — 2027년 1월 1일 이후 새 계약부터 최대 4년 분급 (보장 내용은 그대로)',
      '',
      `자세히 보기 → ${nyShareLink()}`,
      '',
      '※ 일반 정보이며 특정 상품 권유가 아닙니다. 개별 계약·약관에 따라 다릅니다.'
    ].join('\n');
  }

  function bindNewYear() {
    renderNewYear();
    const btn = $('#nyCopy');
    if (btn) btn.addEventListener('click', async () => {
      const ok = await copyText(nyShareText());
      toast(ok ? '안부 톡에 보낼 문구와 링크를 복사했습니다. 카톡에 붙여 넣어 보내세요.' : '복사가 막혔습니다. 주소를 길게 눌러 복사해 주세요.', ok ? 'ok' : 'err');
    });
  }

  function renderNyCta() {
    const box = $('#nyCta');
    if (!box) return;
    const staff = state.banner || [];
    const lead = staff.find((s) => s.role === 'branch_manager') || staff[0];
    const hours = (state.settings && state.settings.hours) || '';
    box.innerHTML = `
      <div class="cl">
        <span class="c-tag">CONSULT · 지점 설계사 ${staff.length || 5}인</span>
        <b>우리 가족 보험에 어떻게 적용되는지 설계사에게 물어보세요</b>
        <p>내 실손 세대와 갱신 시점, 자동차보험 만기만 알려 주시면 해당되는 것만 짚어 드립니다.</p>
      </div>
      <div class="acts">
        <button class="dq-qbtn" type="button" id="nyConsult">4인 상담 연결 ${I.arrow}</button>
        ${lead ? `<div class="dq-crow">${contactBtns(lead, 'dq-cb')}</div>` : ''}
      </div>
      ${lead ? `<div class="dq-ctanote" style="flex:1 1 100%">${esc(lead.name)} ${lead.role === 'branch_manager' ? '지사장' : ''} 바로 연결 · ${esc(hours)}</div>` : ''}`;
    const b = box.querySelector('#nyConsult');
    if (b) b.addEventListener('click', openConsultList);
  }

  /* =================================================================
     1분 간편 문의함 — 고객 접수 폼 + 직원 전용 문의함 + 🔒 비밀글 게시판
     · 고객(비로그인 포함): 관심 분야·내용·닉네임(선택)·연락처(필수: 카톡 ID/이메일)
       + 조회 비밀번호(숫자 4자리, 필수) + 개인정보 수집·이용 동의(필수)
       → create_public_inquiry RPC(서버에서 SHA-256 해시 저장) / 데모는 localStorage에 해시 저장
     · 접수 완료 화면: 지점 오픈채팅 링크가 설정돼 있으면 바로가기 버튼 노출
     · 🔒 최근 상담 문의 내역: 누구나 보는 마스킹된 목록(id·topic·masked_nickname·status·created_at만)
       · 클릭 → 4자리 비밀번호 → 일치할 때만 본문·답변 표시(연락처·해시는 절대 응답에 없음)
       · [안내 예시] 2건은 실제 문의·후기가 아님을 표시한 작성 예시
     · 직원 로그인: 들어온 문의 목록·답변 작성(저장 → 답변완료) · 상태(접수 ↔ 답변완료)
     ================================================================= */
  const IQ_TOPIC_LABEL = {
    kakao: '카톡 ID',
    email: '이메일'
  };

  /* [안내 예시] — 실제 고객 문의·후기가 아닙니다. 작성 방법을 돕기 위한 고정 예시 2건 */
  const IQ_EXAMPLES = [
    {
      key: 'ex-claim',
      topic: '실비·청구 서류',
      title: '실비 청구 서류가 궁금할 때',
      q: '백내장 수술을 받았는데 실손 청구할 때 병원에서 어떤 서류부터 떼야 하나요?',
      a: '진단서, 진료비 세부내역서(계산서·영수증), 카드전표나 현금영수증을 먼저 챙기시면 됩니다. 보험사 앱 청구 메뉴에서 사진으로 올리면 대부분 접수되고, 가입하신 실손 세대와 특약에 따라 서류가 조금 다를 수 있어요. 청구 전에 가입 보험사 안내를 한 번 확인해 보시고, 궁금한 점은 이 화면의 1분 간편 문의함에 남겨 주세요.'
    },
    {
      key: 'ex-check',
      topic: '보장 점검',
      title: '가족 보험 점검이 궁금할 때',
      q: '가족 보험을 10년째 그대로 두고 있는데, 지금이라도 한 번 점검받아야 할까요?',
      a: '10년 전에 가입한 보험은 그사이 바뀐 제도나 중복 보장이 섞여 있을 수 있어 한 번 정리해 보시는 게 좋습니다. 가입 보험사와 상품명, 증권 사진만 알려 주시면 겹치는 보장이 있는지, 지금 그대로 두면 무엇을 확인해야 하는지 순서대로 짚어 드립니다. 갈아타기는 서두르지 마시고 기존 계약의 해지·전환 조건을 먼저 확인해 주세요.'
    }
  ];

  function iqSyncContact() {
    const type = $('#iqContactType').value === 'email' ? 'email' : 'kakao';
    const inp = $('#iqContactValue');
    if (!inp) return;
    inp.disabled = false;
    if (type === 'kakao') {
      inp.type = 'text';
      inp.placeholder = '예) kakaoid (오픈채팅 프로필 ID)';
    } else {
      inp.type = 'email';
      inp.placeholder = '예) name@example.com';
    }
  }

  /* ---------------- 담당 설계사 지정 (2026-12-23) --------------
     · 추가 DB 컬럼 없이 기존 스키마와 호환: 저장되는 content 맨 앞에
       `[지정: 이름 직책]\n` 태그를 붙이고, 직원 문의함·비밀번호 열람 화면에서 파싱해 보여줍니다.
     · 공개 비밀글 목록에는 본문이 노출되지 않으므로 기존 표시(🔒 [분야] 닉네임 · 날짜 · 상태) 그대로입니다. */
  const IQ_ASSIGN_RE = /^\s*\[지정:\s*([^\]\n]{1,60})\]\s*\n?/;
  const IQ_CONTENT_MAX = 500;

  function iqStaffList() {
    return (state.banner || []).filter((s) => s && s.role !== 'admin');
  }

  function iqStaffTitle(s) {
    const raw = String((s && (s.title || (DB && DB.roleLabel ? DB.roleLabel(s.role) : ''))) || '');
    return raw.split('·')[0].trim();
  }

  function iqStaffLabel(s) {
    return (String(s.name || '').trim() + ' ' + iqStaffTitle(s)).trim();
  }

  function iqParseContent(raw) {
    const s = String(raw || '');
    const m = s.match(IQ_ASSIGN_RE);
    if (!m) return { staff: '', body: s };
    return { staff: m[1].trim(), body: s.slice(m[0].length) };
  }

  function renderIqStaffOptions() {
    const sel = $('#iqStaff');
    if (!sel) return;
    const cur = sel.value;
    const list = iqStaffList();
    sel.innerHTML = '<option value="">지점 공통 · 빠른 배정</option>'
      + list.map((s) => `<option value="${esc(s.id)}">${esc(iqStaffLabel(s))}</option>`).join('');
    sel.value = list.some((s) => s.id === cur) ? cur : '';
    iqSyncStaffPick();
  }

  function iqSyncStaffPick() {
    const sel = $('#iqStaff');
    const block = $('#iqStaffBlock');
    const pick = $('#iqStaffPick');
    const help = $('#iqStaffHelp');
    if (!sel) return;
    const s = iqStaffList().find((x) => x.id === sel.value);
    if (block) block.classList.toggle('picked', !!s);
    if (pick) pick.hidden = !s;
    if (help) {
      help.innerHTML = s
        ? `💬 <b>${esc(iqStaffLabel(s))}</b> 담당으로 접수됩니다. 답변은 남겨 주신 연락처로 드립니다.`
        : '<b>지점 공통 · 빠른 배정</b>은 접수 순서대로 담당 설계사를 정합니다. 특정 설계사에게 묻고 싶으면 위에서 고르세요.';
    }
  }

  /* 설계사 카드의 `💬 이 설계사에게 문의` → 간편 문의 탭으로 이동·해당 설계사 자동 선택·내용 칸 포커스 */
  function openStaffInquiry(staffId) {
    const staff = iqStaffList().find((s) => s.id === staffId) || (state.banner || []).find((s) => s.id === staffId);
    showView('inquiry');
    renderInquiry();
    if (!staff) return;
    if (DB.isStaff()) {
      toast('지금은 직원 계정으로 로그인되어 문의함이 열려 있습니다. 고객 화면에서 문의를 남길 수 있습니다.');
      return;
    }
    const form = $('#iqForm');
    const done = $('#iqDone');
    if (form && form.hidden) {
      if (done) done.hidden = true;
      form.hidden = false;
    }
    const sel = $('#iqStaff');
    if (sel) {
      if (![...sel.options].some((o) => o.value === staffId)) renderIqStaffOptions();
      sel.value = staffId;
      iqSyncStaffPick();
    }
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ta = $('#iqContent');
    requestAnimationFrame(() => {
      const box = $('#iqFormBox');
      if (box) box.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      if (ta) setTimeout(() => ta.focus({ preventScroll: true }), reduce ? 60 : 380);
    });
  }

  /* 접수 완료 화면의 '오픈채팅으로 바로 문의하기' 링크:
     · 담당 설계사를 지정해 접수했으면 그 설계사(state.banner / state.staff)의 open_chat_url을 최우선으로 씁니다.
     · 지정 설계사 오픈채팅이 없으면 지점 설정(state.settings.open_chat_url) → 지사장(대표) 오픈채팅 순으로 폴백합니다.
     · 자리표시(0이 5자리 이상·빈 값·…)는 링크로 쓰지 않으며, 유효한 URL이 없으면 버튼을 숨깁니다. */
  function iqValidChatUrl(u) {
    const url = safeUrl(u);
    return url && !isPlaceholderChat(u) ? url : '';
  }

  function iqBranchOpenChatUrl() {
    const fromSettings = iqValidChatUrl(state.settings && state.settings.open_chat_url);
    if (fromSettings) return fromSettings;
    const banner = state.banner || [];
    const lead = banner.find((s) => s.role === 'branch_manager') || banner[0];
    return iqValidChatUrl(lead && lead.open_chat_url);
  }

  /* 반환: { url, label, who } — who는 지정 설계사 본인 오픈채팅으로 바로 연결될 때만 이름(안내 문구용) */
  function iqDoneChatTarget(pickedStaff) {
    if (pickedStaff) {
      const own = iqValidChatUrl(pickedStaff.open_chat_url);
      if (own) {
        const who = iqStaffLabel(pickedStaff);
        return { url: own, label: `💬 ${who} 오픈채팅으로 바로 문의하기`, who };
      }
    }
    const branch = iqBranchOpenChatUrl();
    if (!branch) return null;
    return {
      url: branch,
      label: pickedStaff ? '💬 지점 오픈채팅으로 바로 문의하기' : '💬 오픈채팅으로 바로 문의하기',
      who: ''
    };
  }

  function iqSyncDoneChat(pickedStaff) {
    const a = $('#iqDoneChat');
    if (!a) return null;
    const target = iqDoneChatTarget(pickedStaff);
    if (target) {
      a.href = target.url;
      a.textContent = target.label;
      a.hidden = false;
    } else {
      a.href = '#';
      a.hidden = true;
    }
    return target;
  }

  function iqContactOf(i) {
    if (i.contact_type === 'kakao' || i.contact_type === 'email') {
      if (!i.contact_value) return null;
      return { type: i.contact_type, label: IQ_TOPIC_LABEL[i.contact_type], value: i.contact_value };
    }
    return null;
  }

  /* ---------------- 🔒 최근 상담 문의 내역 (공개 비밀글 게시판) ---------------- */
  function iqExRow(ex) {
    const open = state.iqExOpen === ex.key;
    return `<div class="iq-pub-item ex${open ? ' open' : ''}" data-iq-ex-item="${esc(ex.key)}">
      <button type="button" class="iq-pub-row" data-iq-ex="${esc(ex.key)}" aria-expanded="${open ? 'true' : 'false'}">
        <span class="iq-pub-ex-badge">[안내 예시]</span>
        <span class="iq-pub-lock" aria-hidden="true">🔒</span>
        <span class="iq-pub-topic">[${esc(ex.topic)}]</span>
        <span class="iq-pub-nick">${esc(ex.title)}</span>
        <span class="iq-pub-arrow">${open ? '닫기 ▴' : '보기 ▾'}</span>
      </button>
      ${open ? `<div class="iq-pub-panel">
        <div class="iq-ex-guide">
          <b>이런 식으로 문의하시면 답변을 받으실 수 있어요</b>
          <span>[안내 예시] 실제 고객이 남긴 문의나 후기가 아닙니다. 질문과 답변의 형식을 보여 드리기 위한 예시이며, 실제 답변은 가입한 계약과 약관에 따라 달라집니다.</span>
        </div>
        <div class="iq-pub-detail">
          <div class="iq-pub-q"><span class="iq-pub-badge">질문 예시</span><p>${esc(ex.q)}</p></div>
          <div class="iq-pub-a"><span class="iq-pub-badge ans">답변 예시</span><p>${esc(ex.a)}</p></div>
        </div>
      </div>` : ''}
    </div>`;
  }

  function iqPubPanelInner(it) {
    if (state.iqPubOpenId === it.id && state.iqPubDetail) {
      const d = state.iqPubDetail;
      const reply = String(d.staff_reply || '').trim();
      const parsed = iqParseContent(d.content || '');
      return `<div class="iq-pub-detail">
          <div class="iq-pub-q">
            <div class="iq-pub-qhead">
              <span class="iq-pub-badge">문의 내용</span>
              ${parsed.staff ? `<span class="iq-pub-assign">💬 담당 지정: ${esc(parsed.staff)}</span>` : ''}
            </div>
            <p>${esc(parsed.body)}</p>
          </div>
          ${reply
            ? `<div class="iq-pub-a">
                 <span class="iq-pub-badge ans">설계사 답변</span>
                 <p>${esc(reply)}</p>
                 ${d.replied_at ? `<span class="iq-pub-at">답변 ${esc(fmtDateTime(d.replied_at))}</span>` : ''}
               </div>`
            : `<p class="iq-pub-wait">아직 답변 전입니다. 접수하신 카톡 ID·이메일로 답변드립니다.</p>`}
          <p class="iq-pub-locknote">🔒 연락처는 공개 화면에 표시하지 않습니다.</p>
        </div>`;
    }
    return `<form class="iq-unlock" data-iq-pub-form="${esc(it.id)}" novalidate>
        <label for="iqPubPin">🔒 비밀번호</label>
        <input class="inp iq-pin-inp" id="iqPubPin" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" placeholder="숫자 4자리" aria-label="조회 비밀번호 4자리">
        <button class="iq-unlock-btn" type="submit">열기</button>
        <p class="iq-unlock-hint">접수할 때 정한 숫자 4자리 비밀번호를 입력해 주세요. 다섯 번 틀리면 10분 동안 잠깁니다.</p>
        <p class="iq-pub-err" role="alert"${state.iqPubPinErr ? '' : ' hidden'}>${esc(state.iqPubPinErr || '')}</p>
      </form>`;
  }

  function iqPublicRow(it) {
    const isDone = it.status === '답변완료';
    const expanded = state.iqPubOpenId === it.id || state.iqPubPinFor === it.id;
    return `<div class="iq-pub-item${expanded ? ' open' : ''}" data-iq-pub-id="${esc(it.id)}">
      <button type="button" class="iq-pub-row" data-iq-pub-open="${esc(it.id)}" aria-expanded="${expanded ? 'true' : 'false'}" aria-controls="iqPubPanel-${esc(it.id)}">
        <span class="iq-pub-lock" aria-hidden="true">🔒</span>
        <span class="iq-pub-topic">[${esc(it.topic)}]</span>
        <span class="iq-pub-nick">${esc(it.masked_nickname || '익명')}</span>
        <span class="iq-pub-dot">·</span>
        <span class="iq-pub-date">${esc(fmtDate(it.created_at))}</span>
        <span class="iq-pub-dot">·</span>
        <span class="iq-pub-status${isDone ? ' done' : ''}">${isDone ? '답변완료' : '접수 대기'}</span>
        <span class="iq-pub-arrow">${expanded ? '닫기 ▴' : '열기 ▾'}</span>
      </button>
      ${expanded ? `<div class="iq-pub-panel" id="iqPubPanel-${esc(it.id)}">${iqPubPanelInner(it)}</div>` : ''}
    </div>`;
  }

  function renderPublicBoard() {
    const box = $('#iqPublicList');
    if (!box) return;
    const rows = state.iqPublic || [];
    const examples = IQ_EXAMPLES.map(iqExRow).join('');
    const real = rows.map(iqPublicRow).join('');
    const emptyNote = state.iqPublicError
      ? `<div class="iq-pub-empty"><b>최근 문의 내역을 불러오지 못했습니다</b>잠시 후 다시 확인해 주세요. 아래 [안내 예시]로 문의 작성 방법은 먼저 보실 수 있습니다.</div>`
      : `<div class="iq-pub-empty"><b>아직 공개된 문의가 없습니다</b>첫 문의를 남기면 이곳에 마스킹된 목록이 표시됩니다. 아래 [안내 예시]를 눌러 작성 방법을 먼저 확인해 보세요.</div>`;
    const realBlock = real
      ? `<div class="iq-pub-group-note" style="margin-top:4px">최근 접수된 문의 <b>${rows.length}건</b> · 최신순</div>${real}`
      : emptyNote;
    box.innerHTML = `
      <div class="iq-pub-group-note">※ <b>[안내 예시]</b>는 실제 고객 문의·후기가 아닌 작성 예시입니다. 실제 문의는 아래에 최신순으로 표시됩니다.</div>
      ${examples}
      ${realBlock}`;
  }

  async function refreshPublicInquiries() {
    try {
      state.iqPublic = await DB.getPublicInquiries(20);
      state.iqPublicError = '';
    } catch (e) {
      console.warn('[inquiries] 공개 목록 조회 실패', e);
      state.iqPublicError = (e && e.message) || '조회 실패';
      state.iqPublic = [];
    }
    state.iqPubPinFor = null;
    state.iqPubPinErr = '';
    state.iqPubOpenId = null;
    state.iqPubDetail = null;
    state.iqPublicFetchedAt = Date.now();
    renderPublicBoard();
    renderHomeInquiries();
  }

  /* ---------------- 홈(메인) 전용 — 🔒 최근 접수된 상담 문의 요약 카드 ---------------- */
  const HOME_IQ_MAX = 5;       // 홈에 표시할 실제 문의 최대 건수
  const HOME_IQ_EX_MIN = 3;    // 실제 문의가 이보다 적으면(0~2건) [안내 예시] 2건을 함께 표시

  function homeIqRow(it) {
    const isDone = it.status === '답변완료';
    return `<button type="button" class="hq-row" data-hq-pub="${esc(it.id)}" aria-label="[${esc(it.topic)}] ${esc(it.masked_nickname || '익명')} 문의 — 1분 간편 문의에서 비밀번호로 열기">
        <span class="hq-lock" aria-hidden="true">🔒</span>
        <span class="hq-topic">[${esc(it.topic)}]</span>
        <span class="hq-nick">${esc(it.masked_nickname || '익명')}</span>
        <span class="hq-dot">·</span>
        <span class="hq-date">${esc(fmtDate(it.created_at))}</span>
        <span class="hq-dot">·</span>
        <span class="hq-status${isDone ? ' done' : ''}">${isDone ? '답변완료' : '접수 대기'}</span>
        <span class="hq-arrow">열기 ${I.arrow}</span>
      </button>`;
  }

  function homeIqExRow(ex) {
    return `<button type="button" class="hq-row ex" data-hq-ex="${esc(ex.key)}" aria-label="[안내 예시] ${esc(ex.topic)} — 1분 간편 문의에서 예시 보기">
        <span class="hq-ex-badge">[안내 예시]</span>
        <span class="hq-lock" aria-hidden="true">🔒</span>
        <span class="hq-topic">[${esc(ex.topic)}]</span>
        <span class="hq-nick">${esc(ex.title)}</span>
        <span class="hq-arrow">보기 ${I.arrow}</span>
      </button>`;
  }

  function renderHomeInquiries() {
    const box = $('#homeInqList');
    if (!box) return;
    const rows = (state.iqPublic || [])
      .slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .slice(0, HOME_IQ_MAX);
    const cnt = $('#homeInqCount');
    if (cnt) cnt.textContent = rows.length ? `최근 ${rows.length}건` : '접수 0건';
    const showEx = rows.length < HOME_IQ_EX_MIN;
    let html = '';
    if (state.iqPublicError && !rows.length) {
      html += `<div class="hq-note err"><b>최근 문의를 불러오지 못했습니다.</b> 잠시 후 다시 확인해 주세요. 아래 [안내 예시]로 작성 방법은 먼저 보실 수 있습니다.</div>`;
    } else if (!rows.length) {
      html += `<div class="hq-note"><b>아직 접수된 문의가 없습니다.</b> 첫 문의를 남기면 이곳에 마스킹된 목록이 바로 표시됩니다.</div>`;
    }
    html += rows.map(homeIqRow).join('');
    if (showEx) {
      html += `<div class="hq-note ex"><b>[안내 예시]</b>는 실제 고객 문의·후기가 아닌 작성 예시입니다. 누르면 문의·답변 형식을 볼 수 있습니다.</div>`;
      html += IQ_EXAMPLES.map(homeIqExRow).join('');
    }
    box.innerHTML = html;
  }

  /* 홈 카드에서 문의 행·예시·문의 남기기를 누르면 1분 간편 문의 화면의 해당 위치로 이동 */
  function homeInquiryGo(kind, key) {
    if (kind === 'form') {
      showView('inquiry');
      renderInquiry();
      return;
    }
    const safe = String(key || '').replace(/["\\]/g, '\\$&');
    showView('inquiry', { scroll: false });
    state.iqExOpen = null;
    state.iqPubPinFor = null; state.iqPubPinErr = '';
    state.iqPubOpenId = null; state.iqPubDetail = null;
    if (kind === 'ex') state.iqExOpen = key;
    else state.iqPubPinFor = key;
    renderInquiry();
    const sel = kind === 'ex'
      ? `#iqPublicBoard [data-iq-ex-item="${safe}"]`
      : `#iqPublicBoard [data-iq-pub-id="${safe}"]`;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    requestAnimationFrame(() => {
      const target = document.querySelector(sel);
      if (target) target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
      if (kind === 'pub') {
        setTimeout(() => {
          const inp = $('#iqPublicBoard .iq-pin-inp');
          if (inp) inp.focus({ preventScroll: true });
        }, reduce ? 60 : 380);
      }
    });
  }

  function bindHomeInquiries() {
    const box = $('#homeInqList');
    if (box) box.addEventListener('click', (e) => {
      const ex = e.target.closest('[data-hq-ex]');
      if (ex) { homeInquiryGo('ex', ex.dataset.hqEx); return; }
      const pub = e.target.closest('[data-hq-pub]');
      if (pub) homeInquiryGo('pub', pub.dataset.hqPub);
    });
    const cta = $('#homeInqCta');
    if (cta) cta.addEventListener('click', () => homeInquiryGo('form'));
  }

  /* 홈에 머무는 동안 새 문의·답변 상태를 주기적으로 반영 (30초) */
  let homePoll = null;
  async function pullHomeInquiries() {
    if (!state.booted || document.hidden) return;
    if (state.view !== 'home' && state.view !== 'inquiry') return;
    try {
      const rows = await DB.getPublicInquiries(20);
      state.iqPublicFetchedAt = Date.now();
      if (JSON.stringify(rows) === JSON.stringify(state.iqPublic)) return;
      state.iqPublic = rows;
      state.iqPublicError = '';
      if (state.view === 'home') renderHomeInquiries();
      else { renderPublicBoard(); renderHomeInquiries(); }
    } catch (e) { /* 조용히 넘어가고 다음 주기에 다시 시도 */ }
  }
  function refreshHomeInquiriesQuiet() {
    if (!state.booted) return;
    if (Date.now() - (state.iqPublicFetchedAt || 0) < 20000) return;
    pullHomeInquiries();
  }
  function startHomePoll() {
    if (homePoll) return;
    homePoll = setInterval(() => { pullHomeInquiries(); }, 30000);
  }

  function renderInbox() {
    const box = $('#iqInbox');
    if (!box) return;
    const all = state.inquiries || [];
    const pending = all.filter((x) => x.status === '접수').length;
    const done = all.filter((x) => x.status === '답변완료').length;
    const filter = state.iqFilter || 'all';
    const list = filter === 'all' ? all : all.filter((x) => x.status === filter);
    const fbtn = (k, label, n) => `<button type="button" class="iq-fbtn${filter === k ? ' on' : ''}" data-iq-filter="${k}">${label} ${n}</button>`;
    const cards = list.map((i) => {
      const c = iqContactOf(i);
      const isDone = i.status === '답변완료';
      const parsed = iqParseContent(i.content || '');
      return `<article class="iq-card${isDone ? ' done' : ''}${parsed.staff ? ' assigned' : ''}" data-iq-id="${esc(i.id)}">
        ${parsed.staff ? `<div class="iq-assign-row"><span class="iq-assign-badge">💬 담당 지정: ${esc(parsed.staff)}</span></div>` : ''}
        <div class="iq-card-top">
          <span class="iq-status${isDone ? ' done' : ''}">${esc(i.status)}</span>
          <span class="iq-topic-chip">${esc(i.topic)}</span>
          <span class="iq-who">${esc(i.nickname || '닉네임 없음')}</span>
          <span class="iq-time">문의 ${esc(fmtDateTime(i.created_at))}${isDone && i.handled_at ? ` · 처리 ${esc(fmtDateTime(i.handled_at))}` : ''}</span>
        </div>
        <p class="iq-body">${esc(parsed.body)}</p>
        <div class="iq-meta">
          ${c
            ? `<span><b>${esc(c.label)}</b> <span class="iq-contact-val">${esc(c.value)}</span></span>
               <button type="button" class="iq-copy" data-iq-copy="${esc(c.value)}">복사</button>`
            : `<span class="none"><b>연락처</b> 남기지 않음 · 고객이 남긴 연락처가 없습니다</span>`}
        </div>
        <div class="iq-reply-box">
          <label class="iq-reply-label" for="iqReply-${esc(i.id)}">답변 내용 <span>고객이 비밀번호로 열면 바로 보입니다</span></label>
          <textarea class="ta" id="iqReply-${esc(i.id)}" data-iq-reply-input="${esc(i.id)}" rows="3" maxlength="1000" placeholder="예) 진단서·진료비 세부내역서·영수증 순서로 챙기시면 됩니다. …">${esc(i.staff_reply || '')}</textarea>
          <div class="iq-reply-acts">
            ${isDone && i.staff_reply
              ? `<span class="iq-reply-saved">✓ 답변 저장됨${i.replied_at ? ' · ' + esc(fmtDateTime(i.replied_at)) : ''}</span>`
              : `<span class="iq-reply-hint">저장하면 고객이 비밀번호로 열었을 때 바로 보입니다.</span>`}
            <button type="button" class="iq-act primary" data-iq-reply-save="${esc(i.id)}">답변 저장 · 완료</button>
          </div>
        </div>
        <div class="iq-card-foot">
          ${c && c.type === 'email' ? `<a class="iq-copy" href="mailto:${esc(c.value)}">메일 답장 쓰기</a>` : ''}
          ${c && c.type === 'kakao' ? `<span class="iq-note" style="margin:0;flex:1">오픈채팅에서 카톡 ID로 찾아 답변해 주세요.</span>` : ''}
          ${isDone
            ? `<button type="button" class="iq-act line" data-iq-status="접수">접수로 되돌리기</button>`
            : `<button type="button" class="iq-act primary" data-iq-status="답변완료">답변완료로 바꾸기</button>`}
        </div>
      </article>`;
    }).join('');

    box.innerHTML = `
      <div class="iq-inbox-head">
        <div>
          <span class="qc-no">STAFF · 문의함</span>
          <h3>들어온 간편 문의 <span class="cnt2">접수 대기 ${pending} · 답변완료 ${done}</span></h3>
          <p class="iq-inbox-sub">카톡 ID·이메일로도 답변하고, <b>답변 내용</b>을 적어 <b>답변 저장 · 완료</b>를 누르면 고객이 비밀번호로 열었을 때 바로 보입니다. 고객 화면의 입력 폼은 로그아웃하면 보입니다.</p>
        </div>
        <div class="iq-inbox-tools">
          ${fbtn('all', '전체', all.length)}
          ${fbtn('접수', '접수', pending)}
          ${fbtn('답변완료', '답변완료', done)}
          <button type="button" class="iq-refresh" id="iqRefresh">새로고침</button>
        </div>
      </div>
      ${state.iqLoadError && !all.length
        ? `<div class="iq-empty"><b>문의함을 불러오지 못했습니다</b>${esc(state.iqLoadError)}</div>`
        : list.length
          ? `<div class="iq-list">${cards}</div>`
          : `<div class="iq-empty"><b>${filter === 'all' ? '아직 들어온 간편 문의가 없습니다' : '‘' + esc(filter) + '’ 상태의 문의가 없습니다'}</b>고객이 1분 간편 문의함으로 남긴 문의가 이곳에 표시됩니다.</div>`}
      <p class="iq-note">※ 답변은 고객이 남긴 카톡 ID 또는 이메일로도 보내고, 답변 내용을 저장하면 공개 비밀글에서도 확인됩니다. 전화번호는 수집하지 않습니다.</p>`;
  }

  function renderInquiry() {
    const formBox = $('#iqFormBox');
    const inbox = $('#iqInbox');
    if (!formBox || !inbox) return;
    const staff = DB.isStaff();
    formBox.hidden = staff;
    inbox.hidden = !staff;
    renderIqStaffOptions();
    if (staff) renderInbox();
    renderPublicBoard();
    renderHomeInquiries();
  }

  function bindInquiry() {
    const form = $('#iqForm');
    if (!form) return;
    const content = $('#iqContent');
    const count = $('#iqCount');
    const submitBtn = $('#iqSubmit');
    const submitHtml = submitBtn ? submitBtn.innerHTML : '문의 접수하기';
    const pinInput = $('#iqPin');

    content.addEventListener('input', () => { count.textContent = `${content.value.length} / 300`; });
    if (pinInput) pinInput.addEventListener('input', () => {
      const digits = pinInput.value.replace(/[^0-9]/g, '').slice(0, 4);
      if (pinInput.value !== digits) pinInput.value = digits;
    });
    form.addEventListener('change', (e) => {
      if (e.target && e.target.name === 'iqTopic') {
        $$('#iqTopics .iq-topic').forEach((l) => l.classList.toggle('on', l.contains(e.target) && e.target.checked));
      }
      if (e.target && e.target.id === 'iqStaff') iqSyncStaffPick();
    });
    $('#iqContactType').addEventListener('change', iqSyncContact);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = $('#iqErr');
      err.classList.remove('on'); err.textContent = '';
      const fail = (msg) => { err.textContent = msg; err.classList.add('on'); };
      const topicEl = form.querySelector('input[name="iqTopic"]:checked');
      const topic = topicEl ? topicEl.value : '';
      const contentVal = content.value.trim();
      const nickname = $('#iqNickname').value.trim();
      const ctype = $('#iqContactType').value === 'email' ? 'email' : 'kakao';
      const cval = $('#iqContactValue').value.trim();
      const pin = pinInput ? pinInput.value.replace(/[^0-9]/g, '') : '';
      const agree = $('#iqAgree');
      const staffSel = $('#iqStaff');
      const pickedStaff = staffSel ? iqStaffList().find((x) => x.id === staffSel.value) : null;

      if (!topic) { fail('관심 분야를 하나 골라 주세요.'); $('#iqTopics').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      if (contentVal.length < 2) { fail('궁금한 내용을 2자 이상 적어 주세요.'); content.focus(); return; }
      if (ctype === 'kakao' && (cval.length < 2 || /\s/.test(cval))) { fail('답변 받을 카톡 ID를 입력해 주세요. (공백 없이 2자 이상)'); $('#iqContactValue').focus(); return; }
      if (ctype === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cval)) { fail('답변 받을 이메일 주소 형식을 확인해 주세요. (예: name@example.com)'); $('#iqContactValue').focus(); return; }
      if (!/^[0-9]{4}$/.test(pin)) { fail('조회 비밀번호를 숫자 4자리로 입력해 주세요. (예: 1234)'); if (pinInput) pinInput.focus(); return; }
      if (!agree || !agree.checked) { fail('개인정보 수집·이용에 동의해 주셔야 문의를 접수할 수 있습니다.'); if (agree) agree.focus(); return; }

      /* 담당 설계사를 골랐으면 본문 맨 앞에 `[지정: 이름 직책]` 태그를 붙여 저장합니다.
         추가 컬럼 없이 기존 create_public_inquiry(p_content 500자 제한) 그대로 씁니다. */
      const staffLabel = pickedStaff ? iqStaffLabel(pickedStaff) : '';
      const prefix = staffLabel ? `[지정: ${staffLabel}]\n` : '';
      const storedContent = (prefix + contentVal).slice(0, IQ_CONTENT_MAX);

      submitBtn.disabled = true; submitBtn.textContent = '접수 중…';
      try {
        await DB.createInquiry({
          topic, nickname, content: storedContent,
          contact_type: ctype,
          contact_value: cval,
          pin
        });
        form.reset();
        $$('#iqTopics .iq-topic').forEach((l) => l.classList.remove('on'));
        count.textContent = '0 / 300';
        iqSyncContact();
        iqSyncStaffPick();
        const chatTarget = iqSyncDoneChat(pickedStaff);
        const chatGuide = chatTarget
          ? (chatTarget.who
              ? `<br>기다리지 않고 바로 궁금한 점을 더 물어보시려면 아래 <b>${esc(chatTarget.who)} 오픈채팅</b>을 눌러 주세요.`
              : '<br>기다리지 않고 바로 궁금한 점을 더 물어보시려면 아래 오픈채팅을 눌러 주세요.')
          : '';
        const doneMsg = `답변은 남겨 주신 <b>${IQ_TOPIC_LABEL[ctype]}</b> <b>${esc(cval)}</b>로 드립니다.` + chatGuide;
        const whoTxt = staffLabel
          ? `‘${esc(topic)}’ 문의를 <b>${esc(staffLabel)}</b>에게 남겨 주셨습니다.`
          : `‘${esc(topic)}’ 문의를 남겨 주셨습니다.`;
        $('#iqDoneMsg').innerHTML = whoTxt + `<br>${doneMsg}`
          + '<br>접수할 때 정한 <b>숫자 4자리 비밀번호</b>로 아래 <b>「🔒 최근 상담 문의 내역」</b>에서 내 문의와 답변을 다시 확인할 수 있습니다.';
        form.hidden = true;
        $('#iqDone').hidden = false;
        toast('문의가 접수되었습니다.', 'ok');
        if (DB.isStaff()) await reloadData(); else await refreshPublicInquiries();
      } catch (ex2) {
        console.error('[inquiry] 접수 실패', ex2);
        const code = ex2 && ex2.code;
        const msg = (code === 'PGRST205' || code === 'PGRST202' || code === '42883')
          ? '문의 접수 저장소가 아직 준비되지 않았습니다. 잠시 후 다시 시도해 주세요.'
          : '문의를 접수하지 못했습니다. 잠시 후 다시 시도해 주세요.';
        fail(msg);
      } finally {
        submitBtn.disabled = false; submitBtn.innerHTML = submitHtml;
      }
    });

    $('#iqAgain').addEventListener('click', () => {
      $('#iqDone').hidden = true;
      form.hidden = false;
      if (DB.isStaff()) { renderInquiry(); return; }
      iqSyncStaffPick();
      content.focus();
    });

    /* ---------------- 직원 문의함 ---------------- */
    const inbox = $('#iqInbox');
    inbox.addEventListener('click', async (e) => {
      const f = e.target.closest('[data-iq-filter]');
      if (f) { state.iqFilter = f.dataset.iqFilter; renderInbox(); return; }
      if (e.target.closest('#iqRefresh')) {
        if (!DB.isStaff()) return;
        await reloadData();
        toast('문의함을 새로고침했습니다.', 'ok');
        return;
      }
      const cp = e.target.closest('[data-iq-copy]');
      if (cp) {
        const ok = await copyText(cp.dataset.iqCopy);
        toast(ok ? '연락처를 복사했습니다.' : '복사하지 못했습니다. 길게 눌러 복사해 주세요.', ok ? 'ok' : 'err');
        return;
      }
      const sv = e.target.closest('[data-iq-reply-save]');
      if (sv) {
        const card = sv.closest('[data-iq-id]');
        if (!card) return;
        const id = card.dataset.iqId;
        const ta = card.querySelector('[data-iq-reply-input]');
        const text = ta ? ta.value.trim() : '';
        if (text.length < 2) {
          toast('답변 내용을 2자 이상 적어 주세요.', 'err');
          if (ta) ta.focus();
          return;
        }
        sv.disabled = true; sv.textContent = '저장 중…';
        try {
          const saved = await DB.replyInquiry(id, text);
          const nowIso = new Date().toISOString();
          const item = state.inquiries.find((x) => x.id === id);
          if (item) {
            item.staff_reply = text;
            item.status = '답변완료';
            item.replied_at = (saved && saved.replied_at) || nowIso;
            item.handled_at = (saved && saved.handled_at) || item.handled_at || item.replied_at;
            item.updated_at = (saved && saved.updated_at) || nowIso;
          }
          renderInquiry();
          renderAuth();
          await refreshPublicInquiries();
          toast('답변을 저장하고 답변완료로 바꿨습니다.', 'ok');
        } catch (ex4) {
          console.error('[inquiry] 답변 저장 실패', ex4);
          toast('답변을 저장하지 못했습니다. ' + ((ex4 && ex4.message) || ''), 'err');
          renderInbox();
        }
        return;
      }
      const st = e.target.closest('[data-iq-status]');
      if (st) {
        const card = st.closest('[data-iq-id]');
        if (!card) return;
        const id = card.dataset.iqId;
        const next = st.dataset.iqStatus;
        st.disabled = true;
        try {
          await DB.updateInquiryStatus(id, next);
          const item = state.inquiries.find((x) => x.id === id);
          if (item) {
            item.status = next;
            item.updated_at = new Date().toISOString();
            item.handled_at = next === '답변완료' ? item.updated_at : null;
          }
          renderInquiry();
          renderAuth();
          await refreshPublicInquiries();
          toast(next === '답변완료' ? '문의를 답변완료로 바꿨습니다.' : '문의를 접수 상태로 되돌렸습니다.', 'ok');
        } catch (ex3) {
          console.error('[inquiry] 상태 변경 실패', ex3);
          toast('상태를 바꾸지 못했습니다. ' + (ex3.message || ''), 'err');
          renderInbox();
        }
      }
    });

    /* ---------------- 🔒 최근 상담 문의 내역 (비밀글 게시판) ---------------- */
    const pubBoard = $('#iqPublicBoard');
    if (pubBoard) {
      const focusPin = () => {
        const inp = $('#iqPublicBoard .iq-pin-inp');
        if (inp) inp.focus();
      };
      pubBoard.addEventListener('click', (e) => {
        const ex = e.target.closest('[data-iq-ex]');
        if (ex) {
          const key = ex.dataset.iqEx;
          state.iqExOpen = state.iqExOpen === key ? null : key;
          renderPublicBoard();
          return;
        }
        const opener = e.target.closest('[data-iq-pub-open]');
        if (opener) {
          const id = opener.dataset.iqPubOpen;
          if (state.iqPubOpenId === id) {
            state.iqPubOpenId = null; state.iqPubDetail = null;
            state.iqPubPinFor = null; state.iqPubPinErr = '';
          } else if (state.iqPubPinFor === id) {
            state.iqPubPinFor = null; state.iqPubPinErr = '';
          } else {
            state.iqPubOpenId = null; state.iqPubDetail = null;
            state.iqPubPinFor = id; state.iqPubPinErr = '';
          }
          renderPublicBoard();
          focusPin();
        }
      });
      pubBoard.addEventListener('input', (e) => {
        const inp = e.target.closest('.iq-pin-inp');
        if (!inp) return;
        const digits = inp.value.replace(/[^0-9]/g, '').slice(0, 4);
        if (inp.value !== digits) inp.value = digits;
      });
      pubBoard.addEventListener('submit', async (e) => {
        const f = e.target.closest('[data-iq-pub-form]');
        if (!f) return;
        e.preventDefault();
        const id = f.dataset.iqPubForm;
        const inp = f.querySelector('.iq-pin-inp');
        const pin = (inp ? inp.value : '').replace(/[^0-9]/g, '');
        if (!/^[0-9]{4}$/.test(pin)) {
          state.iqPubPinFor = id;
          state.iqPubPinErr = '숫자 4자리 비밀번호를 입력해 주세요.';
          renderPublicBoard();
          focusPin();
          return;
        }
        const btn = f.querySelector('.iq-unlock-btn');
        if (btn) { btn.disabled = true; btn.textContent = '확인 중…'; }
        try {
          const detail = await DB.unlockInquiry(id, pin);
          state.iqPubPinFor = null;
          state.iqPubPinErr = '';
          state.iqPubOpenId = id;
          state.iqPubDetail = detail;
          renderPublicBoard();
          const panel = $('#iqPublicBoard .iq-pub-item.open .iq-pub-panel');
          if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        } catch (ex5) {
          const code = ex5 && ex5.code;
          const msgRaw = String((ex5 && ex5.message) || '');
          const missing = code === 'PGRST202' || code === 'PGRST205' || code === '42883'
            || /could not find the function|does not exist/i.test(msgRaw);
          state.iqPubPinFor = id;
          state.iqPubPinErr = missing
            ? '비밀번호 확인 기능이 아직 준비되지 않았습니다. 잠시 후 다시 시도해 주세요.'
            : (/비밀번호/.test(msgRaw) ? msgRaw : '비밀번호가 일치하지 않습니다. 다시 확인해 주세요.');
          renderPublicBoard();
          focusPin();
        }
      });
    }

    iqSyncContact();
    renderInquiry();
  }

  /* 헤더가 화면 상단에 붙어 있을 때(sticky)는 내부 점프 위치가 헤더에 가리지 않게 보정 */
  function syncScrollPad() {
    const hd = document.querySelector('.hd');
    if (!hd) return;
    const sticky = window.getComputedStyle(hd).position === 'sticky';
    document.documentElement.style.scrollPaddingTop = sticky ? (hd.offsetHeight + 10) + 'px' : '0px';
  }

  /* =================================================================
     상단 메뉴 · 셀프 점검 진입은 데이터 로드와 무관하게 바로 붙입니다.
     (Supabase 연결이 느린 환경에서도 메뉴가 죽어 있지 않도록)
     ================================================================= */
  function bindShell() {
    $$('.nav button[data-nav]').forEach((b) => {
      b.addEventListener('click', () => {
        const key = b.dataset.nav;
        if (key === 'home') { showView('home'); return; }
        if (key === 'about') { showView('about'); return; }
        if (TOOL_VIEWS.indexOf(key) >= 0) {
          showView(key);
          if (key === 'inquiry') renderInquiry();
          return;
        }
        state.category = key;
        showView('board');
        renderAll();
      });
    });
    /* `☰ 전체 메뉴` 토글 · 메뉴를 고르면 자동으로 접기 · 바깥 클릭/Esc로 닫기 */
    const navEl = document.querySelector('.nav');
    if (navEl) {
      navEl.addEventListener('click', (e) => {
        if (e.target.closest('#navMore')) { setNavMenu(!navEl.classList.contains('open')); return; }
        if (e.target.closest('button[data-nav]')) setNavMenu(false);
      });
    }
    document.addEventListener('click', (e) => {
      if (!navEl || !navEl.classList.contains('open')) return;
      if (!e.target.closest('.nav')) setNavMenu(false);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (!navEl || !navEl.classList.contains('open')) return;
      setNavMenu(false);
      const btn = $('#navMore');
      if (btn) btn.focus();
    });
    /* 로고를 누르면 메인(홈) 화면으로 */
    const brand = document.querySelector('.brand');
    if (brand) brand.addEventListener('click', (e) => {
      e.preventDefault();
      showView('home');
    });
    const heroInquiry = $('#heroInquiryBtn');
    if (heroInquiry) heroInquiry.addEventListener('click', () => {
      showView('inquiry');
      renderInquiry();
    });
    const claimEasy = $('#claimEasyBtn');
    if (claimEasy) claimEasy.addEventListener('click', () => showView('claim'));
    const claimCopy = $('#claimLinkCopy');
    if (claimCopy) claimCopy.addEventListener('click', copyClaimLink);
    const claimTeaser = $('#claimTeaserBtn');
    if (claimTeaser) claimTeaser.addEventListener('click', () => showView('claimdocs'));
    const nyTeaser = $('#newYearTeaserBtn');
    if (nyTeaser) nyTeaser.addEventListener('click', () => showView('newyear'));
    const fqTeaser = $('#faqTeaserBtn');
    if (fqTeaser) fqTeaser.addEventListener('click', () => showView('faq'));
    bindHomeInquiries();
    bindSelfCheck();
    bindSilson();
    bindDispute();
    renderDq();
    bindClaimDocs();
    bindNewYear();
    bindFaq();
    bindInquiry();
  }

  /* ================================================================= */
  document.addEventListener('DOMContentLoaded', () => {
    bindShell();
    syncScrollPad();
    window.addEventListener('resize', syncScrollPad);
    /* 공유 링크(#claimdocs · #newyear …)로 들어오면 그 화면을 바로 엽니다
       · #claim?agent=kim 같은 전용 링크는 담당 설계사를 고정해 열립니다 */
    const startRoute = parseHashRoute();
    const startView = startRoute.view;
    if (startView === 'claim') {
      state.claimAgentParam = startRoute.agent || '';
      applyClaimAgentFromHash(startRoute);
    }
    if (VIEWS[startView] && startView !== 'home') showView(startView, { hash: false, scroll: false });
    else showView('home', { hash: false, scroll: false });
    /* 주소의 해시(#claim · #claimdocs …)가 바뀌면 해당 화면으로 (뒤로가기·직접 링크 대응) */
    window.addEventListener('hashchange', () => {
      const h = parseHashRoute();
      const key = h.view;
      if (key === 'claim') {
        state.claimAgentParam = h.agent || '';
        applyClaimAgentFromHash(h);
      }
      if (key && VIEWS[key] && key !== 'home') { if (state.view !== key) showView(key, { hash: false, scroll: false }); }
      else if (!key && state.view !== 'home') showView('home', { hash: false, scroll: false });
    });
    boot().then(() => {
      document.documentElement.setAttribute('data-app-ready', '1');
    }).catch((e) => {
      console.error('[boot] 실패', e);
      toast('사이트를 불러오지 못했습니다. 새로고침해 주세요.', 'err');
    });
  });
})();
