/* ─────────────────────────────────────────────────────────────
   삼성화재 공식 보험금 청구서 PDF 생성기 (브라우저 안에서만 조립 · 서버 전송 0)

   · 양식: assets/forms/samsungfire.pdf (삼성화재 공식 PDF 9페이지 중
     청구서·동의서 6페이지만 사용 — 지급절차 안내·FAQ 3페이지는 제외)
   · 좌표: js/samsung-claim-data.js (설계사데이 js/claim-forms.js 의 samsungfire
     좌표를 그대로 추출. A4 595.276×841.89pt, 왼쪽 위 기준 → PDF 아래 기준으로 변환)
   · 폰트: assets/fonts/NanumGothic.ttf (pdf-lib + fontkit 로 임베드)
   · 서명: Canvas 서명을 흰 배경 제거·여백 잘라내기한 PNG 를 서명란에 합성.
     피보험자/법정대리인 서명(signatureDataUrl)과 보험수익자 서명(beneficiarySignatureDataUrl)은
     서로 다른 칸에 따로 찍으며, 한쪽 서명으로 다른 칸을 대신 채우지 않습니다.
   · 첨부: 3단계에서 올린 이미지(JPG/PNG)·PDF 를 뒤 페이지로 합침
   ───────────────────────────────────────────────────────────── */
(function (global) {
  'use strict';

  var A4W = 595.276, A4H = 841.89;
  var INK, CHECK;

  var tplCache = null, fontCache = null, imgCache = {}, pdfCache = {};

  function getLib() {
    if (!global.PDFLib) throw new Error('pdf-lib 라이브러리를 불러오지 못했습니다.');
    if (!INK) {
      INK = global.PDFLib.rgb(0.08, 0.10, 0.16);
      CHECK = global.PDFLib.rgb(0.10, 0.15, 0.45);
    }
    return global.PDFLib;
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

  async function getTemplate() {
    if (tplCache) return tplCache;
    tplCache = await fetchBytes('assets/forms/samsungfire.pdf');
    return tplCache;
  }
  async function getFontBytes() {
    if (fontCache) return fontCache;
    fontCache = await fetchBytes('assets/fonts/NanumGothic.ttf');
    return fontCache;
  }

  /* ---------- 설계사데이 값 매핑(삼성화재 서식이 쓰는 항목 전체) ---------- */
  function isDiff(S) {
    if (S.claimant_same !== false) return false;
    var c = String(S.claimant || '').trim();
    return !!c && c !== String(S.name || '').trim();
  }
  function fieldVal(k, S) {
    switch (k) {
      case 'insured_name': return S.name || '';
      case 'agent_name': return S.agent_name || '';
      case 'addr': return S.addr || '';
      case 'insured_job': return S.job || '';
      case 'insured_phone': return S.phone || '';
      case 'insured_rrn': return S.rrn || '';
      case 'insured_birth6':
        var b6 = String(S.rrn || '').replace(/\D/g, '');
        return b6.length < 7 ? b6 : b6.slice(0, 6) + '-' + b6.charAt(6);
      case 'sign_year': return String(S.sign_date || '').slice(0, 4);
      case 'sign_month': return String(S.sign_date || '').slice(5, 7);
      case 'sign_day': return String(S.sign_date || '').slice(8, 10);
      case 'contractor_name': return S.contractor_same ? (S.name || '') : (S.cname || '');
      case 'contractor_rrn': return S.contractor_same ? (S.rrn || '') : (S.crrn || '');
      case 'claimant_rrn':
        return isDiff(S) ? (S.claimant_rrn || '') : (S.rrn || '');
      case 'claimant_phone':
        return isDiff(S) ? (S.claimant_phone || '') : (S.phone || '');
      case 'insured_name_echo': return S.name || '';
      case 'legal_rep_name': return S.legal_rep_name || '';
      case 'receiver_name':
        /* 1쪽 ‘보험금 수령인’ — 수익자가 다르면 수익자, 미성년자 청구면 법정대리인, 그 외 피보험자 */
        if (isDiff(S)) return S.claimant || '';
        if (S.legal_rep && S.legal_rep_name) return S.legal_rep_name;
        return S.name || '';
      case 'claimant': return isDiff(S) ? (S.claimant || '') : (S.name || '');
      case 'acc_y': return S.acc_y || '';
      case 'acc_m': return S.acc_m || '';
      case 'acc_d': return S.acc_d || '';
      case 'accident_place': return S.place || '';
      case 'accident_desc': return S.desc || '';
      case 'hospital': return S.hospital || '';
      case 'diagnosis': return S.diagnosis || '';
      case 'bank': return S.bank || '';
      case 'account': return S.account || '';
      case 'holder': return S.holder || '';
      case 'agent_contact_line':
        var t = [S.agent_name, S.agent_phone].filter(function (v) { return v && String(v).trim(); }).join(' ');
        return t ? '청구관련연락처 : ' + t : '';
    }
    return S[k] != null ? String(S[k]) : '';
  }

  function covOn(x, S) {
    var list = S.coverages || [];
    return list.indexOf(x) >= 0 || (x === '장해' && list.indexOf('후유장해') >= 0);
  }

  function condOK(c, S) {
    if (!c) return true;
    for (var k in c) {
      var v = c[k];
      if (k === 'claim' && S.claim_type !== v) return false;
      if (k === 'cv' && !covOn(v, S)) return false;
      if (k === 'cvAny' && !(v || []).some(function (x) { return covOn(x, S); })) return false;
      if (k === 'cvNone' && (v || []).some(function (x) { return covOn(x, S); })) return false;
      if (k === 'claimantDiff' && isDiff(S) !== !!v) return false;
      if (k === 'legalRep' && !!S.legal_rep !== !!v) return false;
      if (k === 'med' && !!S.med !== !!v) return false;
      if (k === 'additional' && !!S.additional !== !!v) return false;
      if (k === 'other_ins' && !!S.other_ins !== !!v) return false;
      if (k === 'same' && !!S.contractor_same !== !!v) return false;
      if (k === 'traffic' && (S.claim_type === 'traffic') !== !!v) return false;
      if (k === 'consent' && !(v === 'req' ? S.consent_req : S.consent_opt)) return false;
      if (k === 'idType' && S.id_type !== v) return false;
    }
    return true;
  }

  function fitSize(text, size, width, font, min) {
    if (!width || !text) return size;
    var w = font.widthOfTextAtSize(text, size);
    if (w <= width) return size;
    return Math.max(min || 5, Math.round(size * width / w * 10) / 10);
  }

  /* ---------- 삼성화재 공식 청구서에 글자·체크·서명 그리기 ---------- */
  async function buildOfficialPdf(opts) {
    var lib = getLib();
    var PDFDocument = lib.PDFDocument;
    var data = global.SAMSUNG_CLAIM_DATA;
    if (!data) throw new Error('삼성화재 청구서 좌표 데이터가 없습니다.');
    var fontkit = global.fontkit;
    if (!fontkit) throw new Error('fontkit(글꼴 처리)을 불러오지 못했습니다.');
    var signBytes = null;
    if (opts) {
      if (opts.signPngBytes && opts.signPngBytes.length) signBytes = opts.signPngBytes;
      else if (opts.signatureDataUrl) signBytes = dataUrlToBytes(opts.signatureDataUrl);
    }
    if (!signBytes || !signBytes.length) throw new Error('자필 서명이 없습니다.');

    var claimMap = { disease: 'disease', injury: 'injury', auto: 'traffic', dental: 'disease', liability: '', pet: '' };
    var signDate = /^\d{4}-\d{2}-\d{2}$/.test(opts.signDate || '') ? opts.signDate : todayISO();
    var accM = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(opts.accidentDate || ''));
    var txt = function (v) { return String(v == null ? '' : v).trim(); };
    var rrnFront = String(opts.birth || '').replace(/\D/g, '').slice(0, 6);
    var rrnBack = String(opts.rrnBack || '').replace(/\D/g, '').slice(0, 7);
    var insuredName = txt(opts.name);
    var minor = !!opts.minor;
    var legalName = minor ? (txt(opts.legalRepName) || txt(opts.beneficiaryName) || insuredName) : '';
    var relation = txt(opts.legalRelation);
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
    var S = {
      name: insuredName,
      job: '',
      rrn: rrnFront + rrnBack,
      phone: opts.phone || '',
      addr: '',
      contractor_same: !contractorDiff, cname: contractorDiff ? contractorName : '', crrn: contractorRrn,
      claim_type: claimMap.hasOwnProperty(opts.claimType) ? claimMap[opts.claimType] : 'disease',
      additional: false, other_ins: false,
      acc_y: accM ? accM[1] : '', acc_m: accM ? accM[2] : '', acc_d: accM ? accM[3] : '',
      place: txt(opts.accidentPlace), hospital: txt(opts.hospital), diagnosis: txt(opts.diagnosis), desc: txt(opts.accidentDesc),
      coverages: ['실손', '입원', '진단'], med: false,
      bank: txt(opts.bank), account: opts.account || '', holder: holderName, hrrn: '',
      sign_date: signDate,
      claimant_same: !benefDiff,
      claimant: benefDiff ? beneficiaryName : insuredName,
      claimant_rrn: '',
      claimant_phone: opts.phone || '',
      legal_rep: minor,
      legal_rep_name: legalName,
      id_type: '', id_issue_date: '', id_license_no: '', id_license_serial: '',
      consent_req: true, consent_opt: true,
      agent_name: '', agent_phone: ''
    };

    var tpl = await getTemplate();
    var pdf = await PDFDocument.load(tpl);
    /* 원본 뒤쪽의 지급절차 안내·FAQ 3페이지는 청구서가 아니므로 합본에서 제외합니다. */
    var keepFormPages = data.formPages || 6;
    for (var dropPage = pdf.getPageCount() - 1; dropPage >= keepFormPages; dropPage--) {
      pdf.removePage(dropPage);
    }
    pdf.registerFontkit(fontkit);
    var fontBytes = await getFontBytes();
    var font = await pdf.embedFont(fontBytes, { subset: false });
    /* 피보험자(또는 법정대리인) 서명 */
    var sigImg = await pdf.embedPng(signBytes);
    /* 보험수익자 서명 — 별도 패드에서 받은 서명만 보험수익자(서명) 칸에 씁니다. 없으면 그 칸은 비웁니다. */
    var benSigImg = null;
    if (opts.beneficiarySignatureDataUrl) {
      benSigImg = await pdf.embedPng(dataUrlToBytes(opts.beneficiarySignatureDataUrl));
    } else if (opts.beneficiarySignPngBytes && opts.beneficiarySignPngBytes.length) {
      benSigImg = await pdf.embedPng(opts.beneficiarySignPngBytes);
    }

    var notes = [];
    if (opts.claimType === 'dental') notes.push('치아 청구는 공식 양식의 사고유형 중 [질병]에 체크했습니다.');
    if (opts.claimType === 'liability' || opts.claimType === 'pet') notes.push('공식 양식의 사고유형(상해·질병·교통상해)에 해당하는 칸이 없어 사고유형 표시는 비워 두었습니다.');
    notes.push('청구 담보는 설계사데이 기본값(실손·입원·진단)으로 체크했습니다. 회사가 지급 가능한 모든 보험금을 함께 검토합니다.');
    var blankFixed = ['직장명(하시는 일)'];
    if (S.claim_type === 'traffic') blankFixed.push('교통사고 상세(차량번호·탑승위치·자동차보험 접수)');
    notes.push('입력 칸이 없어 빈칸으로 남는 항목: ' + blankFixed.join('·') + '.');
    var blankInput = [];
    if (!S.bank) blankInput.push('은행명');
    if (!S.acc_y) blankInput.push('사고일');
    if (!S.place) blankInput.push('사고장소');
    if (!S.desc) blankInput.push('사고(내원) 경위');
    if (!S.hospital) blankInput.push('병원명');
    if (!S.diagnosis) blankInput.push('진단명');
    if (blankInput.length) notes.push('아직 입력하지 않아 빈칸인 항목: ' + blankInput.join('·') + '.');
    else notes.push('은행명·사고일·사고장소·사고(내원) 경위·병원명·진단명은 입력한 값대로 찍었습니다.');
    if (holderName === insuredName) {
      notes.push('예금주는 신청인 성명으로 찍었습니다.');
    } else {
      notes.push('예금주 칸에는 ' + holderName + ' 성명을 찍었습니다' + (partiesDiff && !holderInput ? ' (수익자 성명 연동)' : '') + '.');
    }
    if (minor) {
      notes.push('법정대리인(성명)·(서명) 칸(1·5·6쪽)에는 ' + legalName + ' 성명과 서명을 찍었습니다.'
        + (relation ? ' 피보험자와의 관계(' + relation + ')는 공식 양식에 별도 칸이 없어 PDF에는 찍지 않았습니다.' : ''));
    }
    if (partiesDiff) {
      var pdNotes = [];
      if (contractorDiff) pdNotes.push('보험계약자 칸에는 ' + contractorName + ' 성명' + (contractorRrn.length === 13 ? '과 주민등록번호' : ' (주민등록번호는 비움)') + '을 찍었습니다');
      if (benefDiff) pdNotes.push('보험금 수령인·보험수익자(성명)·(서명) 칸에는 ' + beneficiaryName + ' 성명을 찍었습니다');
      if (!contractorDiff && !benefDiff) pdNotes.push('계약자·수익자 성명이 피보험자와 같아 본인 청구로 찍었습니다');
      notes.push(pdNotes.join('. ') + '.');
    }
    if (benefDiff) {
      notes.push(benSigImg
        ? '보험수익자(서명) 칸(1·5·6쪽)에는 보험수익자 자필 서명을 피보험자 서명과 따로 찍었습니다.'
        : '보험수익자 서명이 없어 보험수익자(서명) 칸(1·5·6쪽)은 비워 두었습니다(피보험자 서명으로 대신 찍지 않음).');
    }

    var byPage = data.ops || {};
    for (var pkey in byPage) {
      if (!Object.prototype.hasOwnProperty.call(byPage, pkey)) continue;
      var pno = parseInt(pkey, 10);
      if (pno < 0 || pno >= pdf.getPageCount()) continue;
      var page = pdf.getPage(pno);
      var W = page.getWidth(), H = page.getHeight();
      var sx = W / A4W, sy = H / A4H;
      var ops = byPage[pkey] || [];
      for (var i = 0; i < ops.length; i++) {
        var op = ops[i];
        if (!condOK(op.if, S)) continue;
        var t = op.t;

        if (t === 'txt') {
          var text = op.lit != null ? op.lit : fieldVal(op.k, S);
          if (op.yy && text && text.length > 2) text = text.slice(-2);
          if (!text) continue;
          var size = fitSize(text, op.sz || 9, op.w ? op.w * sx : 0, font);
          page.drawText(String(text), { x: op.x * sx, y: H - op.y * sy, size: size, font: font, color: INK });
        } else if (t === 'date') {
          var parts = String(S.sign_date || '').split('-');
          var idx = op.part === 'y' ? 0 : (op.part === 'm' ? 1 : 2);
          var v = parts[idx] || '';
          if (op.yy && v.length > 2) v = v.slice(-2);
          if (!v) continue;
          var dsz = fitSize(v, op.sz || 9, op.w ? op.w * sx : 0, font);
          page.drawText(v, { x: op.x * sx, y: H - op.y * sy, size: dsz, font: font, color: INK });
        } else if (t === 'rrn') {
          var digits = String(fieldVal(op.k, S) || '').replace(/\D/g, '');
          if (digits.length < 6) continue;
          var front = digits.slice(0, 6);
          var fsz = fitSize(front, op.sz || 8, 26 * sx, font);
          page.drawText(front, { x: op.x1 * sx, y: H - op.y * sy, size: fsz, font: font, color: INK });
          if (digits.length >= 13) {
            var back = digits.slice(6, 13);
            var bsz = fitSize(back, op.sz || 8, (op.w2 || 52) * sx, font);
            page.drawText(back, { x: op.x2 * sx, y: H - op.y * sy, size: bsz, font: font, color: INK });
          }
        } else if (t === 'chk') {
          var sz = op.sz || 9;
          var th = Math.max(0.9, sz * 0.12);
          var ax = op.x * sx, ay = H - (op.y - sz * 0.38) * sy;
          var bx = (op.x + sz * 0.30) * sx, by = H - op.y * sy;
          var cx2 = (op.x + sz * 0.92) * sx, cy2 = H - (op.y - sz * 0.92) * sy;
          page.drawLine({ start: { x: ax, y: ay }, end: { x: bx, y: by }, thickness: th, color: CHECK });
          page.drawLine({ start: { x: bx, y: by }, end: { x: cx2, y: cy2 }, thickness: th, color: CHECK });
        } else if (t === 'sig') {
          /* 서명 칸 분리 — who:'beneficiary' 는 보험수익자 서명, 그 외(피보험자·법정대리인)는 기본 서명.
             서로 다른 서명으로만 찍고, 한쪽 서명으로 다른 칸을 덮어쓰지 않습니다. */
          var isBeneficiarySlot = op.who === 'beneficiary';
          var who = isBeneficiarySlot ? benSigImg : sigImg;
          if (!who) continue;
          var ratio = who.width / who.height;
          var w = op.w * sx, h = op.h * sy;
          if (w / h > ratio) w = h * ratio; else h = w / ratio;
          page.drawImage(who, {
            x: op.x * sx + (op.w * sx - w) / 2,
            y: H - (op.y * sy + op.h * sy) + (op.h * sy - h) / 2,
            width: w, height: h
          });
        }
      }
    }

    var formPages = pdf.getPageCount();
    var attachPages = 0, skipped = [], attached = [];

    var files = opts.attachments || [];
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
            /* PNG/JPEG 가 아닌 이미지(webp 등)는 캔버스에서 PNG 로 바꿔 넣습니다 */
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
    var fileName = '삼성화재_보험금청구서_' + safeName + '_' + dateStamp(signDate) + '.pdf';
    pdf.setTitle('삼성화재 보험금 청구서 · ' + (opts.name || ''));
    pdf.setAuthor(opts.name || '');
    pdf.setProducer('간편 보험금 청구');
    pdf.setCreationDate(new Date());

    var bytesOut = await pdf.save();
    return {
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

  global.SamsungClaimPDF = {
    build: buildOfficialPdf,
    trimmedSignaturePng: trimmedSignaturePng,
    dataUrlToBytes: dataUrlToBytes
  };
})(window);
