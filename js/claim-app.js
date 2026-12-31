/* claim-app.js — 간편 보험금 청구 (work/claim-demo-repo/index.html 에서 자동 이식 · work/build-prime227-claim.py) */
(function(){
  'use strict';

  /* 이미 초기화됐으면 다시 실행하지 않습니다(스크립트 재로드·캐시 복구 상황 대비) */
  if (window.PRIME_CLAIM) return;

  /* ------------------------------------------------------------------ */
  /* 데이터                                                              */
  /* ------------------------------------------------------------------ */
  var CLAIM_TYPES = [
    { id:'disease',   label:'질병',     sub:'아파서 진료' },
    { id:'injury',    label:'상해',     sub:'다쳐서 진료' },
    { id:'auto',      label:'교통사고', sub:'운전자·교통 상해' },
    { id:'dental',    label:'치아',     sub:'치과 치료' },
    { id:'liability', label:'배상·재물', sub:'부딪힘·파손' },
    { id:'pet',       label:'펫',       sub:'반려동물 진료' }
  ];

  /* 청구 담보 7종 — 설계사데이(claim-forms-data.js condOK 의 cv 조건)와 같은 id.
     id 는 PDF 조건값('실손'·'입원'·'통원'·'진단'·'수술'·'사망'·'장해'), label 은 화면·요약용.
     기본 선택은 설계사데이 기본값(실손·입원·진단)과 같고, 모두 해제해도 다음 단계로 통과합니다. */
  var COVERAGES = [
    { id:'실손', label:'실손의료비' },
    { id:'입원', label:'입원일당' },
    { id:'통원', label:'통원' },
    { id:'진단', label:'진단비' },
    { id:'수술', label:'수술비' },
    { id:'사망', label:'사망' },
    { id:'장해', label:'후유장해' }
  ];
  var DEFAULT_COVERAGES = ['실손', '입원', '진단'];
  var ID_TYPES = ['', '주민등록증', '운전면허증'];
  var MEMO_LS_KEY = 'p227.claimMemos';

  /* 보험사 34곳 — 설계사데이 34개사(js/claim-forms-data.js)를 그대로 이식.
     group: 손해보험 13 · 생명보험 19 · 기타 2(카카오페이손해보험·우체국보험)
     variableFax: 콜센터에서 1회용(가상) 팩스번호를 발급받아 입력하는 곳 · noFax: 팩스 접수 없음 */
  var INSURERS = (window.CLAIM_FORMS_INFO || []).map(function(f){
    return { id:f.id, name:f.name, short:f.short || f.name, group:f.group || '손해보험',
             fax:f.fax || '', callCenter:f.callCenter || '', variableFax:!!f.variableFax, noFax:!!f.noFax,
             faxNote:f.faxNote || '', formPages:f.formPages || 1, form:f.form || '',
             idcard:!!f.idcard, idcardNote:f.idcardNote || '' };
  });
  var INS_GROUPS = ['손해보험', '생명보험', '기타'];
  function insById(id){ for(var i=0;i<INSURERS.length;i++){ if(INSURERS[i].id===id) return INSURERS[i]; } return null; }

  var COST_PER_PAGE = 50;

  /* 간편청구 담당 설계사 4인 (+ 지사 공통/지정 없음) — 박OO 팀장은 담당 목록·전용 링크에서 제외 */
  var AGENT_LIST = [
    { key:'lim',  name:'임현주', role:'지사장', label:'임현주 지사장', aliases:['임ㅇㅇ', '임현주'] },
    { key:'kim',  name:'김영래', role:'팀장',   label:'김영래 팀장',   aliases:['김ㅇㅇ', '김영래'] },
    { key:'yang', name:'양선호', role:'팀장',   label:'양선호 팀장',   aliases:['양ㅇㅇ', '양선호'] },
    { key:'hong', name:'홍이제', role:'팀장',   label:'홍이제 팀장',   aliases:['홍ㅇㅇ', '홍이제'] }
  ];
  var CLAIM_BASE_URL = 'https://plannerday.github.io/prime227/#claim';

  var state = {
    mode: '1',
    staff: false,
    session: null,
    agentKey: '',       // 고객이 고른(또는 전용 링크로 고정된) 담당 설계사 key
    agentLocked: '',    // #claim?agent=kim 으로 들어오면 고정
    myKey: '',          // 로그인한 직원 본인의 담당 설계사 key (관리자·박OO 계정은 '')
    isAdmin: false,
    linkPick: '',       // 관리자가 복사할 전용 링크 선택값
    submitConsent: false,
    submitting: false,
    submittedSig: '',
    submittedItem: null,
    ci: { items: [], loaded: false, loading: false, error: '', errorKind: '', status: 'all', confirmId: null, busyId: '',
          query: '', expandedId: null, memoSavingId: '',
          faxId: null, faxBusy: false, faxPages: {}, faxResult: {} },
    step: 1,
    claimTypes: ['disease'],   // 1단계 청구 유형 — 중복 선택 가능(최소 1개 유지, CLAIM_TYPES 순서)
    claimType: 'disease',      // 대표 유형(첫 번째 선택) — 기존 코드·호환용
    coverages: DEFAULT_COVERAGES.slice(),   // 1단계 청구 담보 7종 — 중복 선택(전부 해제 가능), 공식 PDF 담보 체크 연동
    additional: false,         // 2단계 접수 구분 — 최초 청구(false) / 동일사고 추가접수(true)
    med: false,                // 2단계 의료급여 수급권자
    otherIns: false,           // 2단계 추가 — 다른 보험사 같은 사고 계약
    signDate: '',              // 2단계 추가 — 작성일·동의일 (빈값이면 오늘)
    idType: '', idIssueDate: '', idLicenseNo: '', idLicenseSerial: '',   // 2단계 추가 — 신원확인증
    consentReq: true, consentOpt: true,   // 2단계 추가 — 공식 동의서 필수·선택 항목 체크
    insurers: new Set(),
    insCat: 'all',      // 1단계 보험사 분류 필터 (all / 손해보험 / 생명보험 / 기타)
    minor: false,
    partiesDifferent: false,
    fields: { name:'', birth:'', rrnBack:'', phone:'', bank:'', account:'', accidentDate:'', accidentPlace:'', accidentDesc:'', hospital:'', diagnosis:'',
              legalRepName:'', legalRelation:'부', contractorName:'', contractorBirth:'', contractorRrnBack:'', beneficiaryName:'', holderName:'',
              holderRrnFront:'', holderRrnBack:'' },
    varFax: {},
    signature: false,
    beneficiarySignature: false,
    files: [],
    consent: false,
    sending: false
  };
  var sendStatus = {};   // insurerId -> {status:'idle'|'sending'|'done', text:string}
  var sendGen = 0;
  var shareBusy = false;
  var fileSeq = 0;

  var ROOT = document.getElementById('claim');
  function $(id){ return document.getElementById(id); }
  function qsa(sel){ return ROOT ? Array.prototype.slice.call(ROOT.querySelectorAll(sel)) : []; }
  function qs(sel){ return ROOT ? ROOT.querySelector(sel) : null; }
  /* 요소가 없어도(예: 구 HTML 캐시와 새 스크립트가 섞여도) 스크립트 전체가 죽지 않게 바인딩을 건너뜁니다 */
  function on(id, ev, fn){ var el = $(id); if(el) el.addEventListener(ev, fn); return el; }
  function esc(s){
    return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
    });
  }
  function digits(s){ return String(s || '').replace(/\D/g, ''); }
  function wait(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }
  function agentByKey(k){ for(var i = 0; i < AGENT_LIST.length; i++){ if(AGENT_LIST[i].key === k) return AGENT_LIST[i]; } return null; }
  function agentLabel(k){ var a = agentByKey(k); return a ? a.label : '지정 없음 (지사 공통)'; }
  function agentLink(k){ return CLAIM_BASE_URL + '?agent=' + encodeURIComponent(k); }
  function fmtKst(iso){
    if(!iso) return '-';
    var d = new Date(iso);
    if(isNaN(d.getTime())) return String(iso);
    function p(n){ return n < 10 ? '0' + n : '' + n; }
    return d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '. ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function copyStr(text){
    return new Promise(function(resolve){
      (async function(){
        try {
          if(navigator.clipboard && window.isSecureContext){
            await navigator.clipboard.writeText(text);
            resolve(true);
            return;
          }
        } catch(e) {}
        try {
          var ta = document.createElement('textarea');
          ta.value = text;
          ta.setAttribute('readonly', '');
          ta.style.position = 'fixed'; ta.style.left = '-9999px'; ta.style.top = '0';
          document.body.appendChild(ta);
          ta.focus(); ta.select();
          var ok = document.execCommand('copy');
          ta.remove();
          resolve(!!ok);
        } catch(e2){ resolve(false); }
      })();
    });
  }

  var toastTimer = null;
  function toast(msg){
    var t = $('toast');
    if(!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function(){ t.classList.remove('show'); }, 3200);
  }

  function setMsg(id, text, kind){
    var el = $(id);
    if(!el) return;
    el.textContent = text;
    el.className = 'step-msg' + (kind === 'err' ? ' err' : kind === 'info' ? ' info' : '');
    el.hidden = false;
  }
  function clearMsg(id){ var el = $(id); if(el){ el.hidden = true; el.textContent = ''; } }

  /* 선택한 청구 유형 목록 — CLAIM_TYPES 순서대로, 항상 최소 1개 */
  function selectedClaimTypeList(){
    var list = CLAIM_TYPES.filter(function(t){ return state.claimTypes.indexOf(t.id) >= 0; });
    return list.length ? list : [CLAIM_TYPES[0]];
  }
  function getClaimType(){ return selectedClaimTypeList()[0]; }
  /* 화면 표시용 — 1개면 '질병 · 아파서 진료', 여러 개면 '질병 · 상해 · 교통사고' */
  function claimTypeText(){
    var list = selectedClaimTypeList();
    return list.length === 1 ? (list[0].label + ' · ' + list[0].sub) : list.map(function(t){ return t.label; }).join(' · ');
  }
  /* 청구함 저장용(claim_type text, 60자 제한) — 청구 유형 뒤에 설계사데이 접목 항목을 '/' 태그로 붙입니다.
     예) '질병 · 아파서 진료/사유:골절/담보:실손·입원·진단/추가접수/의료급여'
     · 기존 단일 문자열 레코드('질병 · 아파서 진료')와 100% 하위 호환(태그 없는 문자열 = 유형만 있음)
     · DB 스키마 변경 없이 claim_submissions.claim_type(60자) 안에만 저장합니다. */
  function claimReasonAuto(){
    var d = String(state.fields.diagnosis || '').replace(/\s+/g, ' ').trim();
    var a = String(state.fields.accidentDesc || '').replace(/\s+/g, ' ').trim();
    var t = d || a;
    return t ? t.slice(0, 20) : '';
  }
  function claimTagsAr(){
    var tags = [];
    var reason = claimReasonAuto();
    if(reason) tags.push('사유:' + reason);
    tags.push('담보:' + coverageStored());
    if(state.additional) tags.push('추가접수');
    if(state.med) tags.push('의료급여');
    if(state.otherIns) tags.push('다른보험사');
    if(state.idType) tags.push('신원확인:' + state.idType);
    return tags;
  }
  function claimTypeStored(){
    var out = claimTypeText();
    var tags = claimTagsAr();
    for(var i = 0; i < tags.length; i++){
      var add = '/' + tags[i];
      if(out.length + add.length <= 60) out += add;
    }
    return out.slice(0, 60);
  }
  /* 저장된 claim_type 문자열 → { base, reason, cov, additional, med, otherIns, idType, hasTag }
     · 새 레코드: '질병 · 아파서 진료/사유:골절/담보:실손·입원·진단/추가접수 …'
     · 기존 레코드: '/ ' 없는 문자열 → base 그대로, 태그 없음 */
  function claimTypeParts(raw){
    var str = String(raw == null ? '' : raw);
    var parts = str.split('/');
    var out = { base:(parts.shift() || '').trim(), reason:'', cov:'', additional:false, med:false, otherIns:false, idType:'', hasTag:false };
    parts.forEach(function(p){
      p = String(p || '').trim();
      if(!p) return;
      out.hasTag = true;
      if(p.indexOf('사유:') === 0) out.reason = p.slice(3).trim();
      else if(p.indexOf('담보:') === 0) out.cov = p.slice(3).trim();
      else if(p === '추가접수') out.additional = true;
      else if(p === '의료급여') out.med = true;
      else if(p === '다른보험사') out.otherIns = true;
      else if(p.indexOf('신원확인:') === 0) out.idType = p.slice(5).trim();
    });
    return out;
  }
  /* 요약 이미지용 — 1개면 '질병 (아파서 진료)', 여러 개면 라벨 연결 */
  function claimTypeSummary(){
    var list = selectedClaimTypeList();
    return list.length === 1 ? (list[0].label + ' (' + list[0].sub + ')') : list.map(function(t){ return t.label; }).join(' · ');
  }
  /* 선택 상태를 버튼(aria-pressed)·안내 문구에 반영 */
  function syncTypeUi(){
    var on = state.claimTypes;
    qsa('.type-btn').forEach(function(x){
      x.setAttribute('aria-pressed', on.indexOf(x.dataset.type) >= 0 ? 'true' : 'false');
    });
    state.claimType = getClaimType().id;
    var hint = $('typeHint');
    if(hint) hint.textContent = '여러 개 선택할 수 있어요 · 지금 선택: ' + selectedClaimTypeList().map(function(t){ return t.label; }).join(' · ');
  }

  /* ------------------------------------------------------------------ */
  /* 1단계 청구 담보 7종 · 2단계 접수 구분·의료급여·추가 선택              */
  /* ------------------------------------------------------------------ */
  function selectedCoverageList(){
    return COVERAGES.filter(function(c){ return state.coverages.indexOf(c.id) >= 0; });
  }
  /* 화면·요약 표시용 — '실손의료비 · 입원일당 · 진단비' (없으면 '선택 없음') */
  function coverageText(){
    var l = selectedCoverageList();
    return l.length ? l.map(function(c){ return c.label; }).join(' · ') : '선택 없음';
  }
  /* 저장·PDF 전달용 — '실손·입원·진단' (없으면 '선택없음') */
  function coverageStored(){
    var l = selectedCoverageList();
    return l.length ? l.map(function(c){ return c.id; }).join('·') : '선택없음';
  }
  function coverageShortText(){
    var l = selectedCoverageList();
    return l.length ? l.map(function(c){ return c.id; }).join('·') : '없음';
  }
  function syncCoverageUi(){
    qsa('.cov-btn').forEach(function(b){
      b.setAttribute('aria-pressed', state.coverages.indexOf(b.dataset.cov) >= 0 ? 'true' : 'false');
    });
    var h = $('covHint');
    if(h){
      var l = selectedCoverageList();
      h.textContent = l.length
        ? '선택한 담보가 공식 청구서 담보 체크 항목에 찍혀요 · 지금 선택: ' + l.map(function(c){ return c.label; }).join(' · ')
        : '선택한 담보가 없어요 — 공식 청구서의 담보 체크 항목은 빈칸으로 남습니다(출력 후 직접 체크).';
    }
  }
  function claimKindText(){ return state.additional ? '동일사고 추가접수' : '최초 청구'; }
  function claimFlagsText(){
    var arr = [claimKindText()];
    if(state.med) arr.push('의료급여 수급권자 예');
    if(state.otherIns) arr.push('다른 보험사 계약 있음');
    return arr.join(' · ');
  }
  function signDateVal(){ return /^\d{4}-\d{2}-\d{2}$/.test(state.signDate || '') ? state.signDate : isoToday(); }
  function signDateText(){ var d = fmtDateDot(signDateVal()); return d || formatDateKR(); }
  function idTypeSummary(){
    if(!state.idType) return '';
    if(state.idType === '주민등록증') return '주민등록증' + (state.idIssueDate ? ' (발급일 ' + fmtDateDot(state.idIssueDate) + ')' : '');
    return '운전면허증';
  }
  function syncPickUi(){
    qsa('#additionalChips .pick-chip').forEach(function(b){
      b.setAttribute('aria-pressed', (b.dataset.additional === 'true') === !!state.additional ? 'true' : 'false');
    });
    qsa('#medChips .pick-chip').forEach(function(b){
      b.setAttribute('aria-pressed', (b.dataset.med === 'true') === !!state.med ? 'true' : 'false');
    });
    qsa('#idTypeChips .pick-chip').forEach(function(b){
      b.setAttribute('aria-pressed', (b.dataset.idtype || '') === state.idType ? 'true' : 'false');
    });
    if($('idRegBox')) $('idRegBox').hidden = state.idType !== '주민등록증';
    if($('idLicBox')) $('idLicBox').hidden = state.idType !== '운전면허증';
  }
  /* 신원확인증 칸을 쓰는 보험사(13곳)를 선택했을 때만 안내를 바꿔 보여 줍니다 */
  function syncIdNote(){
    var el = $('idNote');
    if(!el) return;
    var has = selectedInsurers().filter(function(i){ return i.idcard; });
    if(has.length){
      el.textContent = has.map(function(i){ return i.name; }).join(', ') + ' 서식의 신원확인증 칸에 찍힙니다. ' +
        (has[0].idcardNote || '주민등록증은 발급일자, 운전면허증은 면허번호를 적습니다') + '.';
    } else if(state.insurers.size){
      el.textContent = '지금 선택한 보험사 서식에는 신원확인증 칸이 없습니다. (삼성생명·농협생명 등 13곳 서식에만 있음)';
    } else {
      el.textContent = '신원확인증 칸이 있는 보험사(삼성생명·농협생명 등 13곳) 서식에만 찍힙니다.';
    }
  }
  /* 운전면허번호·일련번호 12자리 → 11-22-333333-44 형식 */
  function fmtLicense(v){
    var dl = digits(v).slice(0, 12);
    var lim = [2, 4, 10, 12], out = [], prev = 0;
    for(var i = 0; i < lim.length; i++){
      if(dl.length <= prev) break;
      out.push(dl.slice(prev, lim[i]));
      prev = lim[i];
    }
    return out.join('-');
  }
  function selectedInsurers(){ return INSURERS.filter(function(i){ return state.insurers.has(i.id); }); }
  function variableFaxInsurers(){ return selectedInsurers().filter(function(i){ return i.variableFax && !i.noFax; }); }
  function faxOf(ins){ if(ins.noFax) return ''; return ins.variableFax ? String(state.varFax[ins.id] || '').trim() : ins.fax; }
  function faxLabel(ins){
    if(ins.noFax) return '팩스 없음 · 콜센터 ' + ins.callCenter;
    return faxOf(ins) || ('콜센터 ' + ins.callCenter + ' 발급');
  }
  /* 보험사 1곳당 장수 = 그 보험사 공식 청구서·동의서 쪽수 + 첨부 서류 장수 */
  function pagesPerInsurer(ins){ return ((ins && ins.formPages) || 1) + state.files.length; }
  function totalPages(){ return selectedInsurers().reduce(function(n, ins){ return n + pagesPerInsurer(ins); }, 0); }
  function estimatedCost(){ return totalPages() * COST_PER_PAGE; }
  function formatDateKR(){
    var d = new Date();
    return d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '.';
  }
  function dateStamp(){
    var d = new Date();
    function p(n){ return n < 10 ? '0' + n : '' + n; }
    return '' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate());
  }
  function fmtDateDot(iso){
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if(!m) return '';
    return m[1] + '. ' + Number(m[2]) + '. ' + Number(m[3]) + '.';
  }
  function orDash(v){ v = String(v == null ? '' : v).trim(); return v || '-'; }
  function bankAccountLine(){
    return [state.fields.bank, state.fields.account].filter(function(v){ return v && String(v).trim(); }).join(' ') || '-';
  }
  function holderDisplayName(){
    var f = state.fields;
    if(state.partiesDifferent){
      var h = (f.holderName || '').trim();
      if(h) return h;
      var b = (f.beneficiaryName || '').trim();
      if(b) return b;
    }
    return (f.name || '').trim();
  }
  /* 계약자·수익자 성명은 선택(비워도 통과) — 계약자 주민번호는 앞뒤 중 한쪽만 쓴 경우만 막습니다. */
  function specialPartiesOk(){
    var f = state.fields;
    if(!state.partiesDifferent) return true;
    var cb = digits(f.contractorBirth).length, ck = digits(f.contractorRrnBack).length;
    return (cb === 0 && ck === 0) || (cb === 6 && ck === 7);
  }
  /* 법정대리인 성명은 선택(비워도 통과) — 필수 여부를 따지지 않습니다. */
  function specialMinorOk(){ return true; }
  function beneficiaryNameVal(){ return (state.fields.beneficiaryName || '').trim(); }
  /* 수익자 성명을 입력했으면 보험수익자 서명 패드를 펼치고 서명을 받습니다. 계약자만 입력한 경우에는 요구하지 않습니다. */
  function beneficiarySigRequired(){ return !!state.partiesDifferent && beneficiaryNameVal().length > 0; }
  function beneficiaryDiffers(){ return beneficiarySigRequired() && beneficiaryNameVal() !== (state.fields.name || '').trim(); }
  function hasBeneficiarySig(){ return beneficiaryDiffers() && state.beneficiarySignature === true; }

  /* ------------------------------------------------------------------ */
  /* 단계 이동 및 검증                                                   */
  /* ------------------------------------------------------------------ */
  function stepOk(step){
    if(step === 1) return state.insurers.size > 0;
    if(step === 2){
      /* 필수: 성명·주민등록번호(앞6+뒤7)·연락처만. 서명·계좌·사고장소·법정대리인·계약자/수익자 성명은 선택. */
      return state.fields.name.trim().length >= 2 &&
             digits(state.fields.birth).length === 6 &&
             digits(state.fields.rrnBack).length === 7 &&
             digits(state.fields.phone).length >= 9 && digits(state.fields.phone).length <= 11 &&
             specialMinorOk() && specialPartiesOk();
    }
    if(step === 3) return true;
    return true;
  }

  function validateStep(step){
    if(step === 1){
      if(state.insurers.size === 0){
        setMsg('msg1', '보험사를 1곳 이상 선택해 주세요.', 'err');
        return false;
      }
      /* 1회용(가상) 팩스번호는 선택 — 비워도 통과하고, 일부만 잘못 적은 경우(1~8자·13자 이상)에만 안내합니다. */
      var vars = variableFaxInsurers();
      for(var i = 0; i < vars.length; i++){
        var vin = vars[i];
        var vraw = String(state.varFax[vin.id] || '').trim();
        var vd = digits(vraw).length;
        if(vraw && (vd < 9 || vd > 12)){
          setMsg('msg1', vin.name + ' 1회용(가상) 팩스번호가 자릿수에 맞지 않습니다. 정확히 입력하거나 비워 주세요 (담당 설계사가 확인 후 안내).', 'err');
          var vel = $('vf_' + vin.id);
          if(vel){ vel.focus(); vel.scrollIntoView({ block:'center', behavior:'smooth' }); }
          return false;
        }
      }
      return true;
    }
    if(step === 2){
      var f = state.fields;
      var err = '', focusEl = null, scrollEl = null;
      if(f.name.trim().length < 2){ err = '성명을 입력해 주세요.'; focusEl = 'fName'; }
      else if(digits(f.birth).length !== 6){ err = '주민등록번호 앞 6자리를 숫자 6자리로 입력해 주세요.'; focusEl = 'fBirth'; }
      else if(digits(f.rrnBack).length !== 7){ err = '주민등록번호 뒷자리 7자리를 숫자로 입력해 주세요.'; focusEl = 'fBirthBack'; }
      else if(digits(f.phone).length < 9 || digits(f.phone).length > 11){ err = '연락처를 정확히 입력해 주세요. (예: 010-1234-5678)'; focusEl = 'fPhone'; }
      else if(digits(f.account).length > 0 && digits(f.account).length < 6){ err = '환급받을 계좌번호가 자릿수에 맞지 않습니다. 정확히 입력하거나 비워 주세요.'; focusEl = 'fAccount'; }
      else if(state.minor && (f.legalRepName || '').trim().length > 0 && (f.legalRepName || '').trim().length < 2){ err = '법정대리인 성명은 2자 이상 입력하거나 비워 주세요.'; focusEl = 'fLegalName'; }
      else if(state.partiesDifferent && ((f.contractorName || '').trim().length > 0 && (f.contractorName || '').trim().length < 2)){ err = '계약자 성명은 2자 이상 입력하거나 비워 주세요.'; focusEl = 'fContractorName'; }
      else if(state.partiesDifferent && ((f.beneficiaryName || '').trim().length > 0 && (f.beneficiaryName || '').trim().length < 2)){ err = '수익자 성명은 2자 이상 입력하거나 비워 주세요.'; focusEl = 'fBenefName'; }
      else if(state.partiesDifferent && (digits(f.contractorBirth).length || digits(f.contractorRrnBack).length) && !(digits(f.contractorBirth).length === 6 && digits(f.contractorRrnBack).length === 7)){ err = '계약자 주민등록번호는 앞 6자리와 뒤 7자리를 함께 입력하거나 모두 비워 주세요.'; focusEl = digits(f.contractorBirth).length === 6 ? 'fContractorRrnBack' : 'fContractorBirth'; }
      /* 자필 서명(피보험자·보험수익자)은 선택 — 비워두면 PDF 서명 칸을 빈칸으로 두어 출력 후 직접 서명합니다. */
      if(err){
        setMsg('msg2', err, 'err');
        if(focusEl){ var el = $(focusEl); if(el){ el.focus(); } } else { $(scrollEl || 'sigCanvas').scrollIntoView({block:'center', behavior:'smooth'}); }
        return false;
      }
      return true;
    }
    if(step === 3){
      /* 서류 첨부는 선택 — 비워도 4단계로 통과, 이미지 선명 보정 중일 때만 잠시 대기합니다. */
      if(state.files.some(function(f){ return f.isImage && f.pending; })){
        setMsg('msg3', '첨부한 사진을 선명 보정하는 중입니다. 잠시만 기다렸다가 다시 눌러 주세요.', 'info');
        return false;
      }
      return true;
    }
    return true;
  }

  function refreshStepper(){
    qsa('.stepper button').forEach(function(b){
      var s = Number(b.dataset.step);
      if(s === state.step){ b.setAttribute('aria-current', 'step'); }
      else { b.removeAttribute('aria-current'); }
      b.classList.toggle('done', s < 4 && s !== state.step && stepOk(s));
    });
  }

  /* 단계 이동 시 상단 고정 헤더 높이(PC) — 모바일처럼 헤더가 고정이 아니면 0 */
  function stickyHeaderHeight(){
    var hs = document.querySelectorAll('header, .hd');
    var best = 0;
    for(var i = 0; i < hs.length; i++){
      var el = hs[i];
      var cs = window.getComputedStyle(el);
      if(cs.display === 'none' || cs.visibility === 'hidden') continue;
      if(cs.position === 'sticky' || cs.position === 'fixed'){
        var r = el.getBoundingClientRect();
        if(r.height > 0) best = Math.max(best, r.height);
      }
    }
    return best;
  }
  /* 새 단계 패널 대신 단계 표시줄(.stepper) 맨 위가 고정 헤더 아래 14px에 오도록 스크롤 */
  function scrollToStepAnchor(n){
    var anchor = qs('.stepper');
    if(!anchor || anchor.hidden || !anchor.offsetParent) anchor = $('step' + n);
    if(!anchor) return;
    var head = stickyHeaderHeight();
    var gap = 14;
    var y = Math.max(0, anchor.getBoundingClientRect().top + (window.pageYOffset || document.documentElement.scrollTop || 0) - head - gap);
    /* html{scroll-behavior:smooth} 가 걸려 있어 그대로 두면 단계 이동이 느리게 미끄러집니다 — 즉시 이동 */
    var html = document.documentElement;
    var prev = html.style.scrollBehavior;
    html.style.scrollBehavior = 'auto';
    window.scrollTo({ top: y, left: 0, behavior: 'auto' });
    html.style.scrollBehavior = prev;
  }

  function setStep(n){
    state.step = n;
    for(var i = 1; i <= 4; i++){
      var sec = $('step' + i);
      if(sec){ sec.hidden = (i !== n); }
    }
    refreshStepper();
    if(n === 2){ syncIdNote(); syncPickUi(); }
    if(n === 4){ renderStep4(); }
    scrollToStepAnchor(n);
  }

  function requestStep(target){
    if(target === state.step) return;
    if(target > state.step){
      for(var s = state.step; s < target; s++){
        if(state.step !== s) setStep(s);
        if(!validateStep(s)) return;
      }
    }
    setStep(target);
  }

  qsa('.stepper button').forEach(function(b){
    b.addEventListener('click', function(){ requestStep(Number(b.dataset.step)); });
  });

  /* ------------------------------------------------------------------ */
  /* 1단계 : 청구 유형 + 보험사                                          */
  /* ------------------------------------------------------------------ */
  qsa('.type-btn').forEach(function(b){
    b.addEventListener('click', function(){
      var id = b.dataset.type;
      if(!CLAIM_TYPES.some(function(t){ return t.id === id; })) return;
      var at = state.claimTypes.indexOf(id);
      if(at >= 0){
        /* 마지막 1개는 해제할 수 없게 막고 안내 */
        if(state.claimTypes.length <= 1){
          var msg = '청구 유형은 한 가지 이상 선택해야 합니다. 다른 유형을 먼저 고른 뒤 해제해 주세요.';
          setMsg('msg1', msg, 'info');
          toast(msg);
          return;
        }
        state.claimTypes.splice(at, 1);
      } else {
        state.claimTypes.push(id);
      }
      /* 항상 CLAIM_TYPES 순서로 정리해 표시·저장 순서를 같게 유지 */
      state.claimTypes = CLAIM_TYPES.filter(function(t){ return state.claimTypes.indexOf(t.id) >= 0; }).map(function(t){ return t.id; });
      syncTypeUi();
      clearMsg('msg1');
      if(state.step === 4) renderStep4();
    });
  });

  /* 1단계 청구 담보 7종 — 토글 중복 선택(모두 해제 가능 · 비워도 통과) */
  qsa('.cov-btn').forEach(function(b){
    b.addEventListener('click', function(){
      var id = b.dataset.cov;
      if(!COVERAGES.some(function(c){ return c.id === id; })) return;
      var at = state.coverages.indexOf(id);
      if(at >= 0) state.coverages.splice(at, 1);
      else state.coverages.push(id);
      state.coverages = COVERAGES.filter(function(c){ return state.coverages.indexOf(c.id) >= 0; }).map(function(c){ return c.id; });
      syncCoverageUi();
      clearMsg('msg1');
      if(state.step === 4) renderStep4();
    });
  });

  /* 2단계 접수 구분 · 의료급여 수급권자 — 라디오 칩 (둘 다 기본값이 있어 선택 입력으로 통과) */
  qsa('#additionalChips .pick-chip').forEach(function(b){
    b.addEventListener('click', function(){
      state.additional = b.dataset.additional === 'true';
      syncPickUi();
      clearMsg('msg2');
      if(state.step === 4) renderStep4();
    });
  });
  qsa('#medChips .pick-chip').forEach(function(b){
    b.addEventListener('click', function(){
      state.med = b.dataset.med === 'true';
      syncPickUi();
      clearMsg('msg2');
      if(state.step === 4) renderStep4();
    });
  });
  qsa('#idTypeChips .pick-chip').forEach(function(b){
    b.addEventListener('click', function(){
      state.idType = ID_TYPES.indexOf(b.dataset.idtype || '') >= 0 ? (b.dataset.idtype || '') : '';
      syncPickUi();
      clearMsg('msg2');
      if(state.step === 4) renderStep4();
    });
  });
  on('chkOtherIns', 'change', function(){
    state.otherIns = !!this.checked;
    syncSpecialUi();
    clearMsg('msg2');
    if(state.step === 4) renderStep4();
  });
  on('chkConsentReq', 'change', function(){
    state.consentReq = !!this.checked;
    syncSpecialUi();
    clearMsg('msg2');
    if(state.step === 4) renderStep4();
  });
  on('chkConsentOpt', 'change', function(){
    state.consentOpt = !!this.checked;
    syncSpecialUi();
    clearMsg('msg2');
    if(state.step === 4) renderStep4();
  });
  on('fSignDate', 'change', function(){
    state.signDate = /^\d{4}-\d{2}-\d{2}$/.test(this.value || '') ? this.value : '';
    clearMsg('msg2');
    if(state.step === 4) renderStep4();
  });
  on('fIdIssue', 'change', function(){
    state.idIssueDate = /^\d{4}-\d{2}-\d{2}$/.test(this.value || '') ? this.value : '';
    clearMsg('msg2');
    if(state.step === 4) renderStep4();
  });
  [['fIdLicNo', 'idLicenseNo'], ['fIdLicSerial', 'idLicenseSerial']].forEach(function(t){
    var el = $(t[0]);
    if(!el) return;
    el.addEventListener('input', function(){
      var fmt = fmtLicense(el.value);
      if(el.value !== fmt) el.value = fmt;
      state[t[1]] = fmt;
      clearMsg('msg2');
      refreshStepper();
    });
  });

  /* 담당 설계사 — #claim?agent=kim 이면 해당 설계사로 고정, 기본 링크면 직접 선택 */
  function syncAgentUi(){
    var sel = $('agentSelect'), badge = $('agentFixedBadge'), hint = $('agentHint'), box = $('agentBox');
    if(!sel) return;
    if(state.agentLocked){
      sel.value = state.agentLocked;
      sel.disabled = true;
      if(badge){ badge.hidden = false; badge.textContent = '담당 설계사: ' + agentLabel(state.agentLocked); }
      if(hint) hint.hidden = true;
      if(box) box.classList.add('locked');
    } else {
      sel.disabled = false;
      sel.value = agentByKey(state.agentKey) ? state.agentKey : '';
      if(badge){ badge.hidden = true; badge.textContent = ''; }
      if(hint) hint.hidden = false;
      if(box) box.classList.remove('locked');
    }
    updateSubmitTarget();
  }
  function updateSubmitTarget(){
    var t = $('claimSubmitTarget');
    if(t) t.textContent = agentLabel(state.agentKey);
  }
  function setAgentParam(param){
    var k = String(param || '').trim().toLowerCase();
    if(k && !agentByKey(k)) k = '';
    state.agentLocked = k;
    state.agentKey = k;
    clearMsg('submitStatus');
    syncAgentUi();
  }
  on('agentSelect', 'change', function(){
    if(state.agentLocked) return;
    state.agentKey = agentByKey(this.value) ? this.value : '';
    clearMsg('submitStatus');
    updateSubmitTarget();
  });

  function insMatches(ins, q){
    if(!q) return true;
    if(ins.name.toLowerCase().indexOf(q) !== -1) return true;
    if((ins.short || '').toLowerCase().indexOf(q) !== -1) return true;
    if((ins.group || '').indexOf(q) !== -1) return true;
    if(ins.fax && ins.fax.indexOf(q) !== -1) return true;
    if(ins.callCenter && ins.callCenter.indexOf(q) !== -1) return true;
    if(ins.faxNote && ins.faxNote.toLowerCase().indexOf(q) !== -1) return true;
    if('1회용 가상팩스 콜센터'.indexOf(q) !== -1) return true;
    return false;
  }

  function renderInsCats(){
    var host = $('insCats');
    if(!host) return;
    var cats = ['all'].concat(INS_GROUPS);
    host.innerHTML = '';
    cats.forEach(function(c){
      var n = c === 'all' ? INSURERS.length : INSURERS.filter(function(i){ return i.group === c; }).length;
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'ins-cat' + (state.insCat === c ? ' on' : '');
      b.dataset.cat = c;
      b.setAttribute('aria-pressed', state.insCat === c ? 'true' : 'false');
      b.textContent = (c === 'all' ? '전체' : c.replace('보험', '')) + ' ' + n;
      b.addEventListener('click', function(){
        state.insCat = c;
        renderInsCats();
        renderInsurers();
      });
      host.appendChild(b);
    });
  }

  function renderInsurers(){
    var q = ($('insSearch') ? ($('insSearch').value || '') : '').trim().toLowerCase().replace(/\s+/g, '');
    var list = $('insList');
    if(!list) return;
    list.innerHTML = '';
    var base = INSURERS.filter(function(i){
      if(state.insCat !== 'all' && i.group !== state.insCat) return false;
      return insMatches(i, q);
    });
    if(base.length === 0){
      var p = document.createElement('p');
      p.className = 'note-empty';
      p.textContent = '검색 결과가 없습니다. 다른 이름·분류(손해·생명·기타)로 찾아보세요.';
      list.appendChild(p);
      updateInsCount();
      renderVarFaxPanel();
      return;
    }
    INS_GROUPS.forEach(function(g){
      var items = base.filter(function(i){ return i.group === g; });
      if(!items.length) return;
      var h = document.createElement('div');
      h.className = 'ins-group-title';
      var selN = items.filter(function(i){ return state.insurers.has(i.id); }).length;
      h.innerHTML = '<span>' + esc(g) + '</span><em>' + items.length + '곳' + (selN ? ' · ' + selN + '곳 선택' : '') + '</em>';
      list.appendChild(h);
      items.forEach(function(i){
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'ins-btn';
        b.dataset.id = i.id;
        b.dataset.group = i.group;
        b.setAttribute('aria-pressed', state.insurers.has(i.id) ? 'true' : 'false');
        var faxHtml;
        if(i.noFax) faxHtml = '<span class="fax var"><em>팩스 없음</em>콜센터 ' + esc(i.callCenter) + '</span>';
        else if(i.variableFax) faxHtml = '<span class="fax var"><em>1회용</em>콜센터 ' + esc(i.callCenter) + '</span>';
        else faxHtml = '<span class="fax"><em>팩스</em>' + esc(i.fax) + '</span>';
        b.innerHTML = '<span class="iname"><span class="tick" aria-hidden="true">✓</span>' + esc(i.name) + '</span>' + faxHtml;
        if(i.faxNote) b.title = i.name + ' · ' + i.faxNote;
        b.addEventListener('click', function(){ toggleInsurer(i.id); });
        list.appendChild(b);
      });
    });
    updateInsCount();
    renderVarFaxPanel();
  }

  function renderVarFaxPanel(){
    var panel = $('varFaxPanel');
    if(!panel) return;
    var vars = variableFaxInsurers();
    var noFaxSel = selectedInsurers().filter(function(i){ return i.noFax; });
    if(vars.length === 0 && noFaxSel.length === 0){
      panel.hidden = true;
      panel.innerHTML = '';
      return;
    }
    panel.hidden = false;
    var html = '';
    if(vars.length){
      html += '<h3>콜센터에서 받은 1회용 팩스번호 입력 <small>선택</small></h3>' +
        '<p class="vf-hint">가상팩스(1회용) 번호로만 접수하는 보험사입니다. 번호를 모르면 비워 두세요 — 담당 설계사가 확인 후 안내합니다. 번호를 받았다면 고객센터 본인인증 후 발급받은 번호를 적어 주세요(유효시간이 짧아 발급 직후 보내야 합니다).</p>';
      vars.forEach(function(ins){
        var val = state.varFax[ins.id] || '';
        html += '<label class="field-label" for="vf_' + ins.id + '">' + esc(ins.name) + ' 1회용 팩스번호 <small>선택 · 모르면 비워두세요 · 콜센터 ' + esc(ins.callCenter) + '</small></label>' +
                (ins.faxNote ? '<p class="vf-hint" style="margin:-2px 0 4px">' + esc(ins.faxNote) + '</p>' : '') +
                '<input class="input" id="vf_' + ins.id + '" data-vf="' + ins.id + '" type="tel" inputmode="tel" placeholder="예: 0505-123-4567" maxlength="15" autocomplete="off" value="' + esc(val) + '">';
      });
    }
    if(noFaxSel.length){
      html += '<p class="vf-hint" style="margin-top:8px"><b>팩스 접수가 없는 보험사:</b> ' +
        noFaxSel.map(function(i){ return esc(i.name) + ' (콜센터 ' + esc(i.callCenter) + ')'; }).join(', ') +
        ' — 카카오톡 채널·실손24 앱 접수를 이용합니다. 팩스번호 입력은 필요 없습니다.</p>';
    }
    panel.innerHTML = html;
    panel.querySelectorAll('[data-vf]').forEach(function(inp){
      inp.addEventListener('input', function(){
        state.varFax[inp.dataset.vf] = inp.value;
        clearMsg('msg1');
      });
    });
  }

  function updateInsCount(){
    var c = $('insCount');
    if(c) c.textContent = state.insurers.size + '곳 선택';
    if(state.step === 1){ refreshStepper(); }
  }

  function toggleInsurer(id){
    if(state.insurers.has(id)) state.insurers.delete(id); else state.insurers.add(id);
    var btn = qs('.ins-btn[data-id="' + id + '"]');
    if(btn){ btn.setAttribute('aria-pressed', state.insurers.has(id) ? 'true' : 'false'); }
    /* 분류 머리말의 'N곳 선택' 표시 갱신 */
    var gt = qs('.ins-group-title');
    if(gt && state.insCat === 'all' && !($('insSearch') && $('insSearch').value)) renderInsurers();
    updateInsCount();
    renderVarFaxPanel();
    syncIdNote();
    clearMsg('msg1');
    if(state.step === 4) renderStep4();
  }

  on('insSearch', 'input', function(){
    renderInsurers();
  });

  on('next1', 'click', function(){
    if(validateStep(1)) setStep(2);
  });

  /* ------------------------------------------------------------------ */
  /* 2단계 : 인적사항 + 서명                                             */
  /* ------------------------------------------------------------------ */
  var fieldMap = { name:'fName', birth:'fBirth', rrnBack:'fBirthBack', phone:'fPhone', account:'fAccount',
                   accidentDate:'fAccDate', accidentPlace:'fAccPlace', accidentDesc:'fAccDesc', hospital:'fHospital', diagnosis:'fDiagnosis',
                   legalRepName:'fLegalName', contractorName:'fContractorName', contractorBirth:'fContractorBirth',
                   contractorRrnBack:'fContractorRrnBack', beneficiaryName:'fBenefName', holderName:'fHolderName' };
  Object.keys(fieldMap).forEach(function(k){
    var el = $(fieldMap[k]);
    if(!el) return;
    el.addEventListener('input', function(){
      if(k === 'contractorBirth' || k === 'contractorRrnBack'){
        var d = digits(el.value);
        var lim = k === 'contractorBirth' ? 6 : 7;
        if(el.value !== d.slice(0, lim)) el.value = d.slice(0, lim);
      }
      state.fields[k] = el.value;
      if(k === 'beneficiaryName'){ syncSpecialUi(); }
      if(k === 'accidentPlace'){ syncAccPlaceChips(); }
      clearMsg('msg2');
      refreshStepper();
    });
  });

  /* 예금주 주민등록번호(선택) — 숫자만, 앞 6 + 뒤 7 */
  [['fHolderRrnFront', 'holderRrnFront', 6], ['fHolderRrnBack', 'holderRrnBack', 7]].forEach(function(t){
    var el = $(t[0]);
    if(!el) return;
    el.addEventListener('input', function(){
      var d = digits(el.value).slice(0, t[2]);
      if(el.value !== d) el.value = d;
      state.fields[t[1]] = d;
      clearMsg('msg2');
      refreshStepper();
    });
  });

  /* 사고장소 빠른 선택 칩 — 누르면 fAccPlace에 들어가고(한 번 더 누르면 해제), 직접 입력해도 값이 같으면 활성 표시 */
  function syncAccPlaceChips(){
    var cur = String(state.fields.accidentPlace || '').trim();
    qsa('#accPlaceChips .acc-chip[data-place]').forEach(function(b){
      var on = b.dataset.place === cur;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function setAccPlace(val){
    var v = String(val || '').trim();
    var el = $('fAccPlace');
    if(el) el.value = v;
    state.fields.accidentPlace = v;
    syncAccPlaceChips();
    clearMsg('msg2');
    refreshStepper();
  }
  qsa('#accPlaceChips .acc-chip[data-place]').forEach(function(b){
    b.addEventListener('click', function(){
      var cur = String(state.fields.accidentPlace || '').trim();
      setAccPlace(cur === b.dataset.place ? '' : b.dataset.place);
    });
  });
  if($('accPlaceClear')) $('accPlaceClear').addEventListener('click', function(){ setAccPlace(''); });
  syncAccPlaceChips();

  /* 법정대리인(미성년자)·계약자/수익자 다름 토글 */
  function syncSpecialUi(){
    var minor = !!state.minor, diff = !!state.partiesDifferent;
    if($('minorBox')) $('minorBox').hidden = !minor;
    if($('partiesBox')) $('partiesBox').hidden = !diff;
    qsa('.checkline').forEach(function(l){
      var cb = l.querySelector('input[type="checkbox"]');
      l.classList.toggle('on', !!(cb && cb.checked));
    });
    if($('sigLabel')) $('sigLabel').innerHTML = (minor ? '법정대리인 자필 서명' : '자필 서명') + ' <small>선택 · 비워두면 출력 후 직접 서명</small>';
    if($('sigPh')) $('sigPh').textContent = minor ? '법정대리인 서명 (선택 — 비워두고 출력 후 직접 서명해도 됩니다)' : '여기에 손가락으로 서명해 주세요 (선택 — 비워두면 출력 후 직접 서명)';
    var benReq = beneficiarySigRequired();
    var hint = $('sigModeHint');
    if(hint){
      if(minor){ hint.hidden = false; hint.textContent = '피보험자(자녀) 대신 법정대리인이 서명합니다. 서명을 비워두면 법정대리인(성명)·(서명) 칸이 빈칸으로 인쇄되어 출력 후 직접 서명할 수 있습니다.'; }
      else if(diff && benReq){ hint.hidden = false; hint.textContent = '피보험자 본인 서명은 선택입니다(비워두면 출력 후 직접 서명). 보험수익자 성명을 입력해 아래 [보험수익자 자필 서명] 패드가 펼쳐졌으며, 비워두면 그 칸도 빈칸으로 인쇄됩니다.'; }
      else { hint.hidden = true; hint.textContent = ''; }
    }
    var st = $('sigStatus');
    if(st){
      st.textContent = state.signature ? (minor ? '법정대리인 서명이 입력되었습니다' : '서명이 입력되었습니다') : '서명 없음 — 비워두고 출력 후 직접 서명할 수 있습니다';
      st.classList.toggle('ok', !!state.signature);
    }
    if($('benSigBlock')) $('benSigBlock').hidden = !benReq;
    if($('benSigPh')) $('benSigPh').hidden = !!state.beneficiarySignature;
    if($('benSigWrap')) $('benSigWrap').classList.toggle('has-sig', !!state.beneficiarySignature);
    var bst = $('benSigStatus');
    if(bst){
      bst.textContent = state.beneficiarySignature ? '보험수익자 서명이 입력되었습니다' : '보험수익자 서명 없음 — 비워두면 빈칸으로 인쇄됩니다';
      bst.classList.toggle('ok', !!state.beneficiarySignature);
    }
    if($('docGuide')) $('docGuide').classList.toggle('minor-on', minor);
    if($('docMinor')) $('docMinor').hidden = !minor;
  }

  on('chkMinor', 'change', function(){
    state.minor = $('chkMinor').checked;
    if(state.minor){
      if(!$('fLegalRel').value) $('fLegalRel').value = '부';
      state.fields.legalRelation = $('fLegalRel').value;
    }
    syncSpecialUi();
    clearMsg('msg2');
    refreshStepper();
    if(state.minor) $('fLegalName').focus();
  });
  on('fLegalRel', 'change', function(){
    state.fields.legalRelation = $('fLegalRel').value;
    clearMsg('msg2');
    refreshStepper();
  });
  on('chkParties', 'change', function(){
    state.partiesDifferent = $('chkParties').checked;
    syncSpecialUi();
    clearMsg('msg2');
    refreshStepper();
    if(state.partiesDifferent) $('fContractorName').focus();
  });

  function syncBankFromUi(){
    var sel = $('fBank');
    var custom = $('fBankCustom');
    if(sel.value === '__direct__'){
      custom.hidden = false;
      state.fields.bank = custom.value.trim();
    } else {
      custom.hidden = true;
      state.fields.bank = sel.value;
    }
  }
  on('fBank', 'change', function(){
    syncBankFromUi();
    clearMsg('msg2');
    refreshStepper();
    if($('fBank').value === '__direct__'){ $('fBankCustom').focus(); }
  });
  on('fBankCustom', 'input', function(){
    if($('fBank').value === '__direct__'){
      state.fields.bank = $('fBankCustom').value.trim();
    }
    clearMsg('msg2');
    refreshStepper();
  });

  var sigCanvas = $('sigCanvas');
  var benSigCanvas = $('benSigCanvas');

  /* 서명 패드 공통 — 캔버스에 손가락/마우스로 그리기 (피보험자용·보험수익자용 둘 다 사용) */
  function setupPad(canvas, onFirstStroke){
    var ctx = canvas.getContext('2d');
    function blank(){
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    function point(e){
      var r = canvas.getBoundingClientRect();
      return {
        x: (e.clientX - r.left) * (canvas.width / r.width),
        y: (e.clientY - r.top) * (canvas.height / r.height)
      };
    }
    var drawing = false, last = null;
    canvas.addEventListener('pointerdown', function(e){
      e.preventDefault();
      try { canvas.setPointerCapture(e.pointerId); } catch(err){}
      drawing = true;
      last = point(e);
      ctx.fillStyle = '#111827';
      ctx.beginPath();
      ctx.arc(last.x, last.y, 3, 0, Math.PI * 2);
      ctx.fill();
      onFirstStroke();
      clearMsg('msg2');
    });
    canvas.addEventListener('pointermove', function(e){
      if(!drawing) return;
      e.preventDefault();
      var p = point(e);
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(last.x, last.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      last = p;
    });
    ['pointerup','pointercancel','lostpointercapture'].forEach(function(ev){
      canvas.addEventListener(ev, function(){ drawing = false; last = null; });
    });
    return { ctx: ctx, blank: blank };
  }

  var sigPad = sigCanvas ? setupPad(sigCanvas, function(){ if(!state.signature){ setSignedUI(true); } }) : { ctx: null, blank: function(){} };
  var sigCtx = sigPad.ctx;

  function paintSigBlank(){
    sigPad.blank();
  }

  function setSignedUI(signed){
    state.signature = signed;
    $('sigPh').hidden = signed;
    $('sigWrap').classList.toggle('has-sig', signed);
    syncSpecialUi();
    refreshStepper();
  }

  function resetSigCanvas(){
    paintSigBlank();
    setSignedUI(false);
  }

  var benSigPad = benSigCanvas ? setupPad(benSigCanvas, function(){ if(!state.beneficiarySignature){ setBenSignedUI(true); } }) : { ctx: null, blank: function(){} };

  function paintBenSigBlank(){
    benSigPad.blank();
  }

  function setBenSignedUI(signed){
    state.beneficiarySignature = signed;
    $('benSigPh').hidden = signed;
    $('benSigWrap').classList.toggle('has-sig', signed);
    syncSpecialUi();
    refreshStepper();
  }

  function resetBenSigCanvas(){
    paintBenSigBlank();
    setBenSignedUI(false);
  }

  on('btnSigClear', 'click', function(){
    resetSigCanvas();
    clearMsg('msg2');
  });

  on('btnBenSigClear', 'click', function(){
    resetBenSigCanvas();
    clearMsg('msg2');
  });

  function drawDemoSignature(){
    paintSigBlank();
    var g = sigCtx;
    g.strokeStyle = '#111827';
    g.fillStyle = '#111827';
    g.lineCap = 'round';
    g.lineJoin = 'round';

    function stroke(pts, w){
      g.lineWidth = w || 7;
      g.beginPath();
      g.moveTo(pts[0][0], pts[0][1]);
      for(var i = 1; i < pts.length - 1; i++){
        var xc = (pts[i][0] + pts[i + 1][0]) / 2;
        var yc = (pts[i][1] + pts[i + 1][1]) / 2;
        g.quadraticCurveTo(pts[i][0], pts[i][1], xc, yc);
      }
      var l = pts[pts.length - 1];
      g.lineTo(l[0], l[1]);
      g.stroke();
    }
    function ell(cx, cy, rx, ry, a0, a1, w){
      g.lineWidth = w || 7;
      g.beginPath();
      g.ellipse(cx, cy, rx, ry, 0, a0, a1);
      g.stroke();
    }

    // 홍
    stroke([[152,66],[160,72],[154,79]], 6);
    stroke([[118,100],[150,96],[184,98],[210,95]], 7);
    ell(164, 131, 22, 19, -0.4, 5.5, 7);
    stroke([[112,178],[160,175],[214,177]], 7);
    ell(164, 222, 28, 22, -0.3, 5.6, 7);
    // 길
    stroke([[300,84],[345,79],[362,90],[354,136],[340,164]], 7);
    stroke([[436,70],[438,130],[433,212]], 7);
    stroke([[306,168],[384,160],[350,192],[392,198],[348,228],[402,238],[414,252]], 7);
    // 동
    stroke([[548,80],[524,84],[521,122],[556,124]], 7);
    stroke([[512,170],[568,166],[628,168]], 7);
    stroke([[572,166],[573,142]], 6);
    ell(570, 218, 30, 23, -0.3, 5.6, 7);
    // 마무리 밑줄
    stroke([[250,276],[380,266],[520,274],[690,262]], 5);

    setSignedUI(true);
    clearMsg('msg2');
  }

  on('prev2', 'click', function(){ setStep(1); });
  on('next2', 'click', function(){ if(validateStep(2)) setStep(3); });

  /* ------------------------------------------------------------------ */
  /* 3단계 : 서류 첨부                                                   */
  /* ------------------------------------------------------------------ */
  function fmtSize(bytes){
    if(!bytes && bytes !== 0) return '';
    if(bytes < 1024) return bytes + ' B';
    if(bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }

  /* ------------------------------------------------------------------ */
  /* 3단계 : 팩스용 자동 스캔 보정 (클라이언트 Canvas, 서버 전송 없음)  */
  /*   어둡고 누런 종이 배경은 흰색에 가깝게 날리고, 글씨·숫자·표 선은   */
  /*   진하게 살립니다. 그레이스케일 → 지역 밝기 평탄화 → 히스토그램     */
  /*   레벨 → 감마·대비 강화 순서이고, 이진화(흑/백 2색)까지 가지 않아   */
  /*   작은 글씨 가장자리가 끊기지 않습니다.                              */
  /* ------------------------------------------------------------------ */
  var SCAN_MAX_EDGE = 1600;      // 업로드 이미지 리사이즈 기준(긴 변, px)
  var SCAN_ORIG_Q = 0.9;         // 원본(리사이즈) JPEG 품질
  var SCAN_ENH_Q = 0.93;         // 보정본 JPEG 품질
  var SCAN_GAMMA = 1.32;         // >1 이면 중간톤(글씨 가장자리)을 더 진하게
  var SCAN_WHITE_BOOST = 1.07;   // 흰 배경을 완전한 흰색까지 밀어 올리는 배율
  var ID_FILE_RE = /(신분증|신분\s?증|주민등록증|운전면허|여권|id\s?-?\s?card|idcard|passport)/i;

  function isIdFileName(name){ return ID_FILE_RE.test(String(name || '')); }

  function makeScanBaseCanvas(img){
    var w = img.naturalWidth || img.width || 0;
    var h = img.naturalHeight || img.height || 0;
    var scale = Math.min(1, SCAN_MAX_EDGE / Math.max(w, h, 1));
    var cw = Math.max(1, Math.round(w * scale));
    var ch = Math.max(1, Math.round(h * scale));
    var c = document.createElement('canvas');
    c.width = cw; c.height = ch;
    var g = c.getContext('2d');
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, cw, ch);
    g.imageSmoothingEnabled = true;
    if('imageSmoothingQuality' in g) g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, cw, ch);
    return c;
  }

  function histPercentile(hist, total, q){
    var target = total * q, acc = 0;
    for(var i = 0; i < 256; i++){
      acc += hist[i];
      if(acc >= target) return i;
    }
    return 255;
  }

  function enhanceScanCanvas(srcCanvas){
    var W = srcCanvas.width, H = srcCanvas.height;
    var srcData = srcCanvas.getContext('2d').getImageData(0, 0, W, H);
    var sd = srcData.data;
    var N = W * H;
    var gray = new Uint8Array(N);
    var i, p, j;

    // 1) 그레이스케일 (투명 픽셀은 흰 종이로 간주)
    for(i = 0, p = 0; i < N; i++, p += 4){
      var a = sd[p + 3] / 255;
      var r = sd[p] * a + 255 * (1 - a);
      var g = sd[p + 1] * a + 255 * (1 - a);
      var b = sd[p + 2] * a + 255 * (1 - a);
      gray[i] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    }

    // 2) 지역 배경 밝기 추정 — 격자 블록마다 밝은 쪽 88% 값을 '종이 밝기'로 보고,
    //    이웃 블록과 살짝 섞은 뒤 픽셀마다 쌍선형 보간해 그림자·그라데이션을 걷어냅니다.
    var GW = Math.max(6, Math.min(48, Math.round(W / 40)));
    var GH = Math.max(6, Math.min(48, Math.round(GW * H / W)));
    var bw = W / GW, bh = H / GH;
    var bg = new Float32Array(GW * GH);
    var hist = new Uint32Array(256);
    var gx, gy, xx, yy;
    for(gy = 0; gy < GH; gy++){
      var y0 = Math.floor(gy * bh), y1 = Math.max(y0 + 1, Math.min(H, Math.ceil((gy + 1) * bh)));
      for(gx = 0; gx < GW; gx++){
        var x0 = Math.floor(gx * bw), x1 = Math.max(x0 + 1, Math.min(W, Math.ceil((gx + 1) * bw)));
        hist.fill(0);
        var cnt = 0;
        for(yy = y0; yy < y1; yy += 2){
          var row = yy * W;
          for(xx = x0; xx < x1; xx += 2){ hist[gray[row + xx]]++; cnt++; }
        }
        if(!cnt){
          for(yy = y0; yy < y1; yy++){ for(xx = x0; xx < x1; xx++){ hist[gray[yy * W + xx]]++; cnt++; } }
        }
        bg[gy * GW + gx] = histPercentile(hist, cnt, 0.88);
      }
    }
    // 블록 하나가 큰 글씨·도장에 먹혀 어둡게 잡히지 않도록 3×3 이웃과 가중 평균
    var bgS = new Float32Array(GW * GH);
    for(gy = 0; gy < GH; gy++){
      for(gx = 0; gx < GW; gx++){
        var sum = 0, wsum = 0;
        for(var dy = -1; dy <= 1; dy++){
          for(var dx = -1; dx <= 1; dx++){
            var nx = gx + dx, ny = gy + dy;
            if(nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
            var wgt = (dx === 0 ? 2 : 1) * (dy === 0 ? 2 : 1);
            sum += bg[ny * GW + nx] * wgt; wsum += wgt;
          }
        }
        bgS[gy * GW + gx] = sum / wsum;
      }
    }

    // 3) 밝기 평탄화: flat = gray / 지역배경 * 255 (배경 → 255 근처, 글씨 → 어둡게)
    var flat = new Uint8Array(N);
    var hFlat = new Uint32Array(256);
    for(yy = 0; yy < H; yy++){
      var fy = (yy + 0.5) / bh - 0.5;
      if(fy < 0) fy = 0; if(fy > GH - 1) fy = GH - 1;
      var iy0 = Math.floor(fy), iy1 = Math.min(GH - 1, iy0 + 1), ty = fy - iy0;
      var rowTop = iy0 * GW, rowBot = iy1 * GW;
      var rowPx = yy * W;
      for(xx = 0; xx < W; xx++){
        var fx = (xx + 0.5) / bw - 0.5;
        if(fx < 0) fx = 0; if(fx > GW - 1) fx = GW - 1;
        var ix0 = Math.floor(fx), ix1 = Math.min(GW - 1, ix0 + 1), tx = fx - ix0;
        var top = bgS[rowTop + ix0] * (1 - tx) + bgS[rowTop + ix1] * tx;
        var bot = bgS[rowBot + ix0] * (1 - tx) + bgS[rowBot + ix1] * tx;
        var bgv = top * (1 - ty) + bot * ty;
        if(bgv < 24) bgv = 24;
        var fv = Math.round(gray[rowPx + xx] * 255 / bgv);
        if(fv > 255) fv = 255;
        flat[rowPx + xx] = fv;
        hFlat[fv]++;
      }
    }

    // 4) 히스토그램 레벨 — 가장 어두운 쪽(하위 2%)을 검정 기준, 종이 쪽(상위 62%)을 흰색 기준으로
    var bp = histPercentile(hFlat, N, 0.02);
    var wp = histPercentile(hFlat, N, 0.62);
    if(bp > 110) bp = 110;
    if(wp < 185) wp = 185;
    if(wp > 250) wp = 250;
    if(wp < bp + 60) wp = Math.min(255, bp + 60);
    var span = wp - bp;

    // 5) 레벨·흰색 밀기·감마 강화 (이진화하지 않아 작은 글씨의 가장자리가 살아남습니다)
    var outCanvas = document.createElement('canvas');
    outCanvas.width = W; outCanvas.height = H;
    var octx = outCanvas.getContext('2d');
    var outData = octx.createImageData(W, H);
    var od = outData.data;
    for(j = 0; j < N; j++){
      var x = (flat[j] - bp) / span;
      if(x < 0) x = 0;
      x *= SCAN_WHITE_BOOST;
      if(x > 1) x = 1;
      var v = Math.round(255 * Math.pow(x, SCAN_GAMMA));
      var q = j * 4;
      od[q] = v; od[q + 1] = v; od[q + 2] = v; od[q + 3] = 255;
    }
    octx.putImageData(outData, 0, 0);
    return outCanvas;
  }

  function fileScanSrc(f){
    if(!f || !f.isImage) return '';
    if(f.enhanced && f.enhancedDataUrl) return f.enhancedDataUrl;
    if(!f.enhanced && f.origDataUrl) return f.origDataUrl;
    return f.url || f.origDataUrl || f.enhancedDataUrl || f.dataUrl || '';
  }

  function filePdfDataUrl(f){
    if(f.isImage){
      var s = fileScanSrc(f);
      if(s && s.indexOf('data:') === 0) return s;
      return f.dataUrl || '';
    }
    return f.dataUrl || '';
  }

  function fileScanState(f){
    if(!f.isImage) return 'none';
    if(f.pending) return 'pending';
    if(f.enhanceFailed || !f.enhancedDataUrl || !f.origDataUrl) return 'failed';
    return f.enhanced ? 'on' : 'off';
  }

  async function processImageFile(f, srcUrl){
    try {
      var img = await loadImage(srcUrl || f.url);
      if(!img || !(img.naturalWidth || img.width)) throw new Error('image decode failed');
      var base = makeScanBaseCanvas(img);
      f.origDataUrl = base.toDataURL('image/jpeg', SCAN_ORIG_Q);
      f.enhancedDataUrl = enhanceScanCanvas(base).toDataURL('image/jpeg', SCAN_ENH_Q);
      f.width = base.width; f.height = base.height;
      f.enhanceFailed = false;
    } catch(err){
      f.enhanceFailed = true;
      f.enhanced = false;   // 보정본을 만들지 못하면 원본 그대로 사용
    }
    f.pending = false;
    if(state.files.indexOf(f) >= 0){
      renderFileList();
      if(state.step === 4) renderStep4();
    }
  }

  function toggleFileScan(id){
    var f = state.files.find(function(x){ return x.id === id; });
    if(!f || !f.isImage || f.pending) return;
    if(f.enhanceFailed || !f.enhancedDataUrl || !f.origDataUrl) return;
    f.enhanced = !f.enhanced;
    renderFileList();
    if(state.step === 4) renderStep4();
  }

  function addFile(f){
    state.files.push(f);
    renderFileList();
    refreshStepper();
  }

  function removeFile(id){
    var idx = state.files.findIndex(function(f){ return f.id === id; });
    if(idx < 0) return;
    var f = state.files[idx];
    if(f.url && String(f.url).indexOf('blob:') === 0){
      try { URL.revokeObjectURL(f.url); } catch(err){}
    }
    state.files.splice(idx, 1);
    renderFileList();
    refreshStepper();
    clearMsg('msg3');
    if(state.step === 4) renderStep4();
  }

  function renderFileList(){
    var ul = $('fileList');
    ul.innerHTML = '';
    if(state.files.length === 0){
      ul.hidden = true;
      $('fileEmpty').hidden = false;
      return;
    }
    $('fileEmpty').hidden = true;
    ul.hidden = false;
    state.files.forEach(function(f){
      var li = document.createElement('li');
      var st = fileScanState(f);
      li.className = 'file-item' + (f.isImage ? ' is-image' : '') + (st === 'on' ? ' scan-on' : '');
      li.dataset.fileId = f.id;
      li.dataset.scanState = st;
      var thumb;
      if(f.isImage){
        var tsrc = fileScanSrc(f);
        thumb = '<img class="file-thumb" src="' + esc(tsrc || '') + '" alt="' + esc(f.name) + ' 미리보기"' +
          (st === 'pending' || st === 'failed' ? '' : ' data-scan-thumb="' + esc(f.id) + '" title="눌러서 원본 ↔ 선명 보정 전환"') + '>';
      } else {
        thumb = '<span class="file-thumb">PDF</span>';
      }
      var sub = [];
      if(f.isSample) sub.push('샘플');
      if(f.isId) sub.push('신분증');
      sub.push(fmtSize(f.size));
      if(f.isImage){
        if(st === 'pending') sub.push('선명 보정 준비 중…');
        else if(st === 'on') sub.push('✨ 선명 보정');
        else sub.push('원본 유지');
      }
      var scanBtn = '';
      if(f.isImage){
        var on = st === 'on';
        var label = st === 'pending' ? '보정 중…' : (on ? '✨ 선명 보정 ON' : '원본');
        var aria = st === 'pending' ? '선명 보정 준비 중' : (on ? f.name + ' 선명 보정 끄고 원본으로 보기' : f.name + ' 선명 보정 켜기');
        scanBtn = '<button type="button" class="file-scan' + (on ? ' on' : '') + '" data-scan="' + esc(f.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + esc(aria) + '"' +
          (st === 'pending' || st === 'failed' ? ' disabled' : '') + ' title="눌러서 원본 ↔ 선명 보정 전환">' + label + '</button>';
      }
      li.innerHTML = thumb +
        '<div class="file-meta"><div class="file-name">' + esc(f.name) + '</div>' +
        '<div class="file-sub">' + esc(sub.join(' · ')) + '</div>' +
        '<div class="file-tools">' + scanBtn +
          '<button type="button" class="file-remove" data-remove="' + esc(f.id) + '" aria-label="' + esc(f.name) + ' 빼기">빼기</button>' +
        '</div></div>';
      ul.appendChild(li);
    });
    ul.querySelectorAll('[data-remove]').forEach(function(btn){
      btn.addEventListener('click', function(){ removeFile(btn.dataset.remove); });
    });
    ul.querySelectorAll('[data-scan]').forEach(function(btn){
      btn.addEventListener('click', function(){ toggleFileScan(btn.dataset.scan); });
    });
    ul.querySelectorAll('[data-scan-thumb]').forEach(function(img){
      img.addEventListener('click', function(){ toggleFileScan(img.dataset.scanThumb); });
    });
  }

  on('fileInput', 'change', function(e){
    var picked = Array.prototype.slice.call(e.target.files || []);
    var kindSel = $('fileKind');
    var pickKind = kindSel ? kindSel.value : 'doc';
    var idCount = 0;
    picked.forEach(function(file){
      var isImg = (file.type || '').indexOf('image/') === 0;
      var isId = isImg && (pickKind === 'id' || isIdFileName(file.name));
      if(isId) idCount++;
      var url = isImg ? URL.createObjectURL(file) : null;
      var item = {
        id: 'f' + (++fileSeq),
        name: file.name || '첨부파일',
        size: file.size,
        type: file.type || '',
        isImage: isImg,
        isSample: false,
        isId: isId,
        enhanced: isImg ? !isId : false,   // 일반 서류 기본 ON · 신분증 기본 OFF(원본 유지)
        pending: isImg,
        url: url,
        rawFile: file,
        origDataUrl: '',
        enhancedDataUrl: '',
        dataUrl: ''
      };
      addFile(item);
      if(isImg) processImageFile(item, url);
    });
    if(kindSel) kindSel.value = 'doc';
    e.target.value = '';
    if(picked.length){
      if(idCount === picked.length){
        setMsg('msg3', picked.length + '건을 첨부했습니다. 신분증 사본은 원본 유지가 기본입니다 — 필요하면 카드의 [원본 ↔ ✨ 선명 보정 ON] 버튼으로 바꿀 수 있습니다.', 'ok');
      } else if(idCount > 0){
        setMsg('msg3', picked.length + '건을 첨부했습니다. (신분증 ' + idCount + '건은 원본 유지 · 나머지는 ✨ 선명 보정 ON)', 'ok');
      } else {
        setMsg('msg3', picked.length + '건을 첨부했습니다. 어두운 배경은 ✨ 선명 보정 ON으로 하얗게 날려 팩스용으로 선명하게 만듭니다.', 'ok');
      }
    }
  });

  /* 어두운 실내 조명에서 폰으로 찍은 노란 종이 영수증 샘플 —
     선명 보정 ON/OFF 차이를 바로 눈으로 비교할 수 있도록 일부러 어둡고 누렇게, 그림자·노이즈·약한 흐림을 넣었습니다. */
  function makeSampleReceiptCanvas(){
    var W = 720, H = 920;
    var paper = document.createElement('canvas');
    paper.width = W; paper.height = H;
    var g = paper.getContext('2d');
    var FONT = '"Pretendard", "Noto Sans CJK KR", "Noto Sans KR", sans-serif';
    var INK = '#34322b', INK_SOFT = '#4c483b', LINE = '#6e6957';

    // 1) 종이 바탕 — 위/왼쪽은 조금 밝고 오른쪽 아래로 갈수록 어두운 누런 종이
    var grad = g.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#efe4c2');
    grad.addColorStop(0.52, '#d9cba2');
    grad.addColorStop(1, '#a9996e');
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    // 대각선 그림자(접힌 자국·손 그늘)
    var sh = g.createLinearGradient(0, H * 0.48, W, H * 0.84);
    sh.addColorStop(0, 'rgba(38,30,14,0)');
    sh.addColorStop(0.42, 'rgba(38,30,14,0.26)');
    sh.addColorStop(0.62, 'rgba(38,30,14,0.07)');
    sh.addColorStop(1, 'rgba(38,30,14,0.22)');
    g.fillStyle = sh;
    g.fillRect(0, 0, W, H);
    // 가장자리 비네팅
    var vg = g.createRadialGradient(W * 0.45, H * 0.42, W * 0.25, W * 0.5, H * 0.5, W * 0.95);
    vg.addColorStop(0, 'rgba(30,24,10,0)');
    vg.addColorStop(1, 'rgba(30,24,10,0.30)');
    g.fillStyle = vg;
    g.fillRect(0, 0, W, H);

    // 2) 영수증 내용은 투명 레이어에 그렸다가 살짝 흐리게 합성(휴대폰 사진 느낌)
    var ink = document.createElement('canvas');
    ink.width = W; ink.height = H;
    var k = ink.getContext('2d');
    k.strokeStyle = LINE; k.lineWidth = 2; k.strokeRect(28, 28, W - 56, H - 56);
    k.strokeStyle = 'rgba(110,105,87,0.55)'; k.lineWidth = 1.5; k.strokeRect(38, 38, W - 76, H - 76);

    k.textAlign = 'center'; k.fillStyle = INK;
    k.font = '800 34px ' + FONT;
    k.fillText('진료비 계산서 · 영수증', W / 2, 100);
    k.font = '700 25px ' + FONT;
    k.fillText('다솔내과의원', W / 2, 146);
    k.fillStyle = INK_SOFT; k.font = '500 16px ' + FONT;
    k.fillText('경상남도 거창군 (예시) · 사업자번호 000-00-00000', W / 2, 174);

    k.textAlign = 'left'; k.fillStyle = INK; k.font = '700 19px ' + FONT;
    k.fillText('환자 성명', 66, 232);
    k.fillText(state.fields.name || '홍길동', 168, 232);
    k.textAlign = 'right';
    k.fillText('진료일 ' + (/^\d{4}-\d{2}-\d{2}$/.test(state.fields.accidentDate || '') ? state.fields.accidentDate : isoToday()), W - 66, 232);
    k.textAlign = 'left'; k.fillStyle = INK_SOFT; k.font = '500 16px ' + FONT;
    k.fillText('영수증번호 2026-00123', 66, 260);

    k.strokeStyle = LINE; k.lineWidth = 1.5;
    k.beginPath(); k.moveTo(62, 280); k.lineTo(W - 62, 280); k.stroke();

    var rows = [
      ['진찰료', '18,000원'],
      ['검사료', '52,000원'],
      ['투약료', '22,000원'],
      ['처치료', '36,000원']
    ];
    k.font = '600 20px ' + FONT;
    var ry = 326;
    rows.forEach(function(r){
      k.fillStyle = INK_SOFT;
      k.textAlign = 'left';
      k.fillText(r[0], 78, ry);
      k.fillStyle = INK;
      k.textAlign = 'right';
      k.fillText(r[1], W - 78, ry);
      ry += 52;
    });

    k.strokeStyle = LINE;
    k.beginPath(); k.moveTo(62, ry - 20); k.lineTo(W - 62, ry - 20); k.stroke();

    k.fillStyle = 'rgba(92,88,74,.16)';
    k.fillRect(52, ry, W - 104, 112);
    k.fillStyle = INK; k.font = '800 23px ' + FONT;
    k.textAlign = 'left';
    k.fillText('진료비 총액', 78, ry + 44);
    k.textAlign = 'right';
    k.fillText('128,000원', W - 78, ry + 44);
    k.font = '700 21px ' + FONT;
    k.textAlign = 'left';
    k.fillText('본인부담금 (환급 신청액)', 78, ry + 86);
    k.textAlign = 'right';
    k.fillText('42,000원', W - 78, ry + 86);

    k.save();
    k.translate(W / 2, 690);
    k.rotate(-0.16);
    k.fillStyle = 'rgba(70,66,54,0.30)';
    k.font = '800 64px ' + FONT;
    k.textAlign = 'center';
    k.fillText('시안용 샘플', 0, 0);
    k.restore();

    k.fillStyle = INK_SOFT;
    k.font = '600 16px ' + FONT;
    k.textAlign = 'center';
    k.fillText('이 영수증은 화면 체험용으로 만든 가짜 서류입니다.', W / 2, 838);
    k.fillText('실제 보험금 청구에 사용할 수 없습니다.', W / 2, 866);

    if('filter' in g){
      g.filter = 'blur(0.7px)';
      g.globalAlpha = 0.94;
      g.drawImage(ink, 0, 0);
      g.filter = 'none';
      g.globalAlpha = 1;
    } else {
      g.globalAlpha = 0.94;
      g.drawImage(ink, 0, 0);
      g.globalAlpha = 1;
    }

    // 3) 사진 노이즈 — 아주 옅은 점을 섞어 스캔 보정이 거미줄처럼 지워 내는 대상을 만듭니다.
    var nd = g.getImageData(0, 0, W, H);
    var d = nd.data;
    var seed = 20261229;
    for(var i = 0; i < d.length; i += 4){
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      var n = (seed / 0x7fffffff - 0.5) * 16;
      d[i] = Math.max(0, Math.min(255, d[i] + n));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
    }
    g.putImageData(nd, 0, 0);
    return paper;
  }

  function addSampleReceipt(silent){
    state.files = state.files.filter(function(f){ return !f.isSample; });
    var paper = makeSampleReceiptCanvas();
    var origDataUrl = paper.toDataURL('image/jpeg', SCAN_ORIG_Q);
    var enhancedDataUrl = enhanceScanCanvas(paper).toDataURL('image/jpeg', SCAN_ENH_Q);
    var approxBytes = Math.round(origDataUrl.length * 0.75);
    addFile({
      id: 'f' + (++fileSeq),
      name: '샘플_진료비_영수증.jpg',
      size: approxBytes,
      type: 'image/jpeg',
      isImage: true,
      isSample: true,
      isId: false,
      enhanced: true,
      pending: false,
      url: origDataUrl,
      origDataUrl: origDataUrl,
      enhancedDataUrl: enhancedDataUrl,
      dataUrl: origDataUrl
    });
    if(!silent){
      setMsg('msg3', '어둡게 찍힌 샘플 진료비 영수증을 첨부했습니다(시안용 가짜 영수증 · ✨ 선명 보정 ON 기본). 카드의 버튼으로 원본과 바로 비교해 보세요.', 'ok');
    }
  }

  on('btnSample', 'click', function(){ addSampleReceipt(false); });

  on('prev3', 'click', function(){ setStep(2); });
  on('next3', 'click', function(){ if(validateStep(3)) setStep(4); });

  /* ------------------------------------------------------------------ */
  /* 4단계 공통                                                          */
  /* ------------------------------------------------------------------ */
  function renderStep4(){
    renderStep4A();
    renderAttachPreview();
    renderStep4B();
    renderSubmitBox();
  }

  /* 4단계 — 첨부 서류 미리보기 (PDF·요약 이미지에 실제로 들어가는 현재 상태) */
  function renderAttachPreview(){
    var box = $('attachPreview'), list = $('attachPreviewList');
    if(!box || !list) return;
    list.innerHTML = '';
    var emptyNote = $('attachEmptyNote');
    if(state.files.length === 0){ box.hidden = true; if(emptyNote) emptyNote.hidden = false; return; }
    box.hidden = false; if(emptyNote) emptyNote.hidden = true;
    state.files.forEach(function(f){
      var li = document.createElement('li');
      var st = fileScanState(f);
      li.className = 'attach-preview-item';
      li.dataset.fileId = f.id;
      li.dataset.scanState = st;
      var thumb;
      if(f.isImage){
        thumb = '<img src="' + esc(fileScanSrc(f) || '') + '" alt="' + esc(f.name) + ' 미리보기"' +
          (st === 'pending' || st === 'failed' ? '' : ' data-scan-thumb="' + esc(f.id) + '" title="눌러서 원본 ↔ 선명 보정 전환"') + '>';
      } else {
        thumb = '<span class="attach-preview-pdf">PDF</span>';
      }
      var badge, action = '';
      if(st === 'on') badge = '<span class="scan-badge on">✨ 선명 보정 ON</span>';
      else if(st === 'pending') badge = '<span class="scan-badge">선명 보정 준비 중…</span>';
      else if(st === 'failed') badge = '<span class="scan-badge">원본 유지</span>';
      else if(f.isImage) badge = '<span class="scan-badge">원본 유지</span>';
      else badge = '<span class="scan-badge">PDF 원본</span>';
      if(f.isImage){
        var on = st === 'on';
        var label = st === 'pending' ? '보정 중…' : (on ? '✨ 선명 보정 ON' : '원본');
        var aria = st === 'pending' ? '선명 보정 준비 중' : (on ? f.name + ' 선명 보정 끄고 원본으로 보기' : f.name + ' 선명 보정 켜기');
        action = '<button type="button" class="file-scan' + (on ? ' on' : '') + '" data-scan="' + esc(f.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + esc(aria) + '"' +
          (st === 'pending' || st === 'failed' ? ' disabled' : '') + ' title="눌러서 원본 ↔ 선명 보정 전환">' + label + '</button>';
      }
      li.innerHTML = thumb +
        '<div class="attach-preview-meta"><strong>' + esc(f.name) + '</strong>' + badge + '</div>' +
        (action ? '<div class="attach-preview-acts">' + action + '</div>' : '');
      list.appendChild(li);
    });
    list.querySelectorAll('[data-scan]').forEach(function(btn){
      btn.addEventListener('click', function(){ toggleFileScan(btn.dataset.scan); });
    });
    list.querySelectorAll('[data-scan-thumb]').forEach(function(img){
      img.addEventListener('click', function(){ toggleFileScan(img.dataset.scanThumb); });
    });
  }

  /* ------------------------------------------------------------------ */
  /* 4단계 — 보험사별 공식 청구서 PDF + 지사 담당 설계사에게 바로 접수    */
  /* ------------------------------------------------------------------ */
  function submitSig(){ return pdfStateSignature() + '|' + (state.agentKey || ''); }

  function renderSubmitBox(){
    var form = $('claimSubmitForm'), doneBox = $('claimSubmitDone');
    if(!form || !doneBox) return;
    var done = !!state.submittedSig && state.submittedSig === submitSig() && state.submittedItem;
    form.hidden = done;
    doneBox.hidden = !done;
    if(done){
      var it = state.submittedItem;
      $('claimSubmitDoneTitle').textContent = '접수가 완료되었습니다. 담당 설계사 확인 후 진행됩니다.';
      var itCt = claimTypeParts(it.claim_type || claimTypeStored());
      var rows = [];
      rows.push('접수 담당: ' + esc(it.agent_name || agentLabel(state.agentKey)));
      rows.push('청구 유형: ' + esc(itCt.base || '-'));
      rows.push('청구 담보: ' + esc(itCt.cov === '선택없음' ? '선택 없음' : (itCt.cov || coverageStored())));
      rows.push('접수 구분: ' + esc((itCt.additional ? '동일사고 추가접수' : '최초 청구') + (itCt.med ? ' · 의료급여 수급권자 예' : '') + (itCt.otherIns ? ' · 다른 보험사 계약 있음' : '')));
      rows.push('보험사: ' + esc(it.insurer_names || '-'));
      if(it.files && it.files.length > 1){
        rows.push('보낸 파일: 보험사별 공식 청구서 PDF ' + it.files.length + '개 (총 ' + (it.pages || 0) + '쪽)');
        rows.push(it.files.map(function(f){ return esc(f.insurer) + ' ' + (f.pages ? f.pages + '쪽' : ''); }).join(' · '));
      } else {
        rows.push('보낸 파일: ' + esc(it.pdf_name || '-') + (it.pdf_size ? ' (' + esc(fmtSize(it.pdf_size)) + ')' : ''));
      }
      if(it.created_at) rows.push('접수 시각: ' + esc(fmtKst(it.created_at)));
      if(it.id) rows.push('접수번호: ' + esc(String(it.id).slice(0, 8).toUpperCase()));
      $('claimSubmitDoneDesc').innerHTML = rows.join('<br>');
      return;
    }
    updateSubmitTarget();
    var sel = selectedInsurers();
    $('claimSubmitInsurers').textContent = sel.length ? sel.map(function(i){ return i.name; }).join(', ') : '-';
    $('claimSubmitType').textContent = claimTypeText();
    if($('claimSubmitCov')) $('claimSubmitCov').textContent = coverageText();
    if($('claimSubmitKind')) $('claimSubmitKind').textContent = claimFlagsText();
    $('claimSubmitFile').textContent = sel.length
      ? '보험사별 공식 청구서 PDF ' + sel.length + '개 (각 ' + (state.files.length ? '공식 양식 + 첨부 ' + state.files.length + '건' : '공식 양식') + ' · 총 ' + totalPages() + '쪽)'
      : '-';
    var cb = $('claimSubmitConsent');
    if(cb){ cb.disabled = !!state.submitting; cb.checked = !!state.submitConsent; }
    var btn = $('btnSubmitClaim');
    if(btn && !state.submitting){ btn.disabled = false; btn.textContent = '지사 담당 설계사에게 접수하기'; }
  }

  on('claimSubmitConsent', 'change', function(){
    state.submitConsent = this.checked;
    clearMsg('submitStatus');
  });

  /* 선택한 보험사마다 공식 청구서 PDF 를 하나씩 만들어 접수·저장에 씁니다 */
  async function buildSubmissionFiles(){
    var sel = selectedInsurers();
    if(!sel.length) throw new Error('접수할 보험사를 먼저 선택해 주세요.');
    var out = [];
    for(var i = 0; i < sel.length; i++){
      var ins = sel[i];
      var c = await buildInsurerPdf(ins.id, false);
      if(!c || !c.built || !c.blob) throw new Error(ins.name + ' 공식 청구서 PDF를 만들지 못했습니다.');
      out.push({ insurer: ins.name, insurerId: ins.id, blob: c.blob, fileName: c.built.fileName, pageCount: c.built.pageCount });
    }
    return out;
  }

  async function submitClaimToBranch(){
    if(state.submitting) return;
    clearMsg('submitStatus');
    if(!state.submitConsent){
      setMsg('submitStatus', '접수하려면 아래 [필수] 개인(신용)정보·첨부서류 전송·보관 동의에 체크해 주세요.', 'err');
      var cb = $('claimSubmitConsent');
      if(cb) cb.focus();
      return;
    }
    var sel = selectedInsurers();
    if(sel.length === 0){
      setMsg('submitStatus', '접수할 보험사를 먼저 선택해 주세요.', 'err');
      return;
    }
    var a = agentByKey(state.agentKey);
    var claimType = claimTypeStored();
    var btn = $('btnSubmitClaim');
    state.submitting = true;
    if(btn){ btn.disabled = true; btn.textContent = '접수 중…'; }
    var cb2 = $('claimSubmitConsent'); if(cb2) cb2.disabled = true;
    setMsg('submitStatus', '보험사별 공식 청구서 PDF ' + sel.length + '개를 만들고 담당 설계사에게 전송하는 중입니다…', 'info');
    try {
      var files = await buildSubmissionFiles();
      var totalSize = files.reduce(function(n, f){ return n + (f.blob.size || 0); }, 0);
      var totalPgs = files.reduce(function(n, f){ return n + (f.pageCount || 0); }, 0);
      var item = await DB.createClaimSubmission({
        agent_key: state.agentKey || '',
        agent_name: a ? a.label : '지정 없음 (지사 공통)',
        applicant_name: state.fields.name,
        insurer_names: sel.map(function(i){ return i.name; }).join(', '),
        claim_type: claimType,
        files: files.map(function(f){ return { insurer: f.insurer, blob: f.blob, pdf_name: f.fileName }; })
      });
      state.submittedItem = {
        id: item && item.id ? item.id : '',
        created_at: (item && item.created_at) || new Date().toISOString(),
        agent_name: a ? a.label : '지정 없음 (지사 공통)',
        insurer_names: sel.map(function(i){ return i.name; }).join(', '),
        claim_type: claimType,
        pdf_name: files.length > 1 ? ('보험사별 공식 청구서 PDF ' + files.length + '개') : files[0].fileName,
        pdf_size: totalSize,
        pages: totalPgs,
        files: files.map(function(f){ return { insurer: f.insurer, name: f.fileName, size: f.blob.size || 0, pages: f.pageCount || 0 }; })
      };
      state.submittedSig = submitSig();
      state.submitConsent = false;
      state.submitting = false;
      clearMsg('submitStatus');
      if(btn){ btn.disabled = false; btn.textContent = '지사 담당 설계사에게 접수하기'; }
      if(cb2) cb2.disabled = false;
      renderSubmitBox();
      toast('접수가 완료되었습니다. 담당 설계사 확인 후 진행됩니다.');
      return;
    } catch(err){
      console.error('[claim] 접수 실패', err);
      var kind = (window.DB && DB.claimErrorKind) ? DB.claimErrorKind(err) : ((err && err.claimKind) || '');
      if(kind === 'not_configured'){
        setMsg('submitStatus', '아직 접수 저장소(DB) 연결 설정 전이라 바로 접수는 어려워요. 위 [보험사별 PDF 저장] 또는 [카톡·공유로 PDF 보내기]로 담당 설계사에게 보내 주세요.', 'info');
      } else if(kind === 'demo_storage'){
        setMsg('submitStatus', '이 브라우저에 파일을 저장하지 못해 접수하지 못했습니다. [보험사별 PDF 저장] 또는 [카톡·공유로 PDF 보내기]를 이용해 주세요.', 'err');
      } else {
        setMsg('submitStatus', '접수하지 못했습니다. ' + ((err && err.message) ? err.message + ' ' : '') + '[보험사별 PDF 저장]·[카톡·공유로 PDF 보내기]로 담당 설계사에게 보내 주세요.', 'err');
      }
    } finally {
      state.submitting = false;
      if(btn){ btn.disabled = false; btn.textContent = '지사 담당 설계사에게 접수하기'; }
      var cb3 = $('claimSubmitConsent'); if(cb3) cb3.disabled = false;
    }
  }
  on('btnSubmitClaim', 'click', function(){ submitClaimToBranch(); });

  function renderStep4A(){
    var sel = selectedInsurers();
    $('sumLine').textContent = '보험사 ' + sel.length + '곳 · 공식 청구서 PDF ' + sel.length + '개 · 첨부 서류 ' + state.files.length + '건';

    var hasSig = state.signature === true;
    var sigUrl = hasSig ? sigCanvas.toDataURL('image/png') : '';
    var benSigUrl = hasBeneficiarySig() ? benSigCanvas.toDataURL('image/png') : '';
    var docsText = state.files.length ? state.files.map(function(f){ return f.name; }).join(', ') : '없음';
    var f = state.fields;
    var extraRows = '';
    if(state.minor){
      extraRows += '<dt>법정대리인</dt><dd>' + esc(orDash(f.legalRepName)) + ' (' + esc(f.legalRelation || '부') + ')</dd>';
    }
    if(state.partiesDifferent){
      extraRows += '<dt>보험계약자</dt><dd>' + esc(orDash(f.contractorName)) + '</dd>';
      extraRows += '<dt>수익자</dt><dd>' + esc(orDash(f.beneficiaryName)) + '</dd>';
      extraRows += '<dt>예금주</dt><dd>' + esc(holderDisplayName()) + '</dd>';
    }
    var sigLabelText = state.minor ? '법정대리인 자필 서명' : '자필 서명';
    var sigBlankHtml = '<span class="sig-blank">서명 없음 · 인쇄 후 직접 서명</span>';
    var benSigBlockHtml = beneficiarySigRequired()
      ? '<div class="sheet-sig sheet-sig-ben"><span class="lbl">보험수익자 자필 서명</span>' + (hasBeneficiarySig() ? '<img src="' + benSigUrl + '" alt="보험수익자 자필 서명">' : sigBlankHtml) + '</div>'
      : '';
    var stack = $('previewStack');
    stack.innerHTML = '';
    sel.forEach(function(ins, idx){
      var art = document.createElement('article');
      art.className = 'sheet';
      art.dataset.ins = ins.id;
      art.innerHTML =
        '<div class="sheet-head">' +
          '<span class="sheet-no">' + (idx + 1) + '</span>' +
          '<strong>' + esc(ins.name) + '</strong>' +
          '<span class="fax-chip">' + ((ins.noFax || ins.variableFax) ? '' : '팩스 ') + esc(faxLabel(ins)) + '</span>' +
        '</div>' +
        '<p class="sheet-title">보험금 청구서 · ' + esc(ins.name) + ' 공식 양식 PDF (' + esc(String(pagesPerInsurer(ins))) + '쪽)</p>' +
        '<dl>' +
          '<dt>청구 유형</dt><dd>' + esc(claimTypeText()) + '</dd>' +
          '<dt>청구 담보</dt><dd>' + esc(coverageText()) + '</dd>' +
          '<dt>접수 구분</dt><dd>' + esc(claimFlagsText()) + '</dd>' +
          (state.idType ? '<dt>신원확인증</dt><dd>' + esc(idTypeSummary()) + '</dd>' : '') +
          '<dt>신청인</dt><dd>' + esc(state.fields.name) + ' (' + esc(state.fields.birth) + '-*******)</dd>' +
          extraRows +
          '<dt>연락처</dt><dd>' + esc(state.fields.phone) + '</dd>' +
          '<dt>환급 계좌</dt><dd>' + esc(bankAccountLine()) + '</dd>' +
          '<dt>사고일</dt><dd>' + esc(orDash(fmtDateDot(state.fields.accidentDate))) + '</dd>' +
          '<dt>사고장소</dt><dd>' + esc(orDash(state.fields.accidentPlace)) + '</dd>' +
          '<dt>사고 경위</dt><dd>' + esc(orDash(state.fields.accidentDesc)) + '</dd>' +
          '<dt>병원명</dt><dd>' + esc(orDash(state.fields.hospital)) + '</dd>' +
          '<dt>진단명</dt><dd>' + esc(orDash(state.fields.diagnosis)) + '</dd>' +
        '</dl>' +
        '<div class="sheet-sig">' +
          '<span class="lbl">' + sigLabelText + '</span>' +
          (hasSig ? '<img src="' + sigUrl + '" alt="자필 서명">' : sigBlankHtml) +
        '</div>' +
        benSigBlockHtml +
        '<p class="sheet-foot">공식 청구서·동의서 ' + esc(String(ins.formPages)) + '쪽 + 첨부 ' + state.files.length + '건 = 총 ' + esc(String(pagesPerInsurer(ins))) + '쪽 · 첨부: ' + esc(docsText) + ' · 작성일 ' + esc(signDateText()) + '</p>';
      stack.appendChild(art);
    });
    syncOfficialPdfUi(sel);
  }

  function renderStep4B(){
    var sel = selectedInsurers();
    var n = sel.length;
    var pages = totalPages();
    var cost = pages * COST_PER_PAGE;
    $('costTotal').textContent = cost.toLocaleString('ko-KR') + '원';
    $('costCalc').textContent = n > 0 ? '총 ' + pages + '장 × 50원' : '보험사 선택 필요';
    $('costNote').textContent = n > 0
      ? '1장당 약 50원 · 페이지 수 기준 (예: 10장 약 500원) · 보험사 ' + n + '곳 공식 청구서·동의서 ' + (pages - n * state.files.length) + '장 + 첨부 ' + n + '곳 × ' + state.files.length + '장 = 총 ' + pages + '장'
      : '1장당 약 50원 · 페이지 수 기준 (예: 10장 약 500원). 보험사별 공식 청구서·동의서 쪽수 + 첨부 서류 장수로 계산합니다.';

    var list = $('sendList');
    list.innerHTML = '';
    sel.forEach(function(ins){
      var st = sendStatus[ins.id] || { status:'idle', text:'발송 대기' };
      var each = pagesPerInsurer(ins);
      var li = document.createElement('li');
      li.className = 'send-row';
      li.dataset.id = ins.id;
      li.innerHTML =
        '<div class="send-main"><strong>' + esc(ins.name) + '</strong>' +
        '<span class="send-fax">' + ((ins.noFax || ins.variableFax) ? '' : '팩스 ') + esc(faxLabel(ins)) + ' · ' + each + '장 (청구서 ' + ins.formPages + ' + 첨부 ' + state.files.length + ')</span></div>' +
        '<span class="send-pill" data-status="' + esc(st.status) + '">' + esc(st.text) + '</span>';
      list.appendChild(li);
    });

    var cb = $('consentBox');
    cb.checked = !!state.consent;
    cb.disabled = !!state.sending;
    updateSendButton();
  }

  function updateSendRow(id){
    var row = qs('.send-row[data-id="' + id + '"]');
    if(!row) return;
    var st = sendStatus[id] || { status:'idle', text:'발송 대기' };
    var pill = row.querySelector('.send-pill');
    if(pill){
      pill.dataset.status = st.status;
      pill.textContent = st.text;
    }
  }

  function updateSendButton(){
    var btn = $('btnSendFax');
    if(state.sending){
      btn.disabled = true;
      btn.classList.remove('locked');
      btn.removeAttribute('data-locked');
      btn.textContent = '발송 중…';
      return;
    }
    btn.disabled = false;
    var sel = selectedInsurers();
    var doneAll = sel.length > 0 && sel.every(function(i){
      return (sendStatus[i.id] || {}).status === 'done';
    });
    btn.textContent = doneAll ? '발송 완료 · 다시 시연하기' : '보험사 팩스 바로 보내기';
    if(!state.consent && !doneAll){
      btn.classList.add('locked');
      btn.setAttribute('data-locked', 'true');
    } else {
      btn.classList.remove('locked');
      btn.removeAttribute('data-locked');
    }
  }

  /* ------------------------------------------------------------------ */
  /* PDF 저장(무료) : PNG 저장 + 전달                                            */
  /* ------------------------------------------------------------------ */
  function loadImage(src){
    return new Promise(function(resolve){
      if(!src){ resolve(null); return; }
      var im = new Image();
      im.onload = function(){ resolve(im); };
      im.onerror = function(){ resolve(null); };
      im.src = src;
    });
  }

  function roundRectPath(g, x, y, w, h, r){
    g.beginPath();
    g.moveTo(x + r, y);
    g.lineTo(x + w - r, y);
    g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r);
    g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h);
    g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r);
    g.quadraticCurveTo(x, y, x + r, y);
    g.closePath();
  }

  function wrapLines(g, text, x, y, maxW, lineH){
    var words = String(text).split(' ');
    var line = '';
    var cy = y;
    for(var i = 0; i < words.length; i++){
      var test = line ? line + ' ' + words[i] : words[i];
      if(g.measureText(test).width > maxW && line){
        g.fillText(line, x, cy);
        cy += lineH;
        line = words[i];
      } else {
        line = test;
      }
    }
    if(line){ g.fillText(line, x, cy); cy += lineH; }
    return cy;
  }

  function truncate(s, n){
    s = String(s || '');
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  }

  function paintSummary(g, canvasH, sigImg, receiptImg, benSigImg){
    var FONT = '"Pretendard", "Noto Sans CJK KR", "Noto Sans KR", sans-serif';
    var W = 1080, PAD = 72, CW = W - 2 * PAD;
    var sel = selectedInsurers();
    var typeLabels = selectedClaimTypeList().map(function(t){ return t.label; }).join(' · ');

    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, W, canvasH || 3600);
    g.fillStyle = '#1b4fd8';
    g.fillRect(0, 0, W, 14);

    g.textAlign = 'left';
    var y = 76;
    g.fillStyle = '#1740a8';
    g.font = '800 22px ' + FONT;
    g.fillText('간편 보험금 청구 · 체험용 시안', PAD, y + 20);
    y += 40;
    g.fillStyle = '#0f2a52';
    g.font = '800 46px ' + FONT;
    g.fillText('보험금 청구서 합본', PAD, y + 46);
    y += 64;
    g.fillStyle = '#5b687c';
    g.font = '500 21px ' + FONT;
    g.fillText('실제 보험사 제출용 문서가 아닌 화면 체험용 요약 이미지입니다.', PAD, y + 22);
    y += 46;

    g.strokeStyle = '#cbd5e1';
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(PAD, y + 10); g.lineTo(PAD + CW, y + 10); g.stroke();
    y += 38;

    // 신청 정보 박스
    var infoRows = [
      ['청구 유형', claimTypeSummary()],
      ['청구 담보', coverageText()],
      ['접수 구분', claimFlagsText()],
      ['신청인', (state.fields.name || '-') + ' (' + (state.fields.birth || '-') + '-*******)'],
      ['연락처', state.fields.phone || '-'],
      ['환급 계좌', bankAccountLine()]
    ];
    if(state.idType) infoRows.push(['신원확인증', idTypeSummary()]);
    if(state.minor){
      infoRows.push(['법정대리인', orDash(state.fields.legalRepName) + ' (' + (state.fields.legalRelation || '부') + ')']);
    }
    if(state.partiesDifferent){
      infoRows.push(['보험계약자', orDash(state.fields.contractorName)]);
      infoRows.push(['수익자', orDash(state.fields.beneficiaryName)]);
      infoRows.push(['예금주', orDash(holderDisplayName())]);
    }
    infoRows = infoRows.concat([
      ['사고일', fmtDateDot(state.fields.accidentDate) || '-'],
      ['사고장소', orDash(state.fields.accidentPlace)],
      ['사고 경위', orDash(state.fields.accidentDesc)],
      ['병원명', orDash(state.fields.hospital)],
      ['진단명', orDash(state.fields.diagnosis)],
      ['작성일', signDateText()]
    ]);
    function fitFill(text, x, ty, maxW, base, min, weight){
      var sz = base;
      g.font = weight + ' ' + sz + 'px ' + FONT;
      while(sz > min && g.measureText(text).width > maxW){ sz -= 1; g.font = weight + ' ' + sz + 'px ' + FONT; }
      if(g.measureText(text).width > maxW){
        var tw = g.measureText(text).width;
        var n = Math.max(4, Math.floor(text.length * maxW / tw) - 1);
        text = text.slice(0, n) + '…';
      }
      g.fillText(text, x, ty);
    }
    var boxH = 24 + infoRows.length * 44 + 16;
    roundRectPath(g, PAD, y, CW, boxH, 16);
    g.fillStyle = '#f7f9fc'; g.fill();
    g.strokeStyle = '#dde3ec'; g.lineWidth = 2; g.stroke();
    var iy = y + 22;
    infoRows.forEach(function(r){
      g.fillStyle = '#5b687c';
      g.font = '600 22px ' + FONT;
      g.fillText(r[0], PAD + 26, iy + 24);
      g.fillStyle = '#14213a';
      fitFill(r[1], PAD + 190, iy + 24, CW - 190 - 26, 23, 14, '700');
      iy += 44;
    });
    y += boxH + 40;

    // 보험사별 요약
    g.fillStyle = '#0f2a52';
    g.font = '800 28px ' + FONT;
    g.fillText('보험사별 청구서 요약 (' + sel.length + '곳)', PAD, y + 26);
    y += 52;
    sel.forEach(function(ins, i){
      var bh = 112;
      roundRectPath(g, PAD, y, CW, bh, 14);
      g.fillStyle = '#ffffff'; g.fill();
      g.strokeStyle = '#cbd5e1'; g.lineWidth = 2; g.stroke();

      g.fillStyle = '#14213a';
      g.beginPath(); g.arc(PAD + 42, y + 38, 18, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffffff';
      g.font = '800 20px ' + FONT;
      g.textAlign = 'center';
      g.fillText(String(i + 1), PAD + 42, y + 45);

      g.textAlign = 'left';
      g.fillStyle = '#0f2a52';
      g.font = '800 28px ' + FONT;
      g.fillText(ins.name, PAD + 76, y + 46);
      g.fillStyle = '#5b687c';
      g.font = '600 20px ' + FONT;
      g.fillText('보험금 청구서 1장 · ' + typeLabels + (ins.variableFax ? ' · 1회용 팩스' : ''), PAD + 76, y + 82);

      g.textAlign = 'right';
      g.fillStyle = '#1740a8';
      g.font = '800 24px ' + FONT;
      g.fillText((ins.variableFax ? '1회용 팩스 ' : '팩스 ') + truncate(faxLabel(ins), 18), PAD + CW - 24, y + 54);
      g.textAlign = 'left';

      y += bh + 12;
    });
    y += 22;

    // 자필 서명 (선택 — 없으면 빈칸 안내)
    g.fillStyle = '#0f2a52';
    g.font = '800 27px ' + FONT;
    g.fillText(state.minor ? '법정대리인 자필 서명' : '자필 서명', PAD, y + 22);
    y += 38;
    if(state.signature && sigImg && sigImg.width){
      var maxW = 520, maxH = 160;
      var sc = Math.min(maxW / sigImg.width, maxH / sigImg.height);
      var sw = sigImg.width * sc, sh = sigImg.height * sc;
      g.strokeStyle = '#e3e9f1';
      g.lineWidth = 2;
      roundRectPath(g, PAD - 8, y - 8, sw + 16, sh + 16, 10);
      g.stroke();
      g.drawImage(sigImg, PAD, y, sw, sh);
      y += Math.max(sh, 150) + 26;
    } else {
      g.strokeStyle = '#cbd5e1';
      g.lineWidth = 2;
      roundRectPath(g, PAD - 8, y - 8, 536, 110, 10);
      g.stroke();
      g.fillStyle = '#5b687c';
      g.font = '600 21px ' + FONT;
      g.textAlign = 'left';
      g.fillText('서명 없음 — 인쇄 후 직접 서명', PAD + 14, y + 58);
      y += 136;
    }

    // 보험수익자 자필 서명 (피보험자와 다른 수익자가 있을 때만 따로 표시)
    if(benSigImg && benSigImg.width && state.beneficiarySignature){
      g.fillStyle = '#0f2a52';
      g.font = '800 27px ' + FONT;
      g.fillText('보험수익자 자필 서명', PAD, y + 22);
      y += 38;
      var bMaxW = 520, bMaxH = 160;
      var bSc = Math.min(bMaxW / benSigImg.width, bMaxH / benSigImg.height);
      var bSw = benSigImg.width * bSc, bSh = benSigImg.height * bSc;
      g.strokeStyle = '#e3e9f1';
      g.lineWidth = 2;
      roundRectPath(g, PAD - 8, y - 8, bSw + 16, bSh + 16, 10);
      g.stroke();
      g.drawImage(benSigImg, PAD, y, bSw, bSh);
      y += Math.max(bSh, 150) + 26;
    }

    // 첨부 서류
    g.fillStyle = '#0f2a52';
    g.font = '800 27px ' + FONT;
    g.fillText('첨부 서류 (' + state.files.length + '건)', PAD, y + 22);
    y += 46;
    var dy = y;
    if(state.files.length === 0){
      g.fillStyle = '#5b687c';
      g.font = '600 21px ' + FONT;
      g.fillText('• 첨부 서류 없음 (누락 서류는 담당 설계사에게 별도 전달)', PAD, dy + 20);
      dy += 34;
    }
    state.files.slice(0, 6).forEach(function(f){
      g.fillStyle = '#14213a';
      g.font = '600 21px ' + FONT;
      g.fillText('• ' + truncate(f.name, 32), PAD, dy + 20);
      dy += 34;
    });
    if(state.files.length > 6){
      g.fillStyle = '#5b687c';
      g.font = '600 21px ' + FONT;
      g.fillText('외 ' + (state.files.length - 6) + '건', PAD, dy + 20);
      dy += 34;
    }
    var rightEdge = y;
    if(receiptImg && receiptImg.width){
      var rw = 200;
      var rh = Math.min(256, rw * receiptImg.height / receiptImg.width);
      g.drawImage(receiptImg, PAD + CW - rw, y - 6, rw, rh);
      g.strokeStyle = '#cbd5e1';
      g.lineWidth = 2;
      g.strokeRect(PAD + CW - rw, y - 6, rw, rh);
      rightEdge = y - 6 + rh;
    }
    y = Math.max(dy, rightEdge) + 30;

    // 안내 문구
    g.strokeStyle = '#cbd5e1';
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(PAD, y); g.lineTo(PAD + CW, y); g.stroke();
    y += 34;
    g.fillStyle = '#5b687c';
    g.font = '600 19px ' + FONT;
    g.textAlign = 'left';
    y = wrapLines(g, '※ 본 문서는 간편 보험금 청구 체험용 시안으로 실제 보험금 청구 효력이 없습니다. 표시된 보험사 팩스번호는 2026년 12월 공개 안내 기준이며, 실제 발송 전 각 보험사 고객센터에서 최신 번호와 접수 금액 한도를 확인하세요.', PAD, y + 6, CW, 30);
    y += 36;

    if(canvasH && canvasH > 0){
      g.strokeStyle = '#d5dbe5';
      g.lineWidth = 2;
      g.strokeRect(26, 26, W - 52, canvasH - 52);
    }
    return y;
  }

  function buildSummaryCanvas(sigImg, receiptImg, benSigImg){
    var scratch = document.createElement('canvas');
    scratch.width = 1080; scratch.height = 3600;
    var needH = paintSummary(scratch.getContext('2d'), 0, sigImg, receiptImg, benSigImg);

    var out = document.createElement('canvas');
    out.width = 1080;
    out.height = Math.ceil(needH + 60);
    paintSummary(out.getContext('2d'), out.height, sigImg, receiptImg, benSigImg);
    return out;
  }

  async function buildSummaryBlob(){
    var sigImg = await loadImage(sigCanvas.toDataURL('image/png'));
    var benSigImg = hasBeneficiarySig() ? await loadImage(benSigCanvas.toDataURL('image/png')) : null;
    var receiptImg = null;
    var imgFile = state.files.find(function(f){ return f.isImage && (f.enhancedDataUrl || f.origDataUrl || f.url); });
    if(imgFile){ receiptImg = await loadImage(fileScanSrc(imgFile)); }
    var c = buildSummaryCanvas(sigImg, receiptImg, benSigImg);
    return await new Promise(function(resolve, reject){
      c.toBlob(function(blob){
        if(blob) resolve(blob);
        else reject(new Error('이미지 생성 실패'));
      }, 'image/png');
    });
  }

  /* ------------------------------------------------------------------ */
  /* 보험사별 공식 청구서 PDF — 설계사데이 34개사 양식 + 자필 서명 + 첨부 합본 */
  /* ------------------------------------------------------------------ */
  var pdfGen = 0;
  var pdfCache = {};           // insId -> { sig, built, blob, url, error }
  var pdfJobs = {};            // insId -> { sig, promise }
  var pdfPreviewKey = '';

  function isoToday(){
    var d = new Date();
    function p(n){ return n < 10 ? '0' + n : '' + n; }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function hashStr(s, full){
    s = String(s || '');
    var h = 5381;
    var step = full ? 1 : 5;
    for(var i = 0; i < s.length; i += step){ h = ((h << 5) + h) ^ s.charCodeAt(i); }
    return (h >>> 0).toString(36) + ':' + s.length;
  }
  function pdfStateSignature(){
    var f = state.fields;
    var sig = '', benSig = '';
    try { sig = sigCanvas.toDataURL('image/png'); } catch(e) { sig = ''; }
    try { benSig = hasBeneficiarySig() ? benSigCanvas.toDataURL('image/png') : ''; } catch(e) { benSig = ''; }
    return hashStr(JSON.stringify([
      selectedClaimTypeList().map(function(t){ return t.id; }).join('+'), f.name, f.birth, f.rrnBack, f.phone, f.bank, f.account,
      f.accidentDate, f.accidentPlace, f.accidentDesc, f.hospital, f.diagnosis,
      state.minor, f.legalRepName, f.legalRelation,
      state.partiesDifferent, f.contractorName, f.contractorBirth, f.contractorRrnBack, f.beneficiaryName, f.holderName,
      state.coverages.join('+'), state.additional, state.med, state.otherIns,
      f.holderRrnFront, f.holderRrnBack, signDateVal(),
      state.idType, state.idIssueDate, state.idLicenseNo, state.idLicenseSerial,
      state.consentReq, state.consentOpt,
      state.files.map(function(x){ return [x.id, x.name, x.size, x.enhanced ? 1 : 0, x.enhancedDataUrl ? 1 : 0]; }),
      isoToday(), hashStr(sig), state.beneficiarySignature, hashStr(benSig)
    ]), true);
  }

  function bytesToDataUrl(bytes){
    var bin = '';
    for(var i = 0; i < bytes.length; i += 0x8000){
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return 'data:image/png;base64,' + btoa(bin);
  }

  function renderOfficialPdfPreview(bytes){
    var wrap = $('pdfPreview');
    wrap.hidden = false;
    try {
      if(!window.pdfjsLib) return;
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
      var task = window.pdfjsLib.getDocument({ data: bytes.slice(0), cMapUrl: 'vendor/cmaps/', cMapPacked: true });
      task.promise.then(function(doc){
        return doc.getPage(1).then(function(page){
          var base = page.getViewport({ scale: 1 });
          var parent = $('pdfPreviewCanvas').parentElement;
          var cssW = Math.max(220, Math.min(360, (parent && parent.clientWidth ? parent.clientWidth - 22 : 320)));
          var dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
          var vp = page.getViewport({ scale: (cssW * dpr) / base.width });
          var c = $('pdfPreviewCanvas');
          c.width = Math.round(vp.width);
          c.height = Math.round(vp.height);
          return page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise.then(function(){
            try { doc.destroy(); } catch(e) {}
          });
        });
      }).catch(function(){
        /* 미리보기 렌더가 안 되면 목록 문구만 남깁니다 */
      });
    } catch(e) {}
  }

  function revokePdfEntry(insId){
    var c = pdfCache[insId];
    if(c && c.url){ try { URL.revokeObjectURL(c.url); } catch(e) {} }
    delete pdfCache[insId];
  }
  function clearPdfCache(){
    Object.keys(pdfCache).forEach(function(k){ revokePdfEntry(k); });
    pdfCache = {}; pdfJobs = {}; pdfPreviewKey = '';
    pdfGen++;
  }

  /* 선택한 보험사 1곳의 공식 청구서 PDF 를 만듭니다(같은 입력이면 캐시 재사용) */
  async function buildInsurerPdf(insId, force){
    if(!window.ClaimPDF) throw new Error('공식 청구서 PDF 모듈을 불러오지 못했습니다.');
    var sig = pdfStateSignature();
    var c = pdfCache[insId];
    if(!force && c && c.sig === sig && c.built) return c;
    var job = pdfJobs[insId];
    if(!force && job && job.sig === sig) return job.promise;
    var promise = (async function(){
      try{
        /* 자필 서명은 선택 — 그리지 않았으면 null로 넘겨 PDF 서명 칸을 빈칸으로 둡니다(출력 후 직접 서명). */
        var sigBytes = state.signature ? await window.ClaimPDF.trimmedSignaturePng(sigCanvas) : null;
        var benUrl = '';
        if(hasBeneficiarySig()){
          var benBytes = await window.ClaimPDF.trimmedSignaturePng(benSigCanvas);
          if(benBytes) benUrl = bytesToDataUrl(benBytes);
        }
        var f = state.fields;
        var res = await window.ClaimPDF.build(insId, {
          name: f.name, birth: f.birth, rrnBack: f.rrnBack, phone: f.phone, bank: f.bank, account: f.account,
          accidentDate: f.accidentDate, accidentPlace: f.accidentPlace, accidentDesc: f.accidentDesc,
          hospital: f.hospital, diagnosis: f.diagnosis, claimType: state.claimType,
          claimTypes: selectedClaimTypeList().map(function(t){ return t.id; }),
          minor: state.minor, legalRepName: f.legalRepName, legalRelation: f.legalRelation,
          partiesDifferent: state.partiesDifferent, contractorName: f.contractorName, contractorBirth: f.contractorBirth,
          contractorRrnBack: f.contractorRrnBack, beneficiaryName: f.beneficiaryName, holderName: f.holderName,
          signPngBytes: sigBytes, signatureDataUrl: sigBytes ? bytesToDataUrl(sigBytes) : '', beneficiarySignatureDataUrl: benUrl,
          signDate: signDateVal(),
          /* ── 설계사데이 접목 항목(모두 선택 — 기본값은 기존 동작과 같음) ── */
          coverages: state.coverages.slice(),
          additional: !!state.additional,
          med: !!state.med,
          otherIns: !!state.otherIns,
          holderRrn: digits(f.holderRrnFront) + digits(f.holderRrnBack),
          idType: state.idType || '',
          idIssueDate: state.idIssueDate || '',
          idLicenseNo: state.idLicenseNo || '',
          idLicenseSerial: state.idLicenseSerial || '',
          consentReq: state.consentReq !== false,
          consentOpt: state.consentOpt !== false,
          attachments: state.files.map(function(ff){
            /* 현재 선택 상태(✨ 선명 보정 ON/OFF)를 PDF에 넣습니다 */
            return { name: ff.name, type: ff.type, rawFile: ff.rawFile, url: ff.url, dataUrl: ff.isImage ? filePdfDataUrl(ff) : (ff.dataUrl || '') };
          })
        });
        if(pdfStateSignature() !== sig) return null;
        var blob = new Blob([res.bytes], { type: 'application/pdf' });
        revokePdfEntry(insId);
        var url = URL.createObjectURL(blob);
        var entry = { sig: sig, built: res, blob: blob, url: url, error: '' };
        pdfCache[insId] = entry;
        return entry;
      }catch(err){
        if(pdfStateSignature() === sig){
          revokePdfEntry(insId);
          pdfCache[insId] = { sig: sig, built: null, blob: null, url: '', error: (err && err.message) || String(err) };
        }
        throw err;
      }
    })();
    pdfJobs[insId] = { sig: sig, promise: promise };
    function clearJob(){ if(pdfJobs[insId] && pdfJobs[insId].promise === promise) delete pdfJobs[insId]; }
    promise.then(clearJob, clearJob);
    return promise;
  }

  function renderPdfList(){
    var host = $('officialPdfList');
    if(!host) return;
    var sel = selectedInsurers();
    var sig = pdfStateSignature();
    host.innerHTML = '';
    sel.forEach(function(ins){
      var c = pdfCache[ins.id];
      var ready = !!(c && c.sig === sig && c.built);
      var err = (c && c.sig === sig && c.error) ? c.error : '';
      var li = document.createElement('li');
      li.className = 'pdf-row' + (ready ? ' ready' : (err ? ' err' : ''));
      li.dataset.ins = ins.id;
      var meta, sub;
      if(ready){
        meta = '공식 청구서·동의서 ' + c.built.formPages + '쪽' + (c.built.attachPages ? ' + 첨부 ' + c.built.attachPages + '쪽' : '') + ' = 총 ' + c.built.pageCount + '쪽';
        sub = c.built.fileName;
      } else if(err){
        meta = '만들지 못했습니다 — ' + err;
        sub = ins.title || (ins.name + ' 공식 청구서');
      } else {
        meta = 'PDF 만드는 중…';
        sub = ins.title || (ins.name + ' 공식 청구서');
      }
      li.innerHTML =
        '<div class="pdf-row-main">' +
          '<strong>' + esc(ins.name) + ' 공식 보험금 청구서</strong>' +
          '<span class="pdf-row-meta">' + esc(meta) + '</span>' +
          '<span class="pdf-row-file">' + esc(sub) + '</span>' +
        '</div>' +
        '<button type="button" class="btn btn-primary btn-small pdf-save-btn" data-save-pdf="' + esc(ins.id) + '"' + (ready ? '' : ' disabled') + '>📄 ' + esc(ins.name) + ' PDF 저장</button>';
      host.appendChild(li);
    });
    var allReady = sel.length > 0 && sel.every(function(ins){ var c = pdfCache[ins.id]; return !!(c && c.sig === sig && c.built); });
    var allBtn = $('btnSaveAllPdf');
    if(allBtn){
      allBtn.disabled = !allReady || !!saveAllPdfs.busy;
      allBtn.textContent = '⬇️ 회사별 따로 저장 (' + sel.length + '개 PDF)';
    }
    var mergedBtn = $('btnSaveMergedPdf');
    if(mergedBtn){
      mergedBtn.disabled = !allReady || !!saveMergedPdf.busy;
      mergedBtn.textContent = '📄 1개 파일로 합쳐서 저장 (' + sel.length + '개사)';
    }
  }

  function renderPdfPreview(){
    var sel = selectedInsurers();
    var sig = pdfStateSignature();
    var first = null;
    sel.forEach(function(ins){
      var c = pdfCache[ins.id];
      if(!first && c && c.sig === sig && c.built) first = { ins: ins, c: c };
    });
    if(!first){
      $('pdfPreview').hidden = true;
      $('pdfPreviewCap').textContent = '';
      $('pdfPreviewNote').textContent = '';
      pdfPreviewKey = '';
      return;
    }
    var built = first.c.built;
    var key = first.ins.id + '|' + sig;
    $('pdfPreview').hidden = false;
    $('pdfPreviewCap').textContent = '생성된 PDF 미리보기 · ' + first.ins.name + ' 1쪽 / 총 ' + built.pageCount + '쪽 · ' + built.fileName;
    var note = [];
    if(built.attached && built.attached.length) note.push('합쳐진 첨부: ' + built.attached.join(', ') + '.');
    if(built.skipped && built.skipped.length) note.push('합치지 못한 파일: ' + built.skipped.join(', ') + '.');
    if(built.notes && built.notes.length) note.push(built.notes.join(' '));
    $('pdfPreviewNote').textContent = note.join(' ');
    if(pdfPreviewKey === key) return;
    pdfPreviewKey = key;
    renderOfficialPdfPreview(built.bytes);
  }

  /* 선택한 보험사를 모두 공식 PDF 로 만들기 시작 (보험사별로 그 양식만 fetch) */
  function ensureAllPdfs(){
    var sel = selectedInsurers();
    var sig = pdfStateSignature();
    Object.keys(pdfCache).forEach(function(k){
      if(pdfCache[k] && pdfCache[k].sig !== sig) revokePdfEntry(k);
    });
    Object.keys(pdfJobs).forEach(function(k){
      if(pdfJobs[k] && pdfJobs[k].sig !== sig) delete pdfJobs[k];
    });
    renderPdfList();
    if(!sel.length){ return Promise.resolve(); }
    setMsg('msgPdf', '보험사별 공식 청구서 PDF ' + sel.length + '개를 만드는 중…', 'info');
    var jobs = sel.map(function(ins){
      return buildInsurerPdf(ins.id, false).then(function(){
        if(state.step === 4) renderPdfList();
        renderPdfPreview();
      }, function(){
        if(state.step === 4) renderPdfList();
      });
    });
    return Promise.all(jobs).then(function(){
      if(pdfStateSignature() !== sig) return;
      if(state.step !== 4) return;
      renderPdfList(); renderPdfPreview();
      var okAll = sel.every(function(ins){ var c = pdfCache[ins.id]; return !!(c && c.sig === sig && c.built); });
      if(okAll){
        var parts = sel.map(function(ins){ return ins.name + ' ' + pdfCache[ins.id].built.pageCount + '쪽'; });
        var total = sel.reduce(function(n, ins){ return n + pdfCache[ins.id].built.pageCount; }, 0);
        setMsg('msgPdf', '공식 청구서 PDF ' + sel.length + '개 준비 완료 · ' + parts.join(' · ') + ' = 총 ' + total + '쪽. 보험사별 [📄 PDF 저장]을 누르면 내 폰에 내려받습니다.', 'info');
      } else {
        setMsg('msgPdf', '일부 보험사 공식 청구서 PDF를 만들지 못했습니다. 다시 시도해 주세요.', 'err');
      }
    });
  }

  function syncOfficialPdfUi(sel){
    sel = sel || selectedInsurers();
    if(!sel.length){
      $('officialPdfBox').hidden = true;
      clearPdfCache();
      $('pdfPreview').hidden = true;
      $('pdfPreviewCap').textContent = '';
      $('pdfPreviewNote').textContent = '';
      clearMsg('msgPdf');
      return;
    }
    $('officialPdfBox').hidden = false;
    if(!shareBusy) $('btnDeliver').textContent = '카톡·공유로 PDF 보내기';
    ensureAllPdfs();
  }

  async function saveInsurerPdf(insId){
    var ins = insById(insId);
    if(!ins) return false;
    var sig = pdfStateSignature();
    var c = pdfCache[insId];
    if(!c || c.sig !== sig || !c.built){
      try { c = await buildInsurerPdf(insId, true); } catch(err){ c = null; }
      renderPdfList(); renderPdfPreview();
    }
    if(!c || !c.built || !c.blob){ setMsg('msgPdf', ins.name + ' 공식 청구서 PDF를 만들지 못했습니다. 다시 시도해 주세요.', 'err'); return false; }
    downloadBlob(c.blob, c.built.fileName);
    setMsg('msgPdf', ins.name + ' 공식 청구서 PDF를 저장했습니다. 파일명: ' + c.built.fileName + ' (총 ' + c.built.pageCount + '쪽 · ' + fmtSize(c.built.bytes.length) + ')', 'ok');
    toast(ins.name + ' 공식 청구서 PDF를 저장했습니다');
    return true;
  }

  async function saveAllPdfs(){
    if(saveAllPdfs.busy) return;
    var sel = selectedInsurers();
    if(!sel.length) return;
    saveAllPdfs.busy = true;
    var btn = $('btnSaveAllPdf');
    var old = btn.textContent;
    btn.disabled = true; btn.textContent = '보험사별 PDF 준비 중…';
    var okN = 0, fail = [];
    try {
      for(var i = 0; i < sel.length; i++){
        var ins = sel[i], c = null;
        try { c = await buildInsurerPdf(ins.id, false); } catch(err){ c = null; }
        if(c && c.built && c.blob){ downloadBlob(c.blob, c.built.fileName); okN++; await wait(400); }
        else fail.push(ins.name);
      }
      renderPdfPreview(); renderPdfList();
      if(okN){
        setMsg('msgPdf', '보험사별 공식 청구서 PDF ' + okN + '개를 한꺼번에 저장했습니다.' + (fail.length ? ' 만들지 못한 보험사: ' + fail.join(', ') : ''), fail.length ? 'err' : 'ok');
        toast('공식 청구서 PDF ' + okN + '개를 저장했습니다');
      } else {
        setMsg('msgPdf', '공식 청구서 PDF를 만들지 못했습니다. 다시 시도해 주세요.', 'err');
      }
    } finally {
      saveAllPdfs.busy = false;
      btn.disabled = false; btn.textContent = old;
      renderPdfList();
    }
  }

  on('officialPdfList', 'click', function(e){
    var b = e.target.closest ? e.target.closest('[data-save-pdf]') : null;
    if(!b || b.disabled) return;
    saveInsurerPdf(b.getAttribute('data-save-pdf'));
  });
  on('btnSaveAllPdf', 'click', function(){ saveAllPdfs(); });

  /* 선택한 보험사를 순서대로 한 파일에 합쳐 1개 통합 PDF 로 저장 */
  async function saveMergedPdf(){
    if(saveMergedPdf.busy) return;
    var sel = selectedInsurers();
    if(!sel.length) return;
    if(!window.PDFLib || !window.PDFLib.PDFDocument){
      setMsg('msgPdf', 'PDF 병합 라이브러리를 불러오지 못했습니다. 다시 시도해 주세요.', 'err');
      return;
    }
    saveMergedPdf.busy = true;
    var btn = $('btnSaveMergedPdf');
    var old = btn.textContent;
    btn.disabled = true; btn.textContent = '통합 PDF 합치는 중…';
    var done = [], fail = [], totalPages = 0;
    try {
      var merged = await window.PDFLib.PDFDocument.create();
      for(var i = 0; i < sel.length; i++){
        var ins = sel[i], c = null;
        try { c = await buildInsurerPdf(ins.id, false); } catch(err){ c = null; }
        if(!c || !c.built || !c.built.bytes){ fail.push(ins.name); continue; }
        var src = await window.PDFLib.PDFDocument.load(c.built.bytes);
        var copied = await merged.copyPages(src, src.getPageIndices());
        for(var j = 0; j < copied.length; j++){ merged.addPage(copied[j]); }
        totalPages += copied.length;
        done.push(ins.name);
      }
      if(!done.length){
        setMsg('msgPdf', '공식 청구서 PDF를 만들지 못했습니다. 다시 시도해 주세요.', 'err');
        return;
      }
      var outBytes = await merged.save();
      var d = new Date();
      var p2 = function(n){ return n < 10 ? '0' + n : '' + n; };
      var ymd = '' + d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate());
      var fileName = '임현주지사_통합청구서_' + done.length + '개사_' + ymd + '.pdf';
      var blob = new Blob([outBytes], { type: 'application/pdf' });
      downloadBlob(blob, fileName);
      renderPdfPreview();
      if(fail.length){
        setMsg('msgPdf', '통합 PDF 저장 완료 — ' + done.length + '개사 총 ' + totalPages + '쪽을 1개 파일로 저장했습니다. 파일명: ' + fileName + ' (' + fmtSize(outBytes.length) + ') · 만들지 못한 보험사: ' + fail.join(', '), 'err');
        toast('통합 청구서 PDF 1개 저장 · ' + done.length + '개사 ' + totalPages + '쪽 (일부 제외: ' + fail.join(', ') + ')');
      } else {
        setMsg('msgPdf', '통합 PDF 저장 완료 — ' + done.length + '개사 총 ' + totalPages + '쪽을 1개 파일로 저장했습니다. 파일명: ' + fileName + ' (' + fmtSize(outBytes.length) + ')', 'ok');
        toast('통합 청구서 PDF 1개 저장 · ' + done.length + '개사 총 ' + totalPages + '쪽');
      }
    } catch(err){
      setMsg('msgPdf', '통합 PDF를 만들지 못했습니다 — ' + ((err && err.message) || '알 수 없는 오류'), 'err');
    } finally {
      saveMergedPdf.busy = false;
      btn.disabled = false; btn.textContent = old;
      renderPdfList();
    }
  }
  on('btnSaveMergedPdf', 'click', function(){ saveMergedPdf(); });

  function downloadBlob(blob, fileName){
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function(){ try { URL.revokeObjectURL(url); } catch(e){} }, 5000);
  }

  function canShareFiles(files){
    try {
      return typeof navigator.share === 'function' &&
             typeof navigator.canShare === 'function' &&
             navigator.canShare({ files: files });
    } catch(e){
      return false;
    }
  }

  function isShareAbort(err){
    return !!err && (err.name === 'AbortError' || /cancel/i.test(String(err.message || '')));
  }

  async function buildSharePayload(){
    var sel = selectedInsurers();
    if(!sel.length) throw new Error('보험사를 먼저 선택해 주세요.');
    var files = [];
    for(var i = 0; i < sel.length; i++){
      var ins = sel[i];
      var c = await buildInsurerPdf(ins.id, false);
      if(!c || !c.built || !c.blob) throw new Error(ins.name + ' 공식 청구서 PDF를 만들지 못했습니다.');
      files.push(new File([c.blob], c.built.fileName, { type: 'application/pdf' }));
    }
    return {
      files: files,
      typeName: 'PDF',
      title: '보험금 청구서',
      text: sel.length === 1
        ? (sel[0].name + ' 보험금 청구서 PDF 파일입니다.')
        : ('보험금 청구서 PDF ' + files.length + '개 (' + sel.map(function(i){ return i.name; }).join(', ') + ')')
    };
  }

  on('btnDeliver', 'click', async function(){
    if(shareBusy) return;
    shareBusy = true;
    var btn = $('btnDeliver');
    btn.disabled = true;
    btn.textContent = '공유할 PDF 준비 중…';
    clearMsg('deliverStatus');

    try {
      var payload = await buildSharePayload();
      btn.textContent = '카톡·공유로 PDF 보내기';

      if(canShareFiles(payload.files)){
        try {
          await navigator.share({ title: payload.title, text: payload.text, files: payload.files });
          setMsg('deliverStatus', '공유 시트에서 PDF ' + payload.files.length + '개 전달을 마쳤습니다. ' + payload.files.map(function(f){ return f.name; }).join(', '), 'ok');
          toast('PDF 공유를 마쳤습니다');
        } catch(err){
          if(isShareAbort(err)){
            setMsg('deliverStatus', '공유를 취소했습니다.', 'info');
          } else if(err && err.name === 'NotAllowedError'){
            payload.files.forEach(function(f, i){ setTimeout(function(){ downloadBlob(f, f.name); }, i * 350); });
            setMsg('deliverStatus', '공유 시트를 바로 열지 못해 PDF ' + payload.files.length + '개를 내려받았습니다. [카톡·공유로 PDF 보내기]를 한 번 더 누르면 공유 시트가 열립니다.', 'info');
          } else {
            setMsg('deliverStatus', '공유를 시작하지 못했습니다. 잠시 후 다시 시도해 주세요.', 'err');
          }
        }
      } else {
        payload.files.forEach(function(f, i){ setTimeout(function(){ downloadBlob(f, f.name); }, i * 350); });
        setMsg('deliverStatus', '이 브라우저에서는 바로 공유가 지원되지 않아 PDF ' + payload.files.length + '개를 먼저 내려받았습니다. 카카오톡 대화방에 내려받은 파일을 올려 보내주세요.', 'info');
        toast('PDF ' + payload.files.length + '개를 내려받았습니다');
      }
    } catch(err){
      setMsg('deliverStatus', '공유할 PDF를 준비하지 못했습니다. ' + (err && err.message ? err.message : '다시 시도해 주세요.'), 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = '카톡·공유로 PDF 보내기';
      shareBusy = false;
    }
  });

  /* ------------------------------------------------------------------ */
  /* 자동 팩스(준비중) : 순차 팩스 발송 시뮬레이션                               */
  /* ------------------------------------------------------------------ */
  on('consentBox', 'change', function(){
    state.consent = $('consentBox').checked;
    clearMsg('msgB');
    updateSendButton();
  });

  async function startSend(){
    if(state.sending) return;
    var sel = selectedInsurers();
    if(sel.length === 0){
      setMsg('msgB', '보험사를 먼저 선택해 주세요.', 'err');
      return;
    }
    if(!state.consent){
      setMsg('msgB', '발송하려면 아래 [필수] 개인정보·민감정보 제3자(팩스사) 전송 동의에 체크해 주세요.', 'err');
      $('consentBox').focus();
      return;
    }

    var sendPages = totalPages();
    var sendCost = sendPages * COST_PER_PAGE;
    state.sending = true;
    var gen = ++sendGen;
    sel.forEach(function(i){ sendStatus[i.id] = { status:'idle', text:'발송 대기' }; });
    renderStep4B();
    updateSendButton();
    setMsg('msgB', '보험사 ' + sel.length + '곳에 순서대로 전송을 시작합니다…', 'info');

    var seq = 0;
    for(var k = 0; k < sel.length; k++){
      var ins = sel[k];
      if(gen !== sendGen) return;
      sendStatus[ins.id] = { status:'sending', text:'전송 중…' };
      updateSendRow(ins.id);
      await wait(900);
      if(gen !== sendGen) return;
      seq += 1;
      sendStatus[ins.id] = { status:'done', text:'접수완료 #261228-' + ('00' + seq).slice(-3) };
      updateSendRow(ins.id);
      await wait(350);
    }
    if(gen !== sendGen) return;

    state.sending = false;
    var cb = $('consentBox');
    if(cb) cb.disabled = false;
    updateSendButton();
    setMsg('msgB', '총 ' + sel.length + '건 접수완료 · 총 ' + sendPages + '장 · 예상 발송비 ' + sendCost.toLocaleString('ko-KR') + '원 (1장당 약 50원). 회신·보완 팩스는 사무실 복합기(055-XXX-XXXX)로 수신됩니다.', 'ok');
  }

  on('btnSendFax', 'click', function(){ startSend(); });

  on('prev4', 'click', function(){ setStep(3); });

  /* ------------------------------------------------------------------ */
  /* PDF 저장(무료) / 자동 팩스(준비중) / 📥 접수된 청구함 모드 전환 */
  /* ------------------------------------------------------------------ */
  function applyModeVisibility(){
    var inb = state.mode === 'inbox' && state.staff;
    var qf = qs('.quickfill'), stp = qs('.stepper'), cmp = $('claimCompare');
    if(qf) qf.hidden = inb;
    if(stp) stp.hidden = inb;
    if(cmp) cmp.hidden = !state.staff || inb;
    for(var i = 1; i <= 4; i++){
      var sec = $('step' + i);
      if(sec) sec.hidden = inb ? true : (i !== state.step);
    }
    $('claimInbox').hidden = !inb;
    $('finalA').hidden = inb ? true : (state.mode !== '1');
    $('finalB').hidden = inb ? true : (state.mode !== '2');
  }

  function setMode(m){
    if(m !== '1' && !state.staff) m = '1';
    if(m === 'inbox' && !state.staff) m = '1';
    if(m !== '1' && m !== '2' && m !== 'inbox') m = '1';
    state.mode = m;
    qsa('.tab').forEach(function(t){
      t.setAttribute('aria-selected', t.dataset.mode === m ? 'true' : 'false');
    });
    $('modeNote').textContent = m === '1'
      ? '고객 휴대폰에서 공식 청구서를 작성해 보험사별 PDF로 저장하거나 카카오톡으로 전달할 수 있습니다. 4단계에서 [지사 담당 설계사에게 바로 접수하기]를 누르면 담당 설계사가 바로 확인합니다.'
      : (m === '2'
        ? '자동 팩스 (준비중) — 직원 전용 · 팩스 API 연동 전 시연 모드입니다. 실제 유료 팩스 API를 연결하기 전까지는 버튼을 눌러도 실제 팩스가 전송되지 않으며, 페이지 수 기준 1장당 약 50원(예: 10장 약 500원)의 비용 구조를 미리 확인하는 화면입니다.'
        : '직원 전용 · 접수된 청구함입니다. 고객이 보낸 청구서를 확인하고 PDF 내려받기·처리 완료·삭제를 할 수 있습니다.');
    applyModeVisibility();
    if(m === 'inbox'){ loadClaimInbox(); }
    else if(state.step === 4){ renderStep4(); }
  }
  qsa('.tab').forEach(function(t){
    t.addEventListener('click', function(){ setMode(t.dataset.mode); });
  });

  /* ------------------------------------------------------------------ */
  /* 예시 데이터 채우기                                                  */
  /* ------------------------------------------------------------------ */
  function fillExample(){
    state.claimTypes = ['disease'];
    syncTypeUi();
    state.coverages = DEFAULT_COVERAGES.slice();
    syncCoverageUi();
    state.additional = false; state.med = false; state.otherIns = false;
    state.signDate = isoToday(); if($('fSignDate')) $('fSignDate').value = state.signDate;
    state.idType = ''; state.idIssueDate = ''; state.idLicenseNo = ''; state.idLicenseSerial = '';
    state.consentReq = true; state.consentOpt = true;
    if($('chkOtherIns')) $('chkOtherIns').checked = false;
    if($('chkConsentReq')) $('chkConsentReq').checked = true;
    if($('chkConsentOpt')) $('chkConsentOpt').checked = true;
    if($('fIdIssue')) $('fIdIssue').value = '';
    if($('fIdLicNo')) $('fIdLicNo').value = '';
    if($('fIdLicSerial')) $('fIdLicSerial').value = '';
    if($('fHolderRrnFront')) $('fHolderRrnFront').value = '';
    if($('fHolderRrnBack')) $('fHolderRrnBack').value = '';
    syncPickUi();

    state.insurers = new Set(['samsungfire','hyundai','db']);
    state.insCat = 'all';
    $('insSearch').value = '';
    renderInsCats();
    renderInsurers();

    state.minor = false;
    state.partiesDifferent = false;
    $('chkMinor').checked = false;
    $('chkParties').checked = false;
    state.fields = { name:'홍길동', birth:'870323', rrnBack:'1234567', phone:'010-1234-5678', bank:'신한은행', account:'110-123-456789',
                     accidentDate:'2026-12-26', accidentPlace:'자택', accidentDesc:'급성 인후염 통원 치료', hospital:'거창사랑병원', diagnosis:'급성 인후염',
                     legalRepName:'', legalRelation:'부', contractorName:'', contractorBirth:'', contractorRrnBack:'', beneficiaryName:'', holderName:'',
                     holderRrnFront:'', holderRrnBack:'' };
    $('fName').value = '홍길동';
    $('fBirth').value = '870323';
    $('fBirthBack').value = '1234567';
    $('fPhone').value = '010-1234-5678';
    $('fBank').value = '신한은행';
    $('fBankCustom').value = '';
    $('fBankCustom').hidden = true;
    $('fAccount').value = '110-123-456789';
    $('fAccDate').value = '2026-12-26';
    $('fAccPlace').value = '자택';
    syncAccPlaceChips();
    $('fAccDesc').value = '급성 인후염 통원 치료';
    $('fHospital').value = '거창사랑병원';
    $('fDiagnosis').value = '급성 인후염';
    $('fLegalName').value = '';
    $('fLegalRel').value = '부';
    $('fContractorName').value = '';
    $('fContractorBirth').value = '';
    $('fContractorRrnBack').value = '';
    $('fBenefName').value = '';
    $('fHolderName').value = '';
    syncSpecialUi();

    drawDemoSignature();
    resetBenSigCanvas();
    addSampleReceipt(true);

    clearMsg('msg1'); clearMsg('msg2'); clearMsg('msg3');
    setStep(4);
    toast('예시 데이터를 채웠습니다. 4단계에서 바로 확인하실 수 있습니다.');
  }
  on('btnFill', 'click', fillExample);

  /* ------------------------------------------------------------------ */
  /* 직원 전용 — 내 전용 청구 링크 복사                                  */
  /* ------------------------------------------------------------------ */
  function mySessionKey(s){
    if(!s || s.role === 'admin') return '';
    var email = String(s.email || '').toLowerCase();
    var m = /^([a-z0-9]+)@/.exec(email);
    if(m && agentByKey(m[1])) return m[1];
    var id = String(s.id || '');
    if(/^staff-(lim|kim|yang|hong)$/.test(id)) return id.slice(6);
    /* 데모 모드 계정 매핑 — 박(staff-park)은 간편청구 담당에서 제외 */
    var demoMap = { 'staff-kim': 'lim', 'staff-lee': 'kim', 'staff-choi': 'yang', 'staff-jung': 'hong' };
    if(demoMap[id]) return demoMap[id];
    var name = String(s.name || '').trim();
    for(var i = 0; i < AGENT_LIST.length; i++){
      var a = AGENT_LIST[i];
      if(name === a.name || a.aliases.indexOf(name) >= 0) return a.key;
    }
    if(s.role === 'branch_manager') return 'lim';
    return '';
  }

  function syncMyLinkUi(){
    var btn = $('claimMyLinkCopy'), pick = $('claimMyLinkPick'), st = $('claimMyLinkState');
    if(!btn || !pick || !st) return;
    if(!state.staff){
      btn.hidden = true; pick.hidden = true; st.hidden = true;
      btn.classList.remove('copied');
      $('claimMyLinkCopyLabel').textContent = '내 전용 청구 링크 복사';
      st.textContent = '';
      return;
    }
    btn.classList.remove('copied');
    $('claimMyLinkCopyLabel').textContent = '내 전용 청구 링크 복사';
    if(state.isAdmin){
      btn.hidden = false; pick.hidden = false; st.hidden = false; btn.disabled = false;
      if(!pick.options.length){
        pick.innerHTML = '<option value="">기본 링크 (고객이 설계사 선택)</option>' +
          AGENT_LIST.map(function(a){ return '<option value="' + a.key + '">' + esc(a.label) + ' 전용</option>'; }).join('');
      }
      pick.value = state.linkPick || '';
      st.classList.remove('err');
      st.textContent = '관리자 계정 · 기본 링크를 복사하거나, 옆에서 설계사를 골라 전용 링크를 복사할 수 있습니다.';
    } else if(state.myKey){
      btn.hidden = false; pick.hidden = true; st.hidden = false; btn.disabled = false;
      st.classList.remove('err');
      st.textContent = '내 전용 링크: ' + agentLink(state.myKey);
    } else {
      btn.hidden = true; pick.hidden = true; st.hidden = false;
      st.classList.remove('err');
      st.textContent = '이 계정은 간편청구 담당 설계사로 지정되어 있지 않습니다. 접수된 청구함은 전체 보기로 확인할 수 있습니다.';
    }
  }

  function myLinkTarget(){
    if(state.isAdmin) return state.linkPick ? agentLink(state.linkPick) : CLAIM_BASE_URL;
    return state.myKey ? agentLink(state.myKey) : '';
  }

  var myLinkCopyTimer = null;
  async function copyMyClaimLink(){
    if(!state.staff) return;
    var url = myLinkTarget();
    var btn = $('claimMyLinkCopy'), st = $('claimMyLinkState');
    if(!url){ toast('이 계정은 전용 링크가 없습니다.', 'err'); return; }
    var ok = await copyStr(url);
    var lab = $('claimMyLinkCopyLabel');
    btn.classList.toggle('copied', ok);
    lab.textContent = ok ? '복사됐어요 ✓' : '내 전용 청구 링크 복사';
    st.textContent = ok ? '복사됐어요 — ' + url : '복사가 막혔어요. 주소창에서 직접 복사해 주세요: ' + url;
    st.classList.toggle('err', !ok);
    clearTimeout(myLinkCopyTimer);
    myLinkCopyTimer = setTimeout(function(){
      btn.classList.remove('copied');
      lab.textContent = '내 전용 청구 링크 복사';
      syncMyLinkUi();
    }, 2800);
    toast(ok ? '내 전용 청구 링크를 복사했습니다.' : '링크를 복사하지 못했습니다.', ok ? 'ok' : 'err');
  }
  on('claimMyLinkCopy', 'click', copyMyClaimLink);
  on('claimMyLinkPick', 'change', function(){
    state.linkPick = this.value || '';
    syncMyLinkUi();
  });

  /* ------------------------------------------------------------------ */
  /* 직원 전용 — 📥 접수된 청구함                                        */
  /* ------------------------------------------------------------------ */
  async function loadClaimInbox(manualToast){
    if(!state.staff || state.ci.loading) return;
    state.ci.loading = true;
    state.ci.error = ''; state.ci.errorKind = '';
    if(state.mode === 'inbox') renderClaimInbox();
    try {
      var rows = await DB.listClaimSubmissions();
      if(!state.staff) return;   // 로그아웃 중 뒤늦게 도착한 응답은 버림
      state.ci.items = (rows || []).map(function(x){
        /* DB에 memo 컬럼이 아직 없는 경우(스키마 변경 전) — 이 브라우저에 저장해 둔 한줄 메모를 붙입니다 */
        if(x && (x.memo == null || String(x.memo).trim() === '')){
          var lm = localMemoGet(x.id);
          if(lm){ x.memo = lm; x._memoLocal = true; }
        }
        return x;
      });
      state.ci.loaded = true;
      if(!state.ci.items.some(function(x){ return x.id === state.ci.confirmId; })) state.ci.confirmId = null;
      if(state.ci.expandedId && !state.ci.items.some(function(x){ return x.id === state.ci.expandedId; })) state.ci.expandedId = null;
    } catch(err){
      if(state.staff){
        console.error('[claim inbox] 불러오기 실패', err);
        state.ci.items = [];
        state.ci.loaded = true;
        state.ci.error = (err && err.message) || String(err);
        state.ci.errorKind = (window.DB && DB.claimErrorKind) ? DB.claimErrorKind(err) : ((err && err.claimKind) || 'error');
      }
    } finally {
      state.ci.loading = false;
      if(state.mode === 'inbox') renderClaimInbox();
    }
    notifyClaimPending();
    if(manualToast){
      if(state.ci.error) toast('접수함을 불러오지 못했습니다.', 'err');
      else toast('접수함을 새로고침했습니다.', 'ok');
    }
  }

  /* 헤더 📥 접수함 버튼 배지(대기 건수)를 app.js 에게 알려 줍니다 */
  function claimPendingCount(){
    return (state.ci.items || []).filter(function(x){ return x && x.status !== '완료'; }).length;
  }
  function notifyClaimPending(){
    try {
      document.dispatchEvent(new CustomEvent('p227:claim-pending', { detail: { count: state.staff ? claimPendingCount() : 0 } }));
    } catch(e){ /* ignore */ }
  }

  function ciStatusLabel(s){ return s === '완료' ? '처리 완료' : '접수 대기'; }

  /* ------------------------------------------------------------------ */
  /* 접수 카드 📠 팩스 보내기 (시연 — 실제 유료 팩스 API 연동 전)        */
  /* ------------------------------------------------------------------ */
  /* 접수 건에 저장된 PDF 파일 목록.
     · 1개사(기존 홍길동 건 등): pdf_path/pdf_name 이 그냥 문자열 → 1개 파일로 읽음 (하위 호환)
     · 여러 보험사: pdf_path/pdf_name 이 JSON 배열 → 보험사별 파일 목록으로 파싱
       [{insurer, path, name, size}] 또는 짧은 키 [{i,p,n,s}] / [{i,p,s}] 모두 읽습니다. */
  function parseJsonArr(v){
    if(Array.isArray(v)) return v;
    var str = String(v || '').trim();
    if(!str || str.charAt(0) !== '[') return null;
    try { var arr = JSON.parse(str); return Array.isArray(arr) ? arr : null; } catch(e){ return null; }
  }
  function defaultClaimFileName(insurer, applicant, iso){
    var d = iso ? new Date(iso) : new Date();
    if(isNaN(d.getTime())) d = new Date();
    function p(n){ return n < 10 ? '0' + n : '' + n; }
    var stamp = '' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate());
    return (insurer || '보험사') + '_보험금청구서_' + String(applicant || '고객').replace(/\s+/g, '') + '_' + stamp + '.pdf';
  }
  function insurerFromFileName(name){
    var nm = String(name || '');
    for(var i = 0; i < INSURERS.length; i++){
      if(nm.indexOf(INSURERS[i].name) === 0) return INSURERS[i].name;
    }
    for(var j = 0; j < INSURERS.length; j++){
      if(INSURERS[j].short && nm.indexOf(INSURERS[j].short) === 0) return INSURERS[j].name;
    }
    return '';
  }
  function ciFilesOf(item){
    var rawPath = String((item && item.pdf_path) || '').trim();
    var rawName = String((item && item.pdf_name) || '').trim();
    var paths = null, names = null;
    if(rawPath.charAt(0) === '[' || rawPath.charAt(0) === '{'){
      try { paths = JSON.parse(rawPath); } catch(e){ paths = null; }
    }
    if(rawName.charAt(0) === '['){
      try { var nj = JSON.parse(rawName); if(Array.isArray(nj)) names = nj; } catch(e){ names = null; }
    }
    if(paths && !Array.isArray(paths) && paths.p && Array.isArray(paths.p)){
      /* 병렬 배열 형식 {i:[...], p:[...], s:[...]} */
      paths = paths.p.map(function(pp, i){
        return { i: (paths.i && paths.i[i]) || '', p: pp, s: (paths.s && paths.s[i]) || 0 };
      });
    }
    if(Array.isArray(paths) && paths.length){
      var files = paths.map(function(p, i){
        if(Array.isArray(p)) return { insurer: p[0] || '', path: p[1] || '', name: p[2] || '', size: +(p[3] || 0) };
        var ins = p.insurer || p.i || '';
        var nm = p.name || p.n || '';
        var sz = p.size != null ? p.size : (p.s != null ? p.s : 0);
        if(!nm && names && names[i]) nm = String(names[i]);
        if(!nm) nm = defaultClaimFileName(ins, item && item.applicant_name, item && item.created_at);
        if(nm && !/\.pdf$/i.test(nm) && !/\.png$/i.test(nm)) nm += '.pdf';
        return { insurer: ins, path: p.path || p.p || '', name: nm, size: +sz || 0 };
      }).filter(function(f){ return !!f.path; });
      if(files.length){
        return { multi: files.length > 1, files: files };
      }
    }
    return {
      multi: false,
      files: [{ insurer: insurerFromFileName(item && item.pdf_name), path: rawPath, name: rawName, size: +(item && item.pdf_size) || 0 }]
    };
  }

  /* ------------------------------------------------------------------ */
  /* 접수 카드 📠 팩스 보내기 (시연 — 실제 유료 팩스 API 연동 전)        */
  /* ------------------------------------------------------------------ */
  /* 접수 건에 저장된 PDF 파일 목록.
     · 1개사(기존 홍길동 건 등): pdf_path/pdf_name 이 그냥 문자열 → 1개 파일로 읽음 (하위 호환)
     · 여러 보험사: pdf_path/pdf_name 이 JSON 배열 → 보험사별 파일 목록으로 파싱
       [{insurer, path, name, size}] 또는 짧은 키 [{i,p,n,s}] / [{i,p,s}] 모두 읽습니다. */
  function parseJsonArr(v){
    if(Array.isArray(v)) return v;
    var str = String(v || '').trim();
    if(!str || str.charAt(0) !== '[') return null;
    try { var arr = JSON.parse(str); return Array.isArray(arr) ? arr : null; } catch(e){ return null; }
  }
  function defaultClaimFileName(insurer, applicant, iso){
    var d = iso ? new Date(iso) : new Date();
    if(isNaN(d.getTime())) d = new Date();
    function p(n){ return n < 10 ? '0' + n : '' + n; }
    var stamp = '' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate());
    return (insurer || '보험사') + '_보험금청구서_' + String(applicant || '고객').replace(/\s+/g, '') + '_' + stamp + '.pdf';
  }
  function insurerFromFileName(name){
    var nm = String(name || '');
    for(var i = 0; i < INSURERS.length; i++){
      if(nm.indexOf(INSURERS[i].name) === 0) return INSURERS[i].name;
    }
    for(var j = 0; j < INSURERS.length; j++){
      if(INSURERS[j].short && nm.indexOf(INSURERS[j].short) === 0) return INSURERS[j].name;
    }
    return '';
  }
  function ciFilesOf(item){
    var paths = parseJsonArr(item && item.pdf_path);
    var names = parseJsonArr(item && item.pdf_name);
    if(paths && paths.length){
      var files = paths.map(function(p, i){
        if(Array.isArray(p)) return { insurer: p[0] || '', path: p[1] || '', name: p[2] || '', size: +(p[3] || 0) };
        var ins = p.insurer || p.i || '';
        var nm = p.name || p.n || '';
        var sz = p.size != null ? p.size : (p.s != null ? p.s : 0);
        if(!nm && names && names[i]) nm = String(names[i]);
        if(!nm) nm = defaultClaimFileName(ins, item && item.applicant_name, item && item.created_at);
        if(nm && !/\.pdf$/i.test(nm) && !/\.png$/i.test(nm)) nm += '.pdf';
        return { insurer: ins, path: p.path || p.p || '', name: nm, size: +sz || 0 };
      }).filter(function(f){ return !!f.path; });
      if(files.length){
        return { multi: files.length > 1 || paths.some(function(p){ return !Array.isArray(p) && (p.path || p.p) !== undefined; }), files: files };
      }
    }
    return {
      multi: false,
      files: [{ insurer: insurerFromFileName(item && item.pdf_name), path: (item && item.pdf_path) || '', name: (item && item.pdf_name) || '', size: +(item && item.pdf_size) || 0 }]
    };
  }

  /* ------------------------------------------------------------------ */
  /* 접수 카드 📠 팩스 보내기 (시연 — 실제 유료 팩스 API 연동 전)        */
  /* ------------------------------------------------------------------ */
  function faxInsurersOf(item){
    var names = String((item && item.insurer_names) || '').split(',').map(function(s){ return s.trim(); }).filter(Boolean);
    var out = [];
    names.forEach(function(nm){
      var ins = null;
      for(var i = 0; i < INSURERS.length; i++){ if(INSURERS[i].name === nm){ ins = INSURERS[i]; break; } }
      if(!ins){ for(var j = 0; j < INSURERS.length; j++){ if(nm.indexOf(INSURERS[j].name) >= 0 || INSURERS[j].name.indexOf(nm) >= 0){ ins = INSURERS[j]; break; } } }
      if(ins){
        out.push({ name: ins.name, variableFax: !!ins.variableFax, noFax: !!ins.noFax, fax: (ins.variableFax || ins.noFax) ? '' : (ins.fax || ''), callCenter: ins.callCenter || '', faxNote: ins.faxNote || '' });
      } else {
        out.push({ name: nm, variableFax: false, noFax: false, fax: '', callCenter: '', unknown: true });
      }
    });
    if(!out.length) out.push({ name: '보험사 미지정', variableFax: false, noFax: false, fax: '', callCenter: '', unknown: true });
    return out;
  }

  /* 접수된 PDF 파일들의 실제 쪽수를 읽어 합산합니다(pdfjs). 이미지 요약본은 1장, 실패 시 파일 크기로 추정 */
  async function loadFaxPages(item){
    if(!item || !item.id) return 1;
    if(state.ci.faxPages[item.id]) return state.ci.faxPages[item.id];
    var info = ciFilesOf(item);
    var files = (info.files && info.files.length) ? info.files : [{ insurer:'', path:item.pdf_path || '', name:item.pdf_name || '', size:item.pdf_size || 0 }];
    var detail = [];
    var total = 0;
    for(var i = 0; i < files.length; i++){
      var f = files[i];
      var nm = String(f.name || f.path || '').toLowerCase();
      var pages = 1;
      if(/\.pdf/.test(nm)){
        var est = Math.max(1, Math.round((f.size || (files.length === 1 ? item.pdf_size : 0) || 0) / 150000));
        pages = est;
        try{
          if(!window.pdfjsLib) throw new Error('pdfjs 없음');
          if(window.pdfjsLib.GlobalWorkerOptions && !window.pdfjsLib.GlobalWorkerOptions.workerSrc){
            window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
          }
          var got = await DB.getClaimPdfUrl(item, f);
          var doc = await window.pdfjsLib.getDocument({ url: got.url }).promise;
          pages = (doc && doc.numPages) || est;
          try{ doc.destroy(); }catch(e){}
          if(got.revoke) setTimeout(function(){ try{ URL.revokeObjectURL(got.url); }catch(e){} }, 2000);
        }catch(err){ pages = est; }
      }
      var label = f.insurer || insurerFromFileName(f.name) || '';
      detail.push({ insurer: label, pages: pages, name: f.name || '' });
      total += pages;
    }
    state.ci.faxDetail = state.ci.faxDetail || {};
    state.ci.faxDetail[item.id] = detail;
    state.ci.faxPages[item.id] = total;
    return total;
  }

  function openFaxPanel(id){
    if(state.ci.faxBusy) return;
    var item = ciFind(id);
    if(!item) return;
    state.ci.confirmId = null;
    if(state.ci.faxId === id){ state.ci.faxId = null; renderClaimInbox(); return; }
    state.ci.faxId = id;
    renderClaimInbox();
    if(!state.ci.faxPages[id] && !state.ci.faxResult[id]){
      loadFaxPages(item).then(function(){
        if(state.ci.faxId === id) renderClaimInbox();
      });
    }
  }

  async function handleFaxSimulate(id){
    var item = ciFind(id);
    if(!item || state.ci.faxBusy) return;
    state.ci.faxBusy = true; renderClaimInbox();
    var pages = await loadFaxPages(item);
    var ins = faxInsurersOf(item);
    var totalPages = pages;
    await wait(900);   // 시연 연출용 잠시 대기
    if(!state.staff) return;
    state.ci.faxResult[id] = { at: new Date().toISOString(), pages: pages, totalPages: totalPages, cost: totalPages * COST_PER_PAGE, insurers: ins };
    state.ci.faxBusy = false;
    /* 팩스 발송 접수(시연) → 처리 상태를 완료로 변경 */
    if(item.status !== '완료'){
      try{
        var saved = await DB.updateClaimSubmissionStatus(id, '완료');
        item.status = (saved && saved.status) || '완료';
        item.handled_at = (saved && saved.handled_at !== undefined) ? saved.handled_at : new Date().toISOString();
        item.updated_at = (saved && saved.updated_at) || new Date().toISOString();
      }catch(err){
        console.error('[claim inbox] 팩스 시연 후 상태 변경 실패', err);
        toast('팩스 시연은 완료했지만 상태를 완료로 바꾸지 못했습니다. ' + ((err && err.message) || ''));
      }
    }
    notifyClaimPending();
    renderClaimInbox();
    toast('팩스 발송 접수 완료(시연 · 실제 API 연동 전)');
  }

  function faxPanelHtml(x){
    if(state.ci.faxId !== x.id) return '';
    var res = state.ci.faxResult[x.id];
    if(res){
      return '<div class="ci-fax done" data-ci-fax-panel="' + esc(x.id) + '">' +
        '<p class="ci-fax-title"><b>✅ 팩스 발송 접수 완료(시연 · 실제 API 연동 전)</b></p>' +
        '<p class="ci-fax-note">실제 팩스는 전송되지 않았습니다. 유료 팩스 API를 연동하기 전까지는 시연으로만 동작합니다.</p>' +
        '<p class="ci-fax-calc">보험사 ' + res.insurers.length + '곳 · 총 ' + res.totalPages + '장 × 50원/장 = 예상 ' + res.cost.toLocaleString('ko-KR') + '원 · 시연 시각 ' + esc(fmtKst(res.at)) + '</p>' +
        '<div class="ci-confirm-acts">' +
          '<button type="button" class="ci-btn" data-ci-fax-close="' + esc(x.id) + '">닫기</button>' +
        '</div>' +
      '</div>';
    }
    var ins = faxInsurersOf(x);
    var pages = state.ci.faxPages[x.id];
    var detail = (state.ci.faxDetail || {})[x.id] || [];
    var busy = !!state.ci.faxBusy;
    var listHtml = ins.map(function(g){
      var line;
      if(g.noFax) line = '팩스 없음 · 콜센터 ' + esc(g.callCenter) + ' (카톡 채널·실손24 접수 · 시연에서는 자동 접수 처리)';
      else if(g.variableFax) line = '1회용 팩스 · 콜센터 ' + esc(g.callCenter || '') + ' 발급 필요(시연에서는 자동 발급 처리)';
      else line = g.fax ? g.fax : '팩스번호 확인 필요';
      return '<li><b>' + esc(g.name) + '</b><span>' + line + '</span></li>';
    }).join('');
    var brk = (detail.length > 1)
      ? (' (' + detail.map(function(d){ return esc(d.insurer || '파일') + ' ' + d.pages + '장'; }).join(' + ') + ')')
      : '';
    var calc = pages
      ? ('예상 총 ' + pages + '장' + brk + ' · 1장당 50원 · 예상 ' + ((pages * COST_PER_PAGE).toLocaleString('ko-KR')) + '원')
      : '예상 장수 확인 중…';
    return '<div class="ci-fax" data-ci-fax-panel="' + esc(x.id) + '">' +
      '<p class="ci-fax-title"><b>📠 팩스 보내기 (시연)</b></p>' +
      '<p class="ci-fax-note">실제 유료 팩스 API 연동 전 <b>시연 모드</b>입니다. [발송 시연]을 눌러도 실제 팩스는 전송되지 않습니다.</p>' +
      '<ul class="ci-fax-list">' + listHtml + '</ul>' +
      '<p class="ci-fax-calc">' + calc + '</p>' +
      '<div class="ci-confirm-acts">' +
        '<button type="button" class="ci-btn primary" data-ci-fax-go="' + esc(x.id) + '"' + (busy || !pages ? ' disabled' : '') + '>' + (busy ? '발송 시연 중…' : '발송 시연') + '</button>' +
        '<button type="button" class="ci-btn" data-ci-fax-close="' + esc(x.id) + '"' + (busy ? ' disabled' : '') + '>닫기</button>' +
      '</div>' +
    '</div>';
  }

  /* 접수 카드용 — 보험사별 팩스번호 + [복사] (1회용 팩스는 콜센터 번호) */
  function ciFaxDirHtml(x){
    var ins = faxInsurersOf(x);
    var rows = ins.map(function(g){
      if(g.noFax){
        return '<div class="ci-faxdir-row"><b class="ci-faxdir-name">' + esc(g.name) + '</b><span class="ci-faxdir-num">팩스 없음 · 콜센터 ' + esc(g.callCenter) + '</span>' +
          (g.callCenter ? '<button type="button" class="ci-copy" data-ci-copy="' + esc(digits(g.callCenter)) + '" data-ci-copy-label="번호 복사" title="콜센터 번호를 복사">번호 복사</button>' : '') + '</div>';
      }
      if(g.variableFax){
        if(!g.callCenter) return '<div class="ci-faxdir-row"><b class="ci-faxdir-name">' + esc(g.name) + '</b><span class="ci-faxdir-num">1회용 팩스 · 콜센터 확인 필요</span></div>';
        return '<div class="ci-faxdir-row"><b class="ci-faxdir-name">' + esc(g.name) + '</b><span class="ci-faxdir-num">콜센터 ' + esc(g.callCenter) + '</span>' +
          '<button type="button" class="ci-copy" data-ci-copy="' + esc(digits(g.callCenter)) + '" data-ci-copy-label="번호 복사" title="콜센터 번호를 복사">번호 복사</button></div>';
      }
      if(g.fax){
        return '<div class="ci-faxdir-row"><b class="ci-faxdir-name">' + esc(g.name) + '</b><span class="ci-faxdir-num">' + esc(g.fax) + '</span>' +
          '<button type="button" class="ci-copy" data-ci-copy="' + esc(digits(g.fax)) + '" data-ci-copy-label="복사" title="팩스번호를 하이픈 없이 복사">복사</button></div>';
      }
      return '<div class="ci-faxdir-row"><b class="ci-faxdir-name">' + esc(g.name) + '</b><span class="ci-faxdir-num">팩스번호 확인 필요</span></div>';
    }).join('');
    return '<div class="ci-faxdir" data-ci-faxdir="' + esc(x.id) + '"><span class="ci-faxdir-cap">📠 보험사별 팩스번호</span>' + rows + '</div>';
  }

  async function handleCiCopy(btn){
    var val = btn.getAttribute('data-ci-copy') || '';
    var label = btn.getAttribute('data-ci-copy-label') || '복사';
    if(!val) return;
    var okCopy = await copyStr(val);
    if(okCopy){
      btn.classList.add('copied');
      btn.textContent = '복사됨 ✓';
      toast('복사했습니다: ' + val + ' (PC팩스·모바일팩스에 붙여넣기)' );
      clearTimeout(btn._copyTimer);
      btn._copyTimer = setTimeout(function(){
        if(!btn.isConnected) return;
        btn.classList.remove('copied');
        btn.textContent = label;
      }, 1800);
    } else {
      toast('복사하지 못했습니다. 번호를 길게 눌러 직접 복사해 주세요.');
    }
  }

  /* ---------------- 접수함 검색 도우미 (2026-12-30) ---------------- */
  function ciShortTime(iso){
    if(!iso) return '-';
    var d = new Date(iso);
    if(isNaN(d.getTime())) return String(iso);
    function p(n){ return n < 10 ? '0' + n : '' + n; }
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  /* 접수 건의 보험사 이름 목록 — insurer_names(문자열/배열) + 첨부 파일의 보험사 이름 보완 */
  function ciInsurerList(x){
    var raw = x ? x.insurer_names : '';
    var names = [];
    if(Array.isArray(raw)) names = raw.map(function(s){ return String(s || '').trim(); });
    else names = String(raw || '').split(/[,，\/]/).map(function(s){ return s.trim(); });
    names = names.filter(Boolean);
    try {
      (ciFilesOf(x).files || []).forEach(function(f){
        var n = f.insurer || insurerFromFileName(f.name);
        if(n && names.indexOf(n) < 0) names.push(n);
      });
    } catch(e){ /* ignore */ }
    return names;
  }
  function ciInsurerSummary(x){
    var names = ciInsurerList(x);
    if(!names.length) return '보험사 미지정';
    return names.length > 1 ? (names[0] + ' 외 ' + (names.length - 1) + '건') : names[0];
  }
  /* 검색 비교용 정규화 — 대소문자·띄어쓰기·하이픈·괄호·점 무시 */
  function ciNorm(s){ return String(s == null ? '' : s).toLowerCase().replace(/[\s\-–—_.()\[\]]/g, ''); }
  /* 검색 대상 텍스트 — 항목의 모든 문자열 값 + 담당 설계사 라벨/키/이름 + 보험사 + 상태 라벨 */
  function ciSearchHay(x){
    var parts = [];
    (function collect(v, depth){
      if(v == null || depth > 3) return;
      if(typeof v === 'string' || typeof v === 'number'){ parts.push(String(v)); return; }
      if(Array.isArray(v)){ v.forEach(function(it){ collect(it, depth + 1); }); return; }
      if(typeof v === 'object'){ Object.keys(v).forEach(function(k){ collect(v[k], depth + 1); }); }
    })(x, 0);
    if(x){
      if(x.agent_key){
        var ag = agentByKey(x.agent_key);
        if(ag){ parts.push(ag.label, ag.name, ag.role); (ag.aliases || []).forEach(function(a){ parts.push(a); }); }
      } else {
        parts.push('지사 공통', '지정 없음');
      }
      parts.push(ciStatusLabel(x.status));
    }
    ciInsurerList(x).forEach(function(n){ parts.push(n); });
    return ciNorm(parts.join(' '));
  }
  /* 처리 상태 필터·검색어를 적용한 목록 계산 — 담당 범위 구분 없이 전체 기준 */
  function ciView(){
    var items = state.ci.items || [];
    var statusF = state.ci.status || 'all';
    var isAdm = state.isAdmin, myKey = state.myKey;
    var pend = items.filter(function(x){ return x.status !== '완료'; }).length;
    var doneN = items.filter(function(x){ return x.status === '완료'; }).length;
    var list = items.filter(function(x){
      if(statusF === '대기') return x.status !== '완료';
      if(statusF === '완료') return x.status === '완료';
      return true;
    });
    var q = String(state.ci.query || '').trim();
    var tokens = q.split(/\s+/).map(ciNorm).filter(Boolean);
    var results = tokens.length
      ? list.filter(function(x){
          var hay = ciSearchHay(x);
          return tokens.every(function(t){ return hay.indexOf(t) >= 0; });
        })
      : list;
    return { items: items, statusF: statusF, isAdm: isAdm, myKey: myKey,
             pend: pend, doneN: doneN, list: list, results: results, q: q, tokens: tokens };
  }

  /* 한줄 사유·메모 — DB claim_submissions 에 memo 컬럼이 없거나(스키마 변경 전) 저장에 실패한}
     경우를 대비해 같은 브라우저 localStorage 에도 보관합니다(없으면 DB 값만 사용). */
  function localMemoMap(){
    try { var o = JSON.parse(localStorage.getItem(MEMO_LS_KEY) || '{}'); return (o && typeof o === 'object' && !Array.isArray(o)) ? o : {}; } catch(e){ return {}; }
  }
  function localMemoGet(id){ var o = localMemoMap(); return String(o[id] || ''); }
  function localMemoSet(id, memo){
    var o = localMemoMap();
    if(memo) o[id] = String(memo).slice(0, 60); else delete o[id];
    try { localStorage.setItem(MEMO_LS_KEY, JSON.stringify(o)); } catch(e){ /* ignore */ }
  }
  function ciMemoOf(x){ return String((x && x.memo) || '').replace(/\s+/g, ' ').trim(); }
  /* 접수 카드에 보여 줄 사유 — 직원이 적은 한줄 메모 우선, 없으면 고객이 입력한 진단명/사고 경위 */
  function ciReasonOf(x){
    var memo = ciMemoOf(x);
    if(memo) return memo;
    return claimTypeParts(x && x.claim_type).reason || '';
  }

  function ciCardHtml(x){
    var expanded = state.ci.expandedId === x.id;
    var confirming = state.ci.confirmId === x.id;
    var busy = state.ci.busyId === x.id;
    var done = x.status === '완료';
    var ag = x.agent_key ? agentByKey(x.agent_key) : null;
    var agLabel = ag ? ag.label : ((x.agent_name && x.agent_name.indexOf('지정 없음') < 0) ? x.agent_name : '지정 없음 (지사 공통)');
    var agShort = ag ? ag.label : (x.agent_key ? (x.agent_name || x.agent_key) : '지사 공통');
    var dis = busy ? ' disabled' : '';
    var faxRes = state.ci.faxResult[x.id];
    var info = ciFilesOf(x);
    var files = info.files || [];
    var multi = files.length > 1;
    var totalSize = files.reduce(function(n, f){ return n + (f.size || 0); }, 0) || x.pdf_size || 0;
    var pdfBtns;
    if(multi){
      pdfBtns = '<div class="ci-pdf-row">' + files.map(function(f, i){
        var lbl = f.insurer || insurerFromFileName(f.name) || ('파일 ' + (i + 1));
        return '<button type="button" class="ci-btn primary ci-pdf-btn" data-ci-pdf="' + esc(x.id) + '" data-ci-pdf-idx="' + i + '"' + dis + ' title="' + esc(f.name || '') + '">📄 ' + esc(lbl) + ' PDF</button>';
      }).join('') + '</div>';
    } else {
      pdfBtns = '<button type="button" class="ci-btn primary" data-ci-pdf="' + esc(x.id) + '"' + dis + '>📄 PDF 내려받기</button>';
    }
    var knownPages = (state.ci.faxPages || {})[x.id] || 0;
    var fileLine = multi
      ? ('보험사별 공식 청구서 PDF ' + files.length + '개' + (knownPages ? ' · 총 ' + knownPages + '쪽' : '') + ' · ' + esc(fmtSize(totalSize)) + ' · ' + esc(files.map(function(f){ return f.insurer || insurerFromFileName(f.name) || 'PDF'; }).join(' / ')))
      : (esc(x.pdf_name || '청구서') + (totalSize ? ' · ' + esc(fmtSize(totalSize)) : ''));
    var phone = x.phone || x.applicant_phone || x.contact || x.phone_number || x.tel || '';
    var insurersAll = ciInsurerList(x).join(', ') || '-';
    /* claim_type 문자열에 함께 저장한 설계사데이 접목 항목(사유·담보·접수 구분·의료급여·다른 보험사·신원확인증) */
    var ct = claimTypeParts(x.claim_type);
    var covTxt = ct.cov ? (ct.cov === '선택없음' ? '선택 없음' : ct.cov) : '';
    var memo = ciMemoOf(x);
    var custReason = ct.reason || '';
    var reason = memo || custReason;
    var extraInfoRows =
        (covTxt ? '<div class="ci-info-row"><dt>청구 담보</dt><dd>' + esc(covTxt) + '</dd></div>' : '') +
        (ct.hasTag ? '<div class="ci-info-row"><dt>접수 구분</dt><dd>' + esc(ct.additional ? '동일사고 추가접수' : '최초 청구') + '</dd></div>' : '') +
        (ct.med ? '<div class="ci-info-row"><dt>의료급여</dt><dd>수급권자 예</dd></div>' : '') +
        (ct.otherIns ? '<div class="ci-info-row"><dt>다른 보험사</dt><dd>같은 사고 계약 있음</dd></div>' : '') +
        (ct.idType ? '<div class="ci-info-row"><dt>신원확인증</dt><dd>' + esc(ct.idType) + '</dd></div>' : '');
    var reasonBlock = '<div class="ci-reason">' +
        '<div class="ci-reason-top">' +
          '<span class="ci-reason-tag">사유</span>' +
          '<strong class="ci-reason-big' + (reason ? '' : ' none') + '">' + esc(reason || '아직 사유가 없습니다') + '</strong>' +
          (memo && custReason && custReason !== memo ? '<span class="ci-reason-cust">고객 입력: ' + esc(custReason) + '</span>' : '') +
        '</div>' +
        '<label class="ci-memo-lab" for="ciMemo-' + esc(x.id) + '">한줄 사유 · 메모 <span>직원이 직접 적거나 고칠 수 있어요 (예: 골절, 감기)</span></label>' +
        '<div class="ci-memo-row">' +
          '<input class="ci-memo-input" id="ciMemo-' + esc(x.id) + '" data-ci-memo-input="' + esc(x.id) + '" type="text" maxlength="60" autocomplete="off"' +
            ' placeholder="' + esc(custReason || '예: 골절, 감기, 허리 통증') + '" value="' + esc(memo) + '"' + dis + '>' +
          '<button type="button" class="ci-btn primary ci-memo-save" data-ci-memo-save="' + esc(x.id) + '"' + dis + '>' + (state.ci.memoSavingId === x.id ? '저장 중…' : '저장') + '</button>' +
        '</div>' +
        (x._memoLocal ? '<p class="ci-memo-hint">이 브라우저에만 저장됨 — 같은 기기에서 새로고침해도 유지됩니다.</p>' : '') +
      '</div>';

    var detail = '';
    if(expanded){
      detail = '<div class="ci-detail" id="ci-detail-' + esc(x.id) + '">' +
        reasonBlock +
        '<dl class="ci-info">' +
          (phone ? '<div class="ci-info-row"><dt>연락처</dt><dd>' + esc(phone) + '</dd></div>' : '') +
          '<div class="ci-info-row"><dt>청구 유형</dt><dd>' + esc(ct.base || '-') + '</dd></div>' +
          extraInfoRows +
          '<div class="ci-info-row"><dt>보험사</dt><dd>' + esc(insurersAll) + '</dd></div>' +
          '<div class="ci-info-row"><dt>파일</dt><dd>' + fileLine + '</dd></div>' +
          '<div class="ci-info-row"><dt>접수 시각</dt><dd>' + esc(fmtKst(x.created_at)) + '</dd></div>' +
          '<div class="ci-info-row"><dt>담당</dt><dd>' + esc(agLabel) + '</dd></div>' +
          (faxRes ? '<div class="ci-info-row ci-fax-line"><dt>팩스</dt><dd>발송 접수 완료(시연 · 실제 API 연동 전) · ' + esc(fmtKst(faxRes.at)) + '</dd></div>' : '') +
        '</dl>' +
        '<div class="ci-actions ci-pdf-actions">' + pdfBtns + '</div>' +
        ciFaxDirHtml(x) +
        '<div class="ci-actions">' +
          '<button type="button" class="ci-btn fax" data-ci-fax="' + esc(x.id) + '"' + dis + '>📠 팩스 보내기(시연)</button>' +
          '<button type="button" class="ci-btn" data-ci-toggle="' + esc(x.id) + '"' + dis + '>' + (done ? '대기 되돌리기' : '처리 완료') + '</button>' +
          '<button type="button" class="ci-btn danger" data-ci-del="' + esc(x.id) + '"' + dis + '>삭제</button>' +
        '</div>' +
        (confirming
          ? '<div class="ci-confirm">' +
              '<p><b>이 접수를 삭제할까요?</b><br>보관된 청구서 파일' + (multi ? ' ' + files.length + '개' : '') + '과 접수 기록이 함께 삭제되며 되돌릴 수 없습니다.</p>' +
              '<div class="ci-confirm-acts">' +
                '<button type="button" class="ci-btn danger" data-ci-del-ok="' + esc(x.id) + '"' + dis + '>삭제 확인</button>' +
                '<button type="button" class="ci-btn" data-ci-del-cancel="' + esc(x.id) + '">취소</button>' +
              '</div>' +
            '</div>' : '') +
        faxPanelHtml(x) +
      '</div>';
    }

    return '<article class="ci-card' + (done ? ' done' : '') + (expanded ? ' open' : '') + '" data-ci-id="' + esc(x.id) + '">' +
      '<button type="button" class="ci-sum" data-ci-expand="' + esc(x.id) + '" aria-expanded="' + (expanded ? 'true' : 'false') + '" aria-controls="ci-detail-' + esc(x.id) + '">' +
        '<span class="ci-sum-l">' +
          '<span class="ci-sum-main">' +
            '<span class="ci-status-badge' + (done ? ' done' : '') + '">' + (done ? '완료' : '대기') + '</span>' +
            '<strong class="ci-name">' + esc(x.applicant_name || '이름 없음') + '</strong>' +
            (reason ? '<span class="ci-reason-badge" title="사유: ' + esc(reason) + '">' + esc(reason) + '</span>' : '') +
            '<span class="ci-sum-meta">' +
              '<span class="ci-ins-sum">' + esc(ciInsurerSummary(x)) + '</span>' +
              (covTxt ? '<span class="ci-cov-sum" title="청구 담보: ' + esc(covTxt) + '">담보 ' + esc(covTxt) + '</span>' : '') +
              '<span class="ci-agent-badge">👤 ' + esc(agShort) + '</span>' +
            '</span>' +
          '</span>' +
        '</span>' +
        '<span class="ci-sum-r">' +
          '<time class="ci-time">' + esc(ciShortTime(x.created_at)) + '</time>' +
          '<span class="ci-chev" aria-hidden="true">⌄</span>' +
        '</span>' +
      '</button>' +
      detail +
    '</article>';
  }

  function ciResultsHtml(d){
    if(state.ci.loading && !state.ci.loaded){
      return '<div class="ci-empty">접수된 청구서를 불러오는 중…</div>';
    }
    if(state.ci.error){
      if(state.ci.errorKind === 'not_configured'){
        return '<div class="ci-empty ci-empty-warn"><b>접수함 저장소가 아직 연결되지 않았습니다</b>' +
          '<p>관리자에게 받은 SQL 파일(<code>2026-12-29-claims-inbox.sql</code>)을 Supabase SQL Editor에서 한 번 실행하면 고객이 접수한 청구서가 이곳에 쌓입니다.</p>' +
          '<button type="button" class="ci-btn" id="ciRefreshRetry">다시 확인</button></div>';
      }
      return '<div class="ci-empty ci-empty-warn"><b>접수함을 불러오지 못했습니다</b>' +
        '<p>' + esc(state.ci.error) + '</p>' +
        '<button type="button" class="ci-btn" id="ciRefreshRetry">다시 확인</button></div>';
    }
    if(!state.ci.loaded || state.ci.loading){
      return '<div class="ci-empty">접수된 청구서를 불러오는 중…</div>';
    }
    if(d.results.length === 0){
      if(d.items.length === 0){
        return '<div class="ci-empty"><b>아직 접수된 청구서가 없습니다</b>고객이 간편청구 4단계의 [지사 담당 설계사에게 바로 접수하기]로 보내면 여기에 표시됩니다.</div>';
      }
      if(d.tokens.length){
        return '<div class="ci-empty"><b>‘' + esc(d.q) + '’ 검색 결과가 없습니다</b>다른 검색어로 찾아보거나 위의 × 버튼으로 검색어를 지워 보세요.</div>';
      }
      return '<div class="ci-empty"><b>조건에 맞는 접수된 청구서가 없습니다</b>위의 처리 상태 필터를 바꿔 보세요.</div>';
    }
    return '<div class="ci-list">' + d.results.map(ciCardHtml).join('') + '</div>';
  }

  /* 검색어 입력 시에는 결과 영역과 건수만 부분 갱신 — 입력창(포커스·한글 IME 조합)은 건드리지 않습니다 */
  function updateClaimInboxResults(){
    var box = $('claimInbox');
    if(!box || !state.staff) return;
    var d = ciView();
    var res = $('ciResults');
    if(res) res.innerHTML = ciResultsHtml(d);
    var cnt = $('ciCount');
    if(cnt){
      cnt.textContent = d.tokens.length
        ? ('검색 결과 ' + d.results.length + '건 / 전체 ' + d.items.length + '건')
        : (d.results.length + '건 / 전체 ' + d.items.length + '건');
    }
    var clr = $('ciSearchClear');
    if(clr) clr.hidden = !String(state.ci.query || '').length;
    var inp = $('ciSearch');
    if(inp && document.activeElement !== inp && inp.value !== String(state.ci.query || '')) inp.value = String(state.ci.query || '');
  }

  function clearInboxSearch(refocus){
    state.ci.query = '';
    var inp = $('ciSearch');
    if(inp) inp.value = '';
    updateClaimInboxResults();
    if(refocus && inp){ try { inp.focus(); } catch(e){ /* ignore */ } }
  }

  function renderClaimInbox(){
    var box = $('claimInbox');
    if(!box) return;
    if(!state.staff){ box.innerHTML = ''; return; }
    var d = ciView();
    var fbtn = function(attr, val, label, on){
      return '<button type="button" class="ci-fbtn' + (on ? ' on' : '') + '" ' + attr + '="' + esc(val) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + esc(label) + '</button>';
    };
    var q = String(state.ci.query || '');

    box.innerHTML =
      '<div class="ci-head">' +
        '<h2 class="ci-title">📥 접수된 청구함 <span class="ci-total">' + d.items.length + '건</span></h2>' +
        '<button type="button" class="ci-refresh" id="ciRefresh"' + (state.ci.loading ? ' disabled' : '') + '>' + (state.ci.loading ? '불러오는 중…' : '↻ 새로고침') + '</button>' +
      '</div>' +
      '<div class="ci-searchbar">' +
        '<span class="ci-search-ic" aria-hidden="true"></span>' +
        '<input type="text" class="ci-search-input" id="ciSearch" value="' + esc(q) + '" placeholder="고객명, 연락처, 보험사, 담보·사유, 담당자 검색…" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" aria-label="접수된 청구서 검색">' +
        '<button type="button" class="ci-search-clear" id="ciSearchClear" aria-label="검색어 지우기" title="검색어 지우기"' + (q ? '' : ' hidden') + '>×</button>' +
      '</div>' +
      '<div class="ci-filters">' +
        '<div class="ci-fgroup" role="group" aria-label="처리 상태">' +
          fbtn('data-ci-statusf', 'all', '전체 ' + d.items.length, d.statusF === 'all') +
          fbtn('data-ci-statusf', '대기', '대기 ' + d.pend, d.statusF === '대기') +
          fbtn('data-ci-statusf', '완료', '완료 ' + d.doneN, d.statusF === '완료') +
        '</div>' +
      '</div>' +
      '<p class="ci-count" id="ciCount" role="status" aria-live="polite"></p>' +
      '<div class="ci-results" id="ciResults"></div>';
    updateClaimInboxResults();
  }

  function ciFind(id){ return (state.ci.items || []).filter(function(x){ return x.id === id; })[0] || null; }

  async function handleClaimPdf(id, idx){
    var item = ciFind(id);
    if(!item || state.ci.busyId) return;
    state.ci.busyId = id; renderClaimInbox();
    try {
      var info = ciFilesOf(item);
      var files = info.files || [];
      var f = (idx != null && files[idx]) ? files[idx] : (files[0] || null);
      var sub = (files.length > 1 && f) ? f : null;
      var got = await DB.getClaimPdfUrl(item, sub);
      var a = document.createElement('a');
      a.href = got.url;
      a.download = got.fileName || (f && f.name) || item.pdf_name || 'claim.pdf';
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
      if(got.revoke) setTimeout(function(){ try { URL.revokeObjectURL(got.url); } catch(e) {} }, 8000);
      toast((sub && sub.insurer ? sub.insurer + ' ' : '') + '청구서 PDF를 내려받습니다.');
    } catch(err){
      console.error('[claim inbox] PDF 내려받기 실패', err);
      toast('PDF를 내려받지 못했습니다. ' + ((err && err.message) || ''), 'err');
    }
    state.ci.busyId = ''; renderClaimInbox();
  }

  async function handleClaimToggle(id){
    var item = ciFind(id);
    if(!item || state.ci.busyId) return;
    var next = item.status === '완료' ? '대기' : '완료';
    state.ci.busyId = id; state.ci.confirmId = null; state.ci.faxId = null; renderClaimInbox();
    try {
      var saved = await DB.updateClaimSubmissionStatus(id, next);
      item.status = (saved && saved.status) || next;
      item.handled_at = (saved && saved.handled_at !== undefined) ? saved.handled_at : (next === '완료' ? new Date().toISOString() : null);
      item.updated_at = (saved && saved.updated_at) || new Date().toISOString();
      toast(next === '완료' ? '처리 완료로 바꿨습니다.' : '접수 대기로 되돌렸습니다.', 'ok');
    } catch(err){
      console.error('[claim inbox] 상태 변경 실패', err);
      toast('상태를 바꾸지 못했습니다. ' + ((err && err.message) || ''), 'err');
    }
    state.ci.busyId = ''; renderClaimInbox();
    notifyClaimPending();
  }

  async function handleClaimDelete(id){
    var item = ciFind(id);
    if(!item || state.ci.busyId) return;
    state.ci.busyId = id; renderClaimInbox();
    try {
      await DB.deleteClaimSubmission(item);
      state.ci.items = (state.ci.items || []).filter(function(x){ return x.id !== id; });
      state.ci.confirmId = null;
      if(state.ci.expandedId === id) state.ci.expandedId = null;
      if(state.ci.faxId === id) state.ci.faxId = null;
      delete state.ci.faxResult[id]; delete state.ci.faxPages[id];
      toast('삭제했습니다. 청구서 파일과 접수 기록을 함께 지웠습니다.', 'ok');
    } catch(err){
      console.error('[claim inbox] 삭제 실패', err);
      state.ci.confirmId = null;
      toast('삭제하지 못했습니다. ' + ((err && err.message) || ''), 'err');
    }
    state.ci.busyId = ''; renderClaimInbox();
    notifyClaimPending();
  }

  /* 접수 카드의 한줄 사유·메모 저장 — DB(claim_submissions.memo 컬럼이 있을 때) 또는 이 브라우저(localStorage)
     · 저장 후 카드가 다시 그려져도 펼쳐진 상태(expandedId)를 유지하고 입력창에 포커스를 돌려 줍니다.
     · 사유 입력값은 검색(#ciSearch)·접힌 요약 배지·펼친 상단 사유 영역에 바로 반영됩니다. */
  async function handleClaimMemoSave(id){
    var item = ciFind(id);
    if(!item || state.ci.memoSavingId) return;
    var inp = qs('[data-ci-memo-input="' + id + '"]');
    if(!inp) return;
    var memo = String(inp.value || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if(memo === ciMemoOf(item) && !item._memoLocal){
      toast(memo ? '이미 저장된 사유입니다.' : '사유가 비어 있습니다. 예: 골절, 감기', 'info');
      return;
    }
    state.ci.memoSavingId = id;
    var btn = qs('[data-ci-memo-save="' + id + '"]');
    if(btn){ btn.disabled = true; btn.textContent = '저장 중…'; }
    try {
      var res = await DB.saveClaimMemo(id, memo);
      var stored = (res && res.stored) || 'local';
      item.memo = (res && res.memo != null) ? String(res.memo) : memo;
      if(stored === 'local'){
        item._memoLocal = true;
        localMemoSet(id, item.memo);
      } else {
        delete item._memoLocal;
        localMemoSet(id, '');
      }
      toast(item.memo ? '사유 · 한줄 메모를 저장했습니다.' : '사유 · 한줄 메모를 지웠습니다.', 'ok');
    } catch(err){
      console.error('[claim inbox] 사유·메모 저장 실패', err);
      toast('사유 · 메모를 저장하지 못했습니다. ' + ((err && err.message) || ''), 'err');
      /* DB 저장 실패 시에도 같은 브라우저에는 남겨 둡니다 */
      item.memo = memo;
      item._memoLocal = true;
      localMemoSet(id, memo);
    }
    state.ci.memoSavingId = '';
    renderClaimInbox();
    var inp2 = qs('[data-ci-memo-input="' + id + '"]');
    if(inp2){ try { inp2.focus(); } catch(e) { /* ignore */ } }
  }

  on('claimInbox', 'click', function(e){
    if(!state.staff) return;
    var t = e.target;
    var b;
    if((b = t.closest('#ciSearchClear'))){ clearInboxSearch(true); return; }
    if((b = t.closest('[data-ci-memo-save]'))){ handleClaimMemoSave(b.dataset.ciMemoSave); return; }
    if((b = t.closest('[data-ci-expand]'))){
      var eid = b.dataset.ciExpand;
      state.ci.expandedId = (state.ci.expandedId === eid) ? null : eid;
      state.ci.confirmId = null;
      renderClaimInbox();
      return;
    }
    if((b = t.closest('[data-ci-statusf]'))){ state.ci.status = b.dataset.ciStatusf || 'all'; state.ci.confirmId = null; renderClaimInbox(); return; }
    if(t.closest('#ciRefresh') || t.closest('#ciRefreshRetry')){ loadClaimInbox(true); return; }
    if((b = t.closest('[data-ci-pdf]'))){ handleClaimPdf(b.dataset.ciPdf, b.dataset.ciPdfIdx != null ? Number(b.dataset.ciPdfIdx) : null); return; }
    if((b = t.closest('[data-ci-copy]'))){ handleCiCopy(b); return; }
    if((b = t.closest('[data-ci-fax]'))){ openFaxPanel(b.dataset.ciFax); return; }
    if((b = t.closest('[data-ci-fax-close]'))){ if(state.ci.faxBusy) return; state.ci.faxId = null; renderClaimInbox(); return; }
    if((b = t.closest('[data-ci-fax-go]'))){ handleFaxSimulate(b.dataset.ciFaxGo); return; }
    if((b = t.closest('[data-ci-toggle]'))){ handleClaimToggle(b.dataset.ciToggle); return; }
    if((b = t.closest('[data-ci-del]'))){ state.ci.confirmId = b.dataset.ciDel; renderClaimInbox(); return; }
    if((b = t.closest('[data-ci-del-cancel]'))){ state.ci.confirmId = null; renderClaimInbox(); return; }
    if((b = t.closest('[data-ci-del-ok]'))){ handleClaimDelete(b.dataset.ciDelOk); return; }
  });

  /* 검색 입력 — 결과 영역(#ciResults)·건수만 부분 갱신해 포커스와 한글 IME 조합이 끊기지 않게 합니다 */
  on('claimInbox', 'input', function(e){
    if(e.target && e.target.id === 'ciSearch'){
      state.ci.query = e.target.value;
      updateClaimInboxResults();
    }
  });
  on('claimInbox', 'keydown', function(e){
    if(e.target && e.target.id === 'ciSearch' && e.key === 'Escape' && state.ci.query){
      e.preventDefault();
      clearInboxSearch(true);
      return;
    }
    /* 한줄 사유·메모 입력창에서 Enter → 저장 */
    if(e.target && e.target.hasAttribute && e.target.hasAttribute('data-ci-memo-input') && e.key === 'Enter'){
      e.preventDefault();
      handleClaimMemoSave(e.target.getAttribute('data-ci-memo-input'));
    }
  });

  /* ------------------------------------------------------------------ */
  /* 로그인 분기 — 고객(비로그인)은 PDF 저장(무료)만 / 직원은 PDF 저장·자동 팩스(준비중)·📥 접수함 */
  /* ------------------------------------------------------------------ */
  function setStaff(on, session){
    state.staff = !!on;
    state.session = state.staff ? (session || (window.DB && DB.getSession ? DB.getSession() : null)) : null;
    if(ROOT) ROOT.setAttribute('data-staff', state.staff ? '1' : '0');
    if(state.staff){
      var s = state.session || {};
      state.isAdmin = s.role === 'admin';
      state.myKey = mySessionKey(s);
    } else {
      state.isAdmin = false;
      state.myKey = '';
      state.linkPick = '';
      state.ci.items = [];
      state.ci.loaded = false;
      state.ci.loading = false;
      state.ci.error = ''; state.ci.errorKind = '';
      state.ci.confirmId = null; state.ci.busyId = '';
      state.ci.faxId = null; state.ci.faxBusy = false; state.ci.faxPages = {}; state.ci.faxDetail = {}; state.ci.faxResult = {};
      state.ci.status = 'all';
      state.ci.query = ''; state.ci.expandedId = null;
      var inboxBox = $('claimInbox');
      if(inboxBox) inboxBox.innerHTML = '';
      notifyClaimPending();
    }
    qsa('.claim-staff-only').forEach(function(el){ el.hidden = !state.staff; });
    syncMyLinkUi();
    if(!state.staff){
      setMode('1');
    } else {
      applyModeVisibility();
      if(state.mode === 'inbox'){ loadClaimInbox(); }
      else if(state.step === 4){ renderStep4(); }
    }
  }
  /* 초기화 — 보험사 목록을 가장 먼저 그립니다. 뒤 단계에서 일부 요소가 없어 오류가 나도
     목록·검색은 그대로 살아 있게 단계별로 try/catch로 감쌉니다. */
  try {
    renderInsCats();
    renderInsurers();
  } catch(err){
    console.error('[claim] 보험사 목록 초기화 실패', err);
  }
  try {
    syncTypeUi();
    state.coverages = DEFAULT_COVERAGES.slice();
    state.signDate = isoToday();
    if($('fSignDate')) $('fSignDate').value = state.signDate;
    if($('chkConsentReq')) $('chkConsentReq').checked = state.consentReq !== false;
    if($('chkConsentOpt')) $('chkConsentOpt').checked = state.consentOpt !== false;
    if($('chkOtherIns')) $('chkOtherIns').checked = !!state.otherIns;
    syncCoverageUi();
    syncPickUi();
    syncIdNote();
    setAgentParam('');
    setStaff(false);
    paintSigBlank();
    paintBenSigBlank();
    renderFileList();
    syncSpecialUi();
    setMode('1');
    refreshStepper();
  } catch(err){
    console.error('[claim] 간편청구 초기화 일부 실패', err);
  }

  /* 초기화가 끝난 뒤 준비 완료 표시 — page 쪽 복구 스크립트가 이 값을 보고 정상/오류를 판단합니다 */
  window.PRIME_CLAIM = {
    setStaff: setStaff,
    setMode: setMode,
    setAgentParam: setAgentParam,
    getState: function(){ return state; }
  };

})();
