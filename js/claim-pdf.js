/* ─────────────────────────────────────────────────────────────
   공식 보험금 청구서 PDF 생성기 — 설계사데이 34개사 (브라우저 안에서만 조립 · 서버 전송 0)

   · 양식: assets/forms/<보험사id>.pdf — 각 보험사 공식 PDF 에서 청구서·동의서 쪽만 추린 원본
     (지급절차 안내·작성예시 등 청구서가 아닌 뒷장은 이미 제외된 34개 파일)
   · 좌표: js/claim-forms-data.js (설계사데이 js/claim-forms.js 의 좌표를 그대로 이식 ·
     A4 595.276×841.89pt, 왼쪽 위 기준 y=글자 기준선 → PDF 아래 기준으로 변환)
   · 폰트: assets/fonts/NanumGothic.ttf (pdf-lib + fontkit 로 임베드)
   · 서명: Canvas 서명을 흰 배경 제거·여백 잘라내기한 PNG 를 서명란에 합성.
     피보험자(법정대리인) 서명과 보험수익자 서명은 서로 다른 칸에 따로 찍습니다.
   · 첨부: 3단계에서 올린 이미지(JPG/PNG)·PDF 를 뒤 페이지로 합침 (선명 보정 ON/OFF 반영된 dataUrl)
   · 한 보험사 PDF 만 필요할 때만 그 보험사의 양식을 fetch 합니다(전 보험사 선로딩 없음).
   ───────────────────────────────────────────────────────────── */
(function (global) {
  'use strict';

  var A4W = 595.276, A4H = 841.89;
  var INK, CHECK, WHITE, BAND;

  var tplCache = {};     // insId -> Promise<Uint8Array>
  var fontCache = null;

  function getLib() {
    if (!global.PDFLib) throw new Error('pdf-lib 라이브러리를 불러오지 못했습니다.');
    if (!INK) {
      INK = global.PDFLib.rgb(0.08, 0.10, 0.16);
      CHECK = global.PDFLib.rgb(0.10, 0.15, 0.45);
      WHITE = global.PDFLib.rgb(1, 1, 1);
      BAND = global.PDFLib.rgb(0.32, 0.25, 0.12);
    }
    return global.PDFLib;
  }

  function metaOf(insId) {
    var list = global.CLAIM_FORMS_INFO || [];
    for (var i = 0; i < list.length; i++) { if (list[i].id === insId) return list[i]; }
    return null;
  }

  function pad2(n) { return String(n).length < 2 ? '0' + n : String(n); }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function dateStamp(iso) {
    var p = String(iso || todayISO()).split('-');
    return p[0] + pad2(p[1] || '') + pad2(p[2] || '');
  }
  function txt(v) { return String(v == null ? '' : v).trim(); }

  function dataUrlToBytes(url) {
    var i = url.indexOf(',');
    var b64 = url.slice(i + 1);
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var k = 0; k < bin.length; k++) out[k] = bin.charCodeAt(k);
    return out;
  }

  async function fetchBytes(url) {
    var r = await fetch(url);
    if (!r.ok) throw new Error('파일을 불러오지 못했습니다: ' + url);
    return new Uint8Array(await r.arrayBuffer());
  }

  function getTemplate(insId) {
    if (!tplCache[insId]) {
      tplCache[insId] = fetchBytes('assets/forms/' + insId + '.pdf').catch(function (e) {
        delete tplCache[insId];
        throw e;
      });
    }
    return tplCache[insId];
  }
  async function getFontBytes() {
    if (fontCache) return fontCache;
    fontCache = await fetchBytes('assets/fonts/NanumGothic.ttf');
    return fontCache;
  }

  /* ---------- 설계사데이 값 매핑 (claim-engine.js 의 fieldVal/cond 를 그대로 이식) ---------- */
  function isDiff(S) {
    if (S.claimant_same !== false) return false;
    var c = txt(S.claimant);
    return !!c && c !== txt(S.name);
  }
  function covOn(x, S) {
    var list = S.coverages || [];
    return list.indexOf(x) >= 0 || (x === '장해' && list.indexOf('후유장해') >= 0);
  }
  /* 청구 유형(단일·중복 선택) → 공식 양식 사고유형 표기 목록
     · 질병 → disease, 상해 → injury, 교통사고 → traffic, 치아 → disease(공식 양식에 치아 칸이 없어 질병으로)
     · 배상·재물(liability)·펫(pet)은 사고유형(질병·상해·교통상해) 칸이 없어 빈 값으로 둠 */
  var CLAIM_TYPE_TO_FORM = { disease: 'disease', injury: 'injury', auto: 'traffic', dental: 'disease', liability: '', pet: '' };
  function claimTypeIdsOf(opts) {
    var ids = [];
    if (opts && Array.isArray(opts.claimTypes) && opts.claimTypes.length) ids = opts.claimTypes.slice();
    else if (opts && opts.claimType) ids = [opts.claimType];
    if (!ids.length) ids = ['disease'];
    return ids;
  }
  function claimFormTypesOf(opts) {
    var ids = claimTypeIdsOf(opts), out = [];
    ids.forEach(function (id) {
      var m = CLAIM_TYPE_TO_FORM.hasOwnProperty(id) ? CLAIM_TYPE_TO_FORM[id] : 'disease';
      if (m && out.indexOf(m) < 0) out.push(m);
    });
    return out;
  }

  function condOK(c, S) {
    if (!c) return true;
    for (var k in c) {
      if (!Object.prototype.hasOwnProperty.call(c, k)) continue;
      var v = c[k];
      if (k === 'claim') { if ((S.claim_types || [S.claim_type]).indexOf(v) < 0) return false; continue; }
      if (k === 'traffic' && ((S.claim_types || [S.claim_type]).indexOf('traffic') >= 0) !== !!v) return false;
      if (k === 'cv' && !covOn(v, S)) return false;
      if (k === 'cvAny' && !(v || []).some(function (x) { return covOn(x, S); })) return false;
      if (k === 'cvNone' && (v || []).some(function (x) { return covOn(x, S); })) return false;
      if (k === 'claimantDiff' && isDiff(S) !== !!v) return false;
      if (k === 'legalRep' && !!S.legal_rep !== !!v) return false;
      if (k === 'med' && !!S.med !== !!v) return false;
      if (k === 'additional' && !!S.additional !== !!v) return false;
      if (k === 'other_ins' && !!S.other_ins !== !!v) return false;
      if (k === 'same' && !!S.contractor_same !== !!v) return false;
      if (k === 'consent' && !(v === 'req' ? S.consent_req : S.consent_opt)) return false;
      if (k === 'idType' && S.id_type !== v) return false;
    }
    return true;
  }

  function hospitalParts(S) {
    var s = txt(S.hospital);
    if (!s) return ['', '', ''];
    var name = s, dept = '';
    var m = s.match(/^(\S.*?)\s+(\S*과)$/);
    if (m && m[1]) { name = m[1]; dept = m[2]; }
    var full = name;
    var n2 = name.replace(/\s*병원$/, '');
    if (n2) name = n2;
    var d2 = dept.replace(/\s*과$/, '');
    if (dept && d2) dept = d2;
    return [name, dept, full];
  }

  function fieldVal(k, S, op) {
    var legalSlot = !!(op && op.if && op.if.legalRep);
    switch (k) {
      case 'insured_name': return S.name;
      case 'agent_name': return S.agent_name || '';
      case 'addr': return S.addr || '';
      case 'holder_rrn':
        return String(S.hrrn || '').replace(/\D/g, '') || S.rrn;
      case 'holder_rrn_text':
        var hd = String(S.hrrn || '').replace(/\D/g, '') || String(S.rrn || '').replace(/\D/g, '');
        return hd.length > 6 ? hd.slice(0, 6) + '-' + hd.slice(6) : hd;
      case 'hospital_only': return hospitalParts(S)[0];
      case 'hospital_full': return hospitalParts(S)[2];
      case 'hospital_dept': return hospitalParts(S)[1];
      case 'hospital_dept_full':
        var hd2 = txt(S.hospital);
        var md = hd2.match(/^(\S.*?)\s+(\S*과)$/);
        return md && md[2] ? md[2] : '';
      case 'insured_job': return S.job || '';
      case 'insured_phone': return S.phone || '';
      case 'insured_rrn': return S.rrn || '';
      case 'insured_birth6':
        var b6 = String(S.rrn || '').replace(/\D/g, '');
        if (b6.length < 7) return b6;
        return b6.slice(0, 6) + '-' + b6.charAt(6);
      case 'sign_year': return String(S.sign_date || '').slice(0, 4);
      case 'sign_month': return String(S.sign_date || '').slice(5, 7);
      case 'sign_day': return String(S.sign_date || '').slice(8, 10);
      case 'contractor_name': return S.contractor_same ? S.name : S.cname;
      case 'contractor_rrn': return S.contractor_same ? S.rrn : S.crrn;
      case 'claimant_rrn':
        if (legalSlot) return '';
        return isDiff(S) ? (S.claimant_rrn || '') : S.rrn;
      case 'insured_rrn_front': return String(S.rrn || '').replace(/\D/g, '').slice(0, 6);
      case 'insured_rrn_back': return String(S.rrn || '').replace(/\D/g, '').slice(6, 13);
      case 'claimant_rrn_front':
        var crf = String((!legalSlot && isDiff(S)) ? (S.claimant_rrn || '') : (legalSlot ? '' : (S.rrn || ''))).replace(/\D/g, '');
        return crf.slice(0, 6);
      case 'claimant_rrn_back':
        var crb = String((!legalSlot && isDiff(S)) ? (S.claimant_rrn || '') : (legalSlot ? '' : (S.rrn || ''))).replace(/\D/g, '');
        return crb.slice(6, 13);
      case 'claimant_phone':
        return (!legalSlot && isDiff(S)) ? (S.claimant_phone || '') : (S.phone || '');
      case 'insured_name_echo': return S.name;
      case 'id_license_no': return S.id_type === '운전면허증' ? (S.id_license_no || '') : '';
      case 'id_license_serial': return S.id_type === '운전면허증' ? (S.id_license_serial || '') : '';
      case 'id_issue_text': return S.id_type === '주민등록증' ? String(S.id_issue_date || '') : '';
      case 'id_issue_y':
      case 'id_issue_m':
      case 'id_issue_d':
        if (S.id_type !== '주민등록증') return '';
        var idp = String(S.id_issue_date || '').split('-');
        var idi = k === 'id_issue_y' ? 0 : (k === 'id_issue_m' ? 1 : 2);
        return (idp[idi] || '').replace(/^0+(?=\d)/, '');
      case 'claimant':
        if (legalSlot) return S.legal_rep_name || '';
        return isDiff(S) ? (S.claimant || '') : S.name;
      case 'acc_y': return S.acc_y || '';
      case 'acc_m': return S.acc_m || '';
      case 'acc_d': return S.acc_d || '';
      case 'acc_date_kr':
        var ay = txt(S.acc_y), am = txt(S.acc_m), ad = txt(S.acc_d);
        if (!ay && !am && !ad) return '';
        var kr = [];
        if (ay) kr.push(ay + '년');
        if (am) kr.push(parseInt(am, 10) + '월');
        if (ad) kr.push(parseInt(ad, 10) + '일');
        return kr.join(' ');
      case 'acc_date_dot':
        var ay3 = txt(S.acc_y), am3 = txt(S.acc_m), ad3 = txt(S.acc_d);
        if (!ay3 && !am3 && !ad3) return '';
        var dt3 = [];
        if (ay3) dt3.push(ay3);
        if (am3) dt3.push(pad2(parseInt(am3, 10)));
        if (ad3) dt3.push(pad2(parseInt(ad3, 10)));
        return dt3.join('.');
      case 'accident_place': return S.place || '';
      case 'place_desc':
        var pp = txt(S.place), dd = txt(S.desc);
        return [pp, dd].filter(function (v) { return v; }).join(' / ');
      case 'accident_desc': return S.desc || '';
      case 'accident_desc_full':
        var segs = [txt(S.desc), txt(S.hospital)];
        var dx = txt(S.diagnosis);
        if (dx) segs.push('진단: ' + dx);
        return segs.filter(function (v) { return v; }).join(' / ');
      case 'hospital': return S.hospital || '';
      case 'diagnosis': return S.diagnosis || '';
      case 'bank': return S.bank || '';
      case 'bank_short': return String(S.bank || '').replace(/\s*은행$/, '').trim();
      case 'account': return S.account || '';
      case 'holder': return S.holder || '';
      case 'agent_contact_line':
        var t = [S.agent_name, S.agent_phone].filter(function (v) { return v && String(v).trim(); }).join(' ');
        return t ? '청구관련연락처 : ' + t : '';
      case 'agent_contact_label':
        var an = txt(S.agent_name), ap = txt(S.agent_phone);
        if (!an && !ap) return '';
        return an ? '청구관련연락처 : ' + an : '청구관련연락처';
      case 'agent_contact_tel': return txt(S.agent_phone);
      case 'lit_relation': case 'lit_rel': case 'lit_year': case 'lit_month': case 'lit_day':
        return '';
    }
    return S[k] != null ? String(S[k]) : '';
  }

  function hexColor(lib, hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!m) return INK;
    var n = parseInt(m[1], 16);
    return lib.rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
  }

  function fitSize(text, size, width, font, min) {
    if (!width || !text) return size;
    var w = font.widthOfTextAtSize(text, size);
    if (w <= width) return size;
    return Math.max(min || 5, Math.round(size * width / w * 10) / 10);
  }

  /* 긴 문장을 정해진 폭에 맞춰 여러 줄로 나눔 (claim-engine.js wrapText 이식) */
  function wrapText(text, maxW, sz, maxLines, font) {
    var t = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    if (!t) return [];
    var lines = [], cur = '';
    for (var i = 0; i < t.length; i++) {
      var ch = t.charAt(i);
      var next = cur + ch;
      if (cur && font.widthOfTextAtSize(next, sz) > maxW) {
        lines.push(cur);
        if (lines.length >= maxLines - 1) {
          lines.push(t.slice(i).replace(/^\s+/, ''));
          return lines;
        }
        cur = (ch === ' ') ? '' : ch;
      } else {
        cur = next;
      }
    }
    if (cur) lines.push(cur);
    return lines;
  }
  function fitLine(text, maxW, sz, font) {
    if (font.widthOfTextAtSize(text, sz) <= maxW) return text;
    var t = text;
    while (t.length > 1 && font.widthOfTextAtSize(t + '…', sz) > maxW) t = t.slice(0, -1);
    return t + '…';
  }

  /* 청구 담보 7종 — 설계사데이 기본값(실손·입원·진단). 화면에서 고른 값이 없으면(옵션 미전달) 기존과 같은 기본값을 씁니다.
     배열이 빈 [] 로 오면 '선택 없음(담보 체크 항목 비움)'을 뜻합니다. */
  var DEFAULT_COVERAGES = ['실손', '입원', '진단'];
  var COVERAGE_IDS = ['실손', '입원', '통원', '진단', '수술', '사망', '장해', '후유장해'];
  function coveragesOf(opts) {
    if (!opts || !Array.isArray(opts.coverages)) return DEFAULT_COVERAGES.slice();
    var out = [];
    opts.coverages.forEach(function (x) {
      var v = txt(x);
      if (v === '후유장해') v = '장해';
      if (COVERAGE_IDS.indexOf(v) >= 0 && out.indexOf(v) < 0) out.push(v);
    });
    return out;
  }

  /* claim-app 상태(opts) → 설계사데이 S */
  function buildS(opts) {
    var formTypes = claimFormTypesOf(opts);
    var signDate = /^\d{4}-\d{2}-\d{2}$/.test(opts.signDate || '') ? opts.signDate : todayISO();
    var accM = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(opts.accidentDate || ''));
    var rrnFront = String(opts.birth || '').replace(/\D/g, '').slice(0, 6);
    var rrnBack = String(opts.rrnBack || '').replace(/\D/g, '').slice(0, 7);
    var insuredName = txt(opts.name);
    var minor = !!opts.minor;
    /* 법정대리인 성명은 선택 — 비워두면 다른 이름으로 대신 채우지 않고 빈칸으로 둡니다. */
    var legalName = minor ? txt(opts.legalRepName) : '';
    var partiesDiff = !!opts.partiesDifferent;
    var contractorName = txt(opts.contractorName);
    var contractorDiff = partiesDiff && !!contractorName && contractorName !== insuredName;
    var contractorRrn = contractorDiff
      ? (String(opts.contractorBirth || '').replace(/\D/g, '').slice(0, 6) + String(opts.contractorRrnBack || '').replace(/\D/g, '').slice(0, 7))
      : '';
    var beneficiaryName = txt(opts.beneficiaryName);
    var benefDiff = partiesDiff && !!beneficiaryName && beneficiaryName !== insuredName;
    var holderInput = txt(opts.holderName);
    var holderName = partiesDiff ? (holderInput || beneficiaryName || insuredName) : insuredName;
    /* claim-app 2단계의 '미성년자(자녀) 청구 — 법정대리인 작성' 은 설계사데이에서
       청구인(수익자)=법정대리인 + 법정대리인 동의란 체크와 같은 상태입니다. */
    var claimantDiff = benefDiff || minor;
    var claimantName = benefDiff ? beneficiaryName : (minor ? legalName : insuredName);
    return {
      name: insuredName, job: '', rrn: rrnFront + rrnBack, phone: opts.phone || '', addr: '',
      contractor_same: !contractorDiff, cname: contractorDiff ? contractorName : '', crrn: contractorRrn,
      claim_type: formTypes[0] || '',
      claim_types: formTypes,
      additional: !!opts.additional, other_ins: !!(opts.otherIns != null ? opts.otherIns : opts.other_ins),
      acc_y: accM ? accM[1] : '', acc_m: accM ? accM[2] : '', acc_d: accM ? accM[3] : '',
      place: txt(opts.accidentPlace), hospital: txt(opts.hospital), diagnosis: txt(opts.diagnosis), desc: txt(opts.accidentDesc),
      coverages: coveragesOf(opts), med: !!opts.med,
      bank: txt(opts.bank), account: opts.account || '', holder: holderName,
      hrrn: String(opts.holderRrn != null ? opts.holderRrn : (opts.hrrn || '')).replace(/\D/g, '').slice(0, 13),
      sign_date: signDate,
      claimant_same: !claimantDiff, claimant: claimantName, claimant_rrn: '', claimant_phone: opts.phone || '',
      legal_rep: minor, legal_rep_name: legalName,
      id_type: txt(opts.idType), id_issue_date: txt(opts.idIssueDate), id_license_no: txt(opts.idLicenseNo), id_license_serial: txt(opts.idLicenseSerial),
      consent_req: opts.consentReq !== false, consent_opt: opts.consentOpt !== false,
      agent_name: '', agent_phone: '',
      _benefDiff: benefDiff, _minor: minor
    };
  }

  /* ---------- 공식 청구서 PDF 조립 ---------- */
  async function buildOfficialPdf(insId, opts) {
    var meta = metaOf(insId);
    if (!meta) throw new Error('알 수 없는 보험사입니다: ' + insId);
    var data = (global.CLAIM_FORMS_OPS || {})[insId];
    if (!data) throw new Error(meta.name + ' 청구서 좌표 데이터가 없습니다.');
    var lib = getLib();
    var PDFDocument = lib.PDFDocument;
    var fontkit = global.fontkit;
    if (!fontkit) throw new Error('fontkit(글꼴 처리)을 불러오지 못했습니다.');
    var signBytes = null;
    if (opts) {
      if (opts.signPngBytes && opts.signPngBytes.length) signBytes = opts.signPngBytes;
      else if (opts.signatureDataUrl) signBytes = dataUrlToBytes(opts.signatureDataUrl);
    }
    var hasSign = !!(signBytes && signBytes.length);

    var S = buildS(opts);
    var signDate = S.sign_date;

    var tpl = await getTemplate(insId);
    var pdf = await PDFDocument.load(tpl);
    /* 양식 PDF 는 이미 청구서·동의서 쪽만 추려 둔 34개 파일 — 혹시 남는 뒤쪽 안내쪽이 있으면 제거 */
    var keepFormPages = meta.formPages || pdf.getPageCount();
    if (!data || !Object.keys(data).length) keepFormPages = pdf.getPageCount();
    for (var dropPage = pdf.getPageCount() - 1; dropPage >= keepFormPages; dropPage--) pdf.removePage(dropPage);

    pdf.registerFontkit(fontkit);
    var fontBytes = await getFontBytes();
    var font = await pdf.embedFont(fontBytes, { subset: false });
    var sigImg = hasSign ? await pdf.embedPng(signBytes) : null;
    var benSigImg = null;
    if (opts.beneficiarySignatureDataUrl) {
      benSigImg = await pdf.embedPng(dataUrlToBytes(opts.beneficiarySignatureDataUrl));
    } else if (opts.beneficiarySignPngBytes && opts.beneficiarySignPngBytes.length) {
      benSigImg = await pdf.embedPng(opts.beneficiarySignPngBytes);
    }

    var notes = [];
    var typeIds = claimTypeIdsOf(opts);
    var hasType = function (id) { return typeIds.indexOf(id) >= 0; };
    if (hasType('dental')) notes.push('치아 청구는 공식 양식의 사고유형 중 [질병]에 체크했습니다.');
    if (hasType('liability') || hasType('pet')) {
      if (S.claim_types.length) notes.push('배상·재물·펫 유형은 공식 양식의 사고유형(상해·질병·교통상해)에 해당하는 칸이 없어 그 유형은 따로 표시하지 않았습니다.');
      else notes.push('공식 양식의 사고유형(상해·질병·교통상해)에 해당하는 칸이 없어 사고유형 표시는 비워 두었습니다.');
    }
    if (S.coverages.length) notes.push('청구 담보(' + S.coverages.join('·') + ')를 공식 청구서의 담보 체크 항목에 체크했습니다.');
    else notes.push('청구 담보를 선택하지 않아 공식 청구서의 담보 체크 항목은 비워 두었습니다(출력 후 직접 체크).');
    if (S.additional) notes.push('접수 구분을 동일사고 추가접수로 체크했습니다.');
    if (S.med) notes.push('의료급여 수급권자 “예”로 체크했습니다.');
    if (S.other_ins) notes.push('다른 보험사 같은 사고 계약 “있음”으로 체크했습니다.');
    if (S.id_type) notes.push('신원확인증: ' + S.id_type + (S.id_type === '주민등록증' && S.id_issue_date ? ' (발급일 ' + S.id_issue_date + ')' : '') + '을 해당 칸에 찍었습니다.');
    if (!S.consent_req) notes.push('필수 동의서 항목 체크를 꺼 해당 칸은 비워 두었습니다(출력 후 직접 확인·서명).');
    if (!S.consent_opt) notes.push('선택 동의서 항목 체크를 꺼 해당 칸은 비워 두었습니다.');
    if (!hasSign) notes.push('자필 서명이 없어 서명 칸은 비워 두었습니다(출력 후 직접 서명).');
    if (S._minor) notes.push(S.legal_rep_name
      ? '법정대리인(성명)·(서명) 칸에는 ' + S.legal_rep_name + ' 성명과 서명을 찍었습니다.'
      : '법정대리인 성명을 비워 두어 법정대리인(성명) 칸은 빈칸으로 두었습니다.');
    if (S._benefDiff) {
      notes.push(benSigImg
        ? '보험수익자(성명)·(서명) 칸에는 ' + txt(opts.beneficiaryName) + ' 성명과 보험수익자 자필 서명을 피보험자 서명과 따로 찍었습니다.'
        : '보험수익자 서명이 없어 보험수익자(서명) 칸은 비워 두었습니다(피보험자 서명으로 대신 찍지 않음).');
    }

    for (var pkey in data) {
      if (!Object.prototype.hasOwnProperty.call(data, pkey)) continue;
      var pno = parseInt(pkey, 10);
      if (isNaN(pno) || pno < 0 || pno >= pdf.getPageCount()) continue;
      var page = pdf.getPage(pno);
      var W = page.getWidth(), H = page.getHeight();
      var sx = W / A4W, sy = H / A4H;
      var ops = data[pkey] || [];
      for (var i = 0; i < ops.length; i++) {
        var op = ops[i];
        if (!condOK(op.if, S)) continue;
        var t = op.t;

        if (t === 'wipe') {
          page.drawRectangle({
            x: op.x * sx, y: H - (op.y + op.h) * sy,
            width: op.w * sx, height: op.h * sy, color: WHITE
          });
          continue;
        }

        if (t === 'chk') {
          var csz = op.sz || 9;
          var th = Math.max(0.9, csz * 0.12);
          var ax = op.x * sx, ay = H - (op.y - csz * 0.38) * sy;
          var bx = (op.x + csz * 0.30) * sx, by = H - op.y * sy;
          var cx2 = (op.x + csz * 0.92) * sx, cy2 = H - (op.y - csz * 0.92) * sy;
          page.drawLine({ start: { x: ax, y: ay }, end: { x: bx, y: by }, thickness: th, color: CHECK });
          page.drawLine({ start: { x: bx, y: by }, end: { x: cx2, y: cy2 }, thickness: th, color: CHECK });
          continue;
        }

        if (t === 'sig') {
          /* 서명 칸 분리 —
             · 법정대리인 동의란(if.legalRep): 메인 패드(미성년자 청구면 법정대리인 서명)
             · 수익자(청구인) 서명란(who:'claimant'): 수익자가 피보험자와 다르면 수익자 서명 패드,
               아니면(본인 청구·법정대리인 청구) 메인 패드 서명을 그대로 씁니다. */
          var isLegalSlot = !!(op.if && op.if.legalRep);
          var whoImg = sigImg;
          if (!isLegalSlot && op.who === 'claimant' && S._benefDiff) whoImg = benSigImg;
          if (!whoImg) continue;
          var ratio = whoImg.width / whoImg.height;
          var bw2 = op.w * sx, bh2 = op.h * sy;
          var dw2 = bw2, dh2 = bh2;
          if (bw2 / bh2 > ratio) dw2 = bh2 * ratio; else dh2 = bw2 / ratio;
          page.drawImage(whoImg, {
            x: op.x * sx + (bw2 - dw2) / 2,
            y: H - (op.y * sy + op.h * sy) + (bh2 - dh2) / 2,
            width: dw2, height: dh2
          });
          continue;
        }

        if (t === 'para') {
          var pv = String(fieldVal(op.k, S, op) == null ? '' : fieldVal(op.k, S, op)).replace(/\s+/g, ' ').trim();
          if (!pv) continue;
          var cnt = op.lines || 2;
          var psz = op.sz || 8;
          var pl = wrapText(pv, op.w, psz, cnt, font);
          if (op.clip && pl.length) {
            while (psz > 5.2 && font.widthOfTextAtSize(pl[pl.length - 1], psz) > op.w) {
              psz = Math.round((psz - 0.3) * 10) / 10;
              pl = wrapText(pv, op.w, psz, cnt, font);
            }
            if (font.widthOfTextAtSize(pl[pl.length - 1], psz) > op.w) pl[pl.length - 1] = fitLine(pl[pl.length - 1], op.w, psz, font);
          }
          for (var li = 0; li < cnt; li++) {
            var line = pl[li] || '';
            if (!line) continue;
            var ly = op.y + li * (op.lh || op.sz * 1.25);
            var lsz = fitSize(line, psz, op.w ? op.w * sx : 0, font);
            if (op.bg) {
              var lw = op.bw ? op.bw : font.widthOfTextAtSize(line, lsz);
              page.drawRectangle({
                x: (op.x - 0.8) * sx, y: H - (ly - lsz * 1.05 + lsz * 1.3) * sy,
                width: (lw + 1.6) * sx, height: (lsz * 1.3) * sy, color: WHITE
              });
            }
            page.drawText(String(line), {
              x: op.x * sx, y: H - ly * sy, size: lsz, font: font,
              color: op.fill ? hexColor(lib, op.fill) : INK
            });
          }
          continue;
        }

        if (t === 'digits') {
          var dg = String(fieldVal(op.k, S, op) || '').replace(/\D/g, '');
          if (!dg) continue;
          var xsArr = op.xs || [];
          for (var d = 0; d < xsArr.length && d < dg.length; d++) {
            var ch = dg.charAt(d);
            var dsz2 = op.sz || 9;
            var cw = font.widthOfTextAtSize(ch, dsz2);
            page.drawText(ch, { x: xsArr[d] * sx - cw / 2, y: H - op.y * sy, size: dsz2, font: font, color: INK });
          }
          continue;
        }

        if (t === 'rrn') {
          var digits = String(fieldVal(op.k, S, op) || '').replace(/\D/g, '');
          if (digits.length < 13) continue;
          var front = digits.slice(0, 6), back = digits.slice(6, 13);
          var fsz = fitSize(front, op.sz || 8, 26 * sx, font);
          page.drawText(front, { x: op.x1 * sx, y: H - op.y * sy, size: fsz, font: font, color: INK });
          var bsz = fitSize(back, op.sz || 8, (op.w2 || 52) * sx, font);
          page.drawText(back, { x: op.x2 * sx, y: H - op.y * sy, size: bsz, font: font, color: INK });
          continue;
        }

        if (t === 'date') {
          var dstr = op.src === 'id_issue' ? (S.id_type === '주민등록증' ? (S.id_issue_date || '') : '') : (S.sign_date || '');
          var parts = dstr.split('-');
          var idx = op.part === 'y' ? 0 : (op.part === 'm' ? 1 : 2);
          var dv = parts[idx] || '';
          if (op.yy && dv.length > 2) dv = dv.slice(-2);
          if (!dv) continue;
          var dzsz = fitSize(dv, op.sz || 9, op.w ? op.w * sx : 0, font);
          if (op.bg) {
            var dbw = op.bw ? op.bw : font.widthOfTextAtSize(dv, dzsz);
            page.drawRectangle({
              x: (op.x - 0.8) * sx, y: H - (op.y - dzsz * 1.05 + dzsz * 1.3) * sy,
              width: (dbw + 1.6) * sx, height: (dzsz * 1.3) * sy, color: WHITE
            });
          }
          page.drawText(dv, {
            x: op.x * sx, y: H - op.y * sy, size: dzsz, font: font,
            color: op.fill ? hexColor(lib, op.fill) : INK
          });
          continue;
        }

        if (t === 'txt') {
          var text = op.lit != null ? op.lit : fieldVal(op.k, S, op);
          text = String(text == null ? '' : text);
          if (op.yy && text.length > 2) text = text.slice(-2);
          if (!text) continue;
          var tsz = fitSize(text, op.sz || 9, op.w ? op.w * sx : 0, font);
          var tcol = op.fill ? hexColor(lib, op.fill) : INK;
          if (op.bg) {
            var tbw = op.bw ? op.bw : font.widthOfTextAtSize(text, tsz);
            page.drawRectangle({
              x: (op.x - 0.8) * sx, y: H - (op.y - tsz * 1.05 + tsz * 1.3) * sy,
              width: (tbw + 1.6) * sx, height: (tsz * 1.3) * sy, color: WHITE
            });
          }
          page.drawText(text, { x: op.x * sx, y: H - op.y * sy, size: tsz, font: font, color: tcol });
          if (op.fw) {
            /* 굵게 보이도록 아주 살짝 옆에 한 번 더 찍습니다 (NanumGothic 단일 굵기) */
            page.drawText(text, { x: op.x * sx + 0.28, y: H - op.y * sy, size: tsz, font: font, color: tcol });
          }
          continue;
        }
      }
    }

    var formPages = pdf.getPageCount();
    var attachPages = 0, skipped = [], attached = [];

    var files = (opts && opts.attachments) || [];
    for (var fi = 0; fi < files.length; fi++) {
      var f = files[fi];
      try {
        var bytes = null;
        if (f.dataUrl) bytes = dataUrlToBytes(f.dataUrl);
        else if (f.rawFile && f.rawFile.arrayBuffer) bytes = new Uint8Array(await f.rawFile.arrayBuffer());
        else if (f.url) bytes = await fetchBytes(f.url);
        if (!bytes || !bytes.length) { skipped.push(f.name || '첨부파일'); continue; }

        var isPdf = (f.type === 'application/pdf') || /\.pdf$/i.test(f.name || '') ||
                    (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46);
        if (isPdf) {
          var src = await PDFDocument.load(bytes, { ignoreEncryption: true });
          var copied = await pdf.copyPages(src, src.getPageIndices());
          for (var ci = 0; ci < copied.length; ci++) { pdf.addPage(copied[ci]); attachPages++; }
          attached.push((f.name || 'PDF') + ' · ' + copied.length + '페이지');
        } else {
          var img = null;
          var isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47;
          var isJpg = bytes[0] === 0xFF && bytes[1] === 0xD8;
          try {
            if (isPng) img = await pdf.embedPng(bytes);
            else if (isJpg) img = await pdf.embedJpg(bytes);
          } catch (e) { img = null; }
          if (!img) {
            var pngBytes = await convertToPngBytes(bytes, f.type || 'image/png');
            img = await pdf.embedPng(pngBytes);
          }
          var pg = pdf.addPage([A4W, A4H]);
          var margin = 28;
          var maxW = A4W - margin * 2, maxH = A4H - margin * 2;
          var r = img.width / img.height;
          var dw = maxW, dh = dw / r;
          if (dh > maxH) { dh = maxH; dw = dh * r; }
          pg.drawImage(img, { x: (A4W - dw) / 2, y: (A4H - dh) / 2, width: dw, height: dh });
          attachPages++;
          attached.push((f.name || '이미지') + ' · 1페이지');
        }
      } catch (err) {
        skipped.push(f.name || '첨부파일');
      }
    }

    var safeName = String(opts.name || '고객').replace(/\s+/g, '') || '고객';
    var fileName = meta.name + '_보험금청구서_' + safeName + '_' + dateStamp(signDate) + '.pdf';
    pdf.setTitle(meta.title || (meta.name + ' 보험금 청구서') + ' · ' + (opts.name || ''));
    pdf.setAuthor(opts.name || '');
    pdf.setProducer('간편 보험금 청구');
    pdf.setCreationDate(new Date());

    var bytesOut = await pdf.save();
    return {
      insurer: meta.name,
      insurerId: insId,
      bytes: bytesOut,
      fileName: fileName,
      pageCount: pdf.getPageCount(),
      formPages: formPages,
      attachPages: attachPages,
      attached: attached,
      skipped: skipped,
      notes: notes
    };
  }

  async function convertToPngBytes(bytes, mime) {
    var blob = new Blob([bytes], { type: mime || 'image/png' });
    var url = URL.createObjectURL(blob);
    try {
      var im = await new Promise(function (resolve, reject) {
        var x = new Image();
        x.onload = function () { resolve(x); };
        x.onerror = function () { reject(new Error('이미지를 읽지 못했습니다.')); };
        x.src = url;
      });
      var c = document.createElement('canvas');
      c.width = im.naturalWidth; c.height = im.naturalHeight;
      c.getContext('2d').drawImage(im, 0, 0);
      var pngBlob = await new Promise(function (resolve, reject) {
        c.toBlob(function (b) { b ? resolve(b) : reject(new Error('이미지 변환 실패')); }, 'image/png');
      });
      return new Uint8Array(await pngBlob.arrayBuffer());
    } finally {
      try { URL.revokeObjectURL(url); } catch (e) {}
    }
  }

  /* Canvas 서명(흰 배경) → 여백 잘라 투명 배경 PNG 바이트 */
  async function trimmedSignaturePng(canvas) {
    var w = canvas.width, h = canvas.height;
    var ctx = canvas.getContext('2d');
    var d = ctx.getImageData(0, 0, w, h).data;
    var minX = w, minY = h, maxX = -1, maxY = -1;
    var dark = function (i) {
      var r = d[i], g = d[i + 1], b = d[i + 2], a = d[i + 3];
      return a > 12 && (r < 235 || g < 235 || b < 235);
    };
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        if (dark((y * w + x) * 4)) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0) return null;
    var pad = 10;
    minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
    maxX = Math.min(w - 1, maxX + pad); maxY = Math.min(h - 1, maxY + pad);
    var outW = maxX - minX + 1, outH = maxY - minY + 1;
    var out = document.createElement('canvas');
    out.width = outW; out.height = outH;
    var og = out.getContext('2d');
    var outData = og.createImageData(outW, outH);
    for (var oy = 0; oy < outH; oy++) {
      for (var ox = 0; ox < outW; ox++) {
        var si = ((minY + oy) * w + (minX + ox)) * 4;
        var di = (oy * outW + ox) * 4;
        var lum = 0.299 * d[si] + 0.587 * d[si + 1] + 0.114 * d[si + 2];
        var alpha = Math.max(0, Math.min(255, Math.round((235 - lum) * 255 / 200)));
        if (d[si + 3] < 12) alpha = 0;
        outData.data[di] = 17; outData.data[di + 1] = 24; outData.data[di + 2] = 39;
        outData.data[di + 3] = alpha;
      }
    }
    og.putImageData(outData, 0, 0);
    var blob = await new Promise(function (resolve) {
      out.toBlob(function (b) { resolve(b); }, 'image/png');
    });
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
  }

  global.ClaimPDF = {
    build: buildOfficialPdf,
    trimmedSignaturePng: trimmedSignaturePng,
    dataUrlToBytes: dataUrlToBytes,
    prefetchTemplate: function (insId) { return getTemplate(insId); }
  };
})(window);
