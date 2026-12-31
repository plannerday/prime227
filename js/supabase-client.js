/* =====================================================================
   supabase-client.js — 실제 Supabase 연동 / 데모 모드 이중 구조
   ---------------------------------------------------------------------
   ① 아래 두 값을 채우면  →  진짜 Supabase에 붙어서 동작합니다.
   ② 둘 중 하나라도 비어 있으면 → 자동으로 "데모 모드"로 동작합니다.
      (데모 모드: 브라우저 localStorage에 저장, 데모 직원 로그인 체험 가능)

   Supabase 대시보드 → Project Settings → API 에서 두 값을 복사해 넣으세요.
   그다음 supabase/schema.sql 을 SQL Editor에서 한 번 실행하면 끝입니다.
   ===================================================================== */

window.SUPABASE_URL = 'https://hbvyjerjgsilrkgujkvg.supabase.co';
window.SUPABASE_ANON_KEY = 'sb_publishable_6MRGs38KOoFqKS8h1H3fjQ_GNillji_';

(function () {
  'use strict';

  const DEMO = window.DEMO_DATA || { settings: {}, staff: [], posts: [] };
  const K = {
    settings: 'p227.settings',
    staff: 'p227.staff',
    posts: 'p227.posts',
    inquiries: 'p227.inquiries',
    claims: 'p227.claimSubmissions',
    session: 'p227.session',
    seeded: 'p227.seeded.v1'
  };
  const clone = (v) => JSON.parse(JSON.stringify(v));

  /* ================================================================
     데모 접수함 PDF 저장소 (IndexedDB) — localStorage 5MB 제한을 피하려고
     PDF·이미지 Blob 을 IndexedDB에 보관합니다. (실제 Supabase 모드에서는 사용 안 함)
     ================================================================ */
  const idbPdfs = {
    _p: null,
    open() {
      if (this._p) return this._p;
      this._p = new Promise((resolve, reject) => {
        try {
          if (!window.indexedDB) { reject(new Error('IndexedDB not supported')); return; }
          const req = indexedDB.open('p227-claim-demo', 1);
          req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains('pdfs')) db.createObjectStore('pdfs');
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
        } catch (e) { reject(e); }
      });
      return this._p;
    },
    async put(key, blob) {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('pdfs', 'readwrite');
        tx.objectStore('pdfs').put(blob, key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error || new Error('IndexedDB put failed'));
      });
    },
    async get(key) {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('pdfs', 'readonly');
        const r = tx.objectStore('pdfs').get(key);
        r.onsuccess = () => resolve(r.result || null);
        r.onerror = () => reject(r.error || new Error('IndexedDB get failed'));
      });
    },
    async del(key) {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('pdfs', 'readwrite');
        tx.objectStore('pdfs').delete(key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error || new Error('IndexedDB delete failed'));
      });
    },
    async clear() {
      try {
        const db = await this.open();
        await new Promise((resolve) => {
          const tx = db.transaction('pdfs', 'readwrite');
          tx.objectStore('pdfs').clear();
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        });
      } catch (e) { /* ignore */ }
    }
  };

  /* 접수함 오류가 '아직 Supabase SQL을 실행하지 않은 상태'인지 구분 */
  function claimErrorKind(err) {
    if (!err) return '';
    if (err.claimKind) return err.claimKind;
    const code = String(err.code || err.statusCode || err.status || '');
    const msg = String((err.message || '') + ' ' + (err.error_description || '') + ' ' + (err.error || '')).toLowerCase();
    if (['PGRST205', 'PGRST202', '42P01', '42501', '404', '401', '403'].indexOf(code) >= 0) return 'not_configured';
    if (msg.indexOf('bucket not found') >= 0 || msg.indexOf('schema cache') >= 0 ||
        msg.indexOf('does not exist') >= 0 || msg.indexOf('permission denied') >= 0 ||
        msg.indexOf('row-level security') >= 0 || msg.indexOf('not found') >= 0 ||
        msg.indexOf('forbidden') >= 0 || msg.indexOf('unauthorized') >= 0) return 'not_configured';
    return 'error';
  }

  /* 조회 비밀번호(4자리) → SHA-256 hex.
     · 실제 Supabase 모드: DB의 create_public_inquiry / unlock_inquiry 함수가 서버에서 해시·비교
     · 데모 모드: 브라우저 Web Crypto로 해시해 localStorage에 저장(평문 비밀번호는 저장하지 않음) */
  async function sha256Hex(str) {
    const data = new TextEncoder().encode(String(str));
    if (window.crypto && window.crypto.subtle) {
      const buf = await window.crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    /* 비보안 환경의 데모 전용 대체 해시(평문 저장 방지용) */
    let h1 = 0x811c9dc5, h2 = 0x01000193;
    for (let i = 0; i < data.length; i++) {
      h1 = Math.imul(h1 ^ data[i], 0x01000193) >>> 0;
      h2 = Math.imul(h2 + data[i], 0x85ebca6b) >>> 0;
    }
    return ('demo' + h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0')).padEnd(64, '0');
  }

  /* 공개 목록용 닉네임 마스킹 — 비어 있으면 '익명', 2글자 이하는 '김*', 3글자 이상은 '김*연' */
  function maskNickname(name) {
    const s = String(name == null ? '' : name).trim();
    if (!s) return '익명';
    const chars = Array.from(s);
    if (chars.length <= 2) return chars[0] + '*';
    return chars[0] + '*' + chars[chars.length - 1];
  }

  const IQ_PIN_RE = /^[0-9]{4}$/;
  const IQ_PIN_MAX_FAIL = 5;
  const IQ_PIN_LOCK_MS = 10 * 60 * 1000;

  const hasCreds = () =>
    !!(String(window.SUPABASE_URL).trim() && String(window.SUPABASE_ANON_KEY).trim());

  /* 2026-12-29: 상담·간편청구 담당에서 제외하는 계정 — 박OO(박라영) 팀장.
     live DB의 profiles 행이 아직 남아 있어도 고객 화면·설정 목록에 나오지 않게 합니다. */
  function isExcludedStaff(s) {
    if (!s) return true;
    const name = String(s.name || '').replace(/\s/g, '');
    const email = String(s.email || '').toLowerCase();
    const id = String(s.id || '');
    return name === '박OO' || name === '박ㅇㅇ' || name === '박라영' ||
      email.indexOf('park@prime227.local') === 0 || id === 'staff-park';
  }

  /* ================================================================
     데모 저장소 (localStorage)
     ================================================================ */
  const store = {
    read(key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : clone(fallback);
      } catch (e) {
        return clone(fallback);
      }
    },
    write(key, value) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
        return true;
      } catch (e) {
        console.warn('[demo] 저장 공간이 부족합니다.', e);
        return false;
      }
    },
    seed() {
      if (localStorage.getItem(K.seeded) === 'yes') return;
      this.write(K.settings, DEMO.settings);
      this.write(K.staff, DEMO.staff);
      this.write(K.posts, DEMO.posts);
      this.write(K.inquiries, DEMO.inquiries || []);
      localStorage.setItem(K.seeded, 'yes');
    },
    reset() {
      [K.settings, K.staff, K.posts, K.inquiries, K.claims, K.session, K.seeded].forEach((k) => localStorage.removeItem(k));
      try { idbPdfs.clear(); } catch (e) { /* ignore */ }
    }
  };

  /* ================================================================
     간편청구 다중 보험사 접수 — claim_submissions 기존 컬럼(pdf_path/pdf_name/pdf_size)만 사용
       · 1개사: pdf_path/pdf_name 그대로 문자열 (기존 형식 100% 동일)
       · 여러 곳: pdf_path/pdf_name 에 JSON 배열 — RLS char_length 제한(pdf_path 300·pdf_name 160)에
         맞춰 [전체 키] → [짧은 키 i,p,n,s] → [i,p,s + 이름은 pdf_name] → [병렬 배열] 순서로 줄여 저장.
         읽는 쪽(claim-app.js ciFilesOf)이 모든 형식을 읽습니다.
     ================================================================ */
  function encodeClaimFiles(rows) {
    const names = JSON.stringify(rows.map((r) => r.name));
    const nameSafe = names.length <= 158 ? names : '[]';
    const full = JSON.stringify(rows.map((r) => ({ insurer: r.insurer, path: r.path, name: r.name, size: r.size })));
    if (full.length <= 290) return { path: full, name: nameSafe };
    const compact = JSON.stringify(rows.map((r) => ({ i: r.insurer, p: r.path, n: r.name, s: r.size })));
    if (compact.length <= 290) return { path: compact, name: nameSafe };
    const slim = JSON.stringify(rows.map((r) => ({ i: r.insurer, p: r.path, s: r.size })));
    if (slim.length <= 290) return { path: slim, name: nameSafe };
    const par = JSON.stringify({ i: rows.map((r) => r.insurer), p: rows.map((r) => r.path), s: rows.map((r) => r.size) });
    return { path: par, name: nameSafe };
  }

  /* 접수 건에서 파일 경로 목록 추출 (단일 문자열·JSON 모두) — 삭제할 Storage 객체 찾기용 */
  function claimFilePathsOf(item) {
    if (!item) return [];
    const raw = String(item.pdf_path || '').trim();
    if (raw.charAt(0) !== '[' && raw.charAt(0) !== '{') return raw ? [raw] : [];
    try {
      const p = JSON.parse(raw);
      if (Array.isArray(p)) return p.map((x) => Array.isArray(x) ? x[1] : (x.path || x.p || '')).filter(Boolean);
      if (p && Array.isArray(p.p)) return p.p.filter(Boolean);
    } catch (e) { /* ignore */ }
    return raw ? [raw] : [];
  }

  /* ================================================================
     공통 상태
     ================================================================ */
  const DB = {
    mode: 'demo',
    client: null,        // supabase-js 인스턴스 (live 모드)
    session: null,       // { id, name, role, title, specialty, email }
    _authListeners: [],
    _authEpoch: 0,       // 로그인/로그아웃마다 증가 — 뒤늦게 끝난 프로필 조회가 상태를 되살리지 못하게 함

    /* ---------------- 초기화 ---------------- */
    async init() {
      if (hasCreds()) {
        try {
          const mod = await import('https://esm.sh/@supabase/supabase-js@2.45.4');
          this.client = mod.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY, {
            auth: { persistSession: true, autoRefreshToken: true }
          });
          this.mode = 'live';
          const { data } = await this.client.auth.getSession();
          if (data && data.session) await this._loadLiveProfile(data.session.user);
          /* 주의: onAuthStateChange 콜백을 async로 만들고 그 안에서 Supabase 쿼리를 await하면
             인증 잠금과 엮여 멈출 수 있습니다(공식 문서도 async 콜백을 권장하지 않음).
             그래서 프로필 조회는 콜백 밖(다음 틱)에서 하고, 그 사이 로그아웃되면 결과를 버립니다. */
          this.client.auth.onAuthStateChange((event, sess) => {
            if (sess && sess.user) {
              const user = sess.user;
              const epoch = ++this._authEpoch;
              setTimeout(() => {
                this._fetchLiveProfile(user).then((profile) => {
                  if (epoch !== this._authEpoch) return;
                  this.session = profile;
                  this._emitAuth();
                });
              }, 0);
            } else {
              this._authEpoch += 1;
              this.session = null;
              this._emitAuth();
            }
          });
          return this.mode;
        } catch (err) {
          console.error('[supabase] 연결 실패 — 데모 모드로 전환합니다.', err);
          this.client = null;
          this.mode = 'demo';
        }
      }
      store.seed();
      const saved = store.read(K.session, null);
      this.session = saved && saved.id ? saved : null;
      this.mode = 'demo';
      return this.mode;
    },

    /* 계정 권한(profiles) 조회 — 결과만 돌려주고 this.session은 호출한 쪽에서 넣습니다 */
    async _fetchLiveProfile(user) {
      try {
        const { data, error } = await this.client
          .from('profiles')
          .select('id,name,role,title,specialty')
          .eq('id', user.id)
          .maybeSingle();
        if (error) throw error;
        if (!data) {
          // profiles에 등록되지 않은 계정 → 직원 권한 없음
          return { id: user.id, email: user.email, name: user.email, role: null, staff: false };
        }
        return { id: data.id, email: user.email, name: data.name, role: data.role, title: data.title, specialty: data.specialty, staff: true };
      } catch (err) {
        console.warn('[supabase] 프로필 조회 실패', err);
        return { id: user.id, email: user.email, name: user.email, role: null, staff: false };
      }
    },

    async _loadLiveProfile(user) {
      this.session = await this._fetchLiveProfile(user);
    },

    /* ---------------- 인증 ---------------- */
    onAuth(cb) { this._authListeners.push(cb); },
    _emitAuth() { this._authListeners.forEach((cb) => { try { cb(this.session); } catch (e) { console.warn(e); } }); },

    getSession() { return this.session; },
    isStaff() { return !!(this.session && this.session.staff !== false && this.session.id); },
    isAdmin() { return !!(this.isStaff() && this.session.role === 'admin'); },
    /* 지사장 또는 관리자 = 지점 설정·설계사 정보 수정 권한 */
    isManager() { return !!(this.isStaff() && (this.session.role === 'branch_manager' || this.session.role === 'admin')); },
    roleLabel(role) {
      return ({ admin: '총괄', branch_manager: '지사장', agent: '설계사' })[role] || '직원';
    },

    async signIn(email, password) {
      if (this.mode === 'demo') throw new Error('데모 모드에서는 아래 직원 계정을 눌러 로그인해 주세요.');
      const { error } = await this.client.auth.signInWithPassword({ email, password });
      if (error) throw error;
      const { data } = await this.client.auth.getSession();
      if (data && data.session) await this._loadLiveProfile(data.session.user);
      this._emitAuth();
      return this.session;
    },

    /* 데모 모드 전용: 5인 중 한 명으로 체험 로그인 */
    signInDemo(staffId) {
      const staff = this.getStaffSync().find((s) => s.id === staffId);
      if (!staff) throw new Error('직원을 찾을 수 없습니다.');
      this.session = {
        id: staff.id, name: staff.name, role: staff.role,
        title: staff.title, specialty: staff.specialty,
        email: 'demo@prime227.local', staff: true
      };
      store.write(K.session, this.session);
      this._emitAuth();
      return this.session;
    },

    /* 로그아웃 — 네트워크 상태와 상관없이 이 기기에서는 '무조건' 로그아웃되게 합니다.
       · Supabase signOut()은 서버 요청이 실패하면(오프라인·타임아웃·5xx) 오류만 돌려주고
         localStorage의 sb-*-auth-token을 지우지 않습니다. 그러면 화면만 잠깐 로그아웃된 것처럼
         보였다가 새로고침할 때 다시 로그인 상태로 돌아옵니다.
       · 그래서 ① 인증 토큰 저장소를 직접 지우고 ② 서버 알림(scope: 'local')은 결과를 기다리지
         않은 채 보내 두며(실패 무시) ③ 상태를 비운 뒤 화면을 다시 그립니다. */
    async signOut() {
      this._authEpoch += 1;   // 진행 중이던 프로필 조회 결과가 로그인 상태를 되살리지 못하게 함
      if (this.mode === 'live' && this.client) {
        const auth = this.client.auth;
        let token = null;
        try { token = this._readAccessToken(); } catch (e) { /* ignore */ }
        try { if (typeof auth.stopAutoRefresh === 'function') auth.stopAutoRefresh(); } catch (e) { /* ignore */ }
        /* ① 이 기기의 인증 토큰을 먼저 지웁니다 — 새로고침해도 되살아나지 않게 */
        this._clearLocalAuthStorage();
        /* ② Supabase 클라이언트 쪽 정리(로그아웃 이벤트 전파). 응답은 기다리지 않습니다 */
        try { Promise.resolve(auth.signOut({ scope: 'local' })).catch(() => {}); } catch (e) { /* ignore */ }
        /* ③ 서버 세션도 조용히 폐기 요청 — 실패해도 로그아웃에는 영향 없음 */
        if (token) {
          try {
            fetch(String(window.SUPABASE_URL).replace(/\/$/, '') + '/auth/v1/logout?scope=local', {
              method: 'POST',
              headers: { apikey: window.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + token },
              keepalive: true
            }).catch(() => {});
          } catch (e) { /* ignore */ }
        }
      }
      this.session = null;
      if (this.mode === 'demo') localStorage.removeItem(K.session);
      this._emitAuth();
    },

    /* 비밀번호 변경 — 로그인된 본인 세션으로 Supabase Auth에 바로 반영합니다.
       (auth.updateUser({ password })는 세션만 있으면 되므로 추가 SQL·RLS 없이 동작)
       · 데모 모드: 실제 저장 없이 변경 흐름만 시연합니다. */
    async updatePassword(newPassword) {
      const pw = String(newPassword == null ? '' : newPassword);
      if (pw.length < 6) throw new Error('새 비밀번호는 6자 이상이어야 합니다.');
      if (this.mode === 'demo') {
        if (!this.session) throw new Error('로그인 후 이용해 주세요.');
        return { demo: true };
      }
      if (!this.client || !this.session) throw new Error('로그인 정보가 없습니다. 다시 로그인한 뒤 시도해 주세요.');
      let res;
      try {
        res = await this.client.auth.updateUser({ password: pw });
      } catch (e) {
        const ne = new Error('비밀번호를 변경하지 못했습니다. 잠시 후 다시 시도해 주세요.');
        ne.cause = e;
        throw ne;
      }
      const error = res && res.error;
      if (error) {
        const raw = String((error.message || '') + ' ' + (error.error_description || '')).toLowerCase();
        const status = Number(error.status || error.statusCode || 0);
        let msg = '비밀번호를 변경하지 못했습니다. 잠시 후 다시 시도해 주세요.';
        if (raw.indexOf('should be different') >= 0 || raw.indexOf('same password') >= 0 || raw.indexOf('different from the old') >= 0) {
          msg = '이전 비밀번호와 다른 새 비밀번호를 입력해 주세요.';
        } else if (raw.indexOf('at least') >= 0 || raw.indexOf('weak') >= 0 || (raw.indexOf('password') >= 0 && raw.indexOf('short') >= 0)) {
          msg = '새 비밀번호는 6자 이상이어야 합니다.';
        } else if ((raw.indexOf('session') >= 0 && (raw.indexOf('missing') >= 0 || raw.indexOf('expired') >= 0 || raw.indexOf('invalid') >= 0)) || raw.indexOf('not authenticated') >= 0 || status === 401) {
          msg = '로그인이 만료되었습니다. 다시 로그인한 뒤 시도해 주세요.';
        } else if (raw.indexOf('for security purposes') >= 0 || raw.indexOf('rate limit') >= 0 || status === 429) {
          msg = '보안을 위해 잠시 후 다시 시도해 주세요.';
        }
        const ne = new Error(msg);
        ne.cause = error;
        throw ne;
      }
      return (res && res.data) || {};
    },

    /* 저장된 Supabase 세션의 access_token 읽기 (로그아웃 직전 서버 폐기 요청용) */
    _readAccessToken() {
      try {
        for (let i = 0; i < localStorage.length; i += 1) {
          const k = localStorage.key(i);
          if (k && /^sb-.*-auth-token$/.test(k)) {
            const v = JSON.parse(localStorage.getItem(k) || 'null');
            if (v && v.access_token) return v.access_token;
          }
        }
      } catch (e) { /* ignore */ }
      return null;
    },

    /* Supabase가 브라우저에 남긴 인증 토큰을 확실히 지웁니다 */
    _clearLocalAuthStorage() {
      const isAuthKey = (k) => !!k && (/^sb-.*-auth-token/.test(k) || k === 'supabase.auth.token');
      try {
        const kills = [];
        for (let i = 0; i < localStorage.length; i += 1) {
          const k = localStorage.key(i);
          if (isAuthKey(k)) kills.push(k);
        }
        kills.forEach((k) => localStorage.removeItem(k));
      } catch (e) { /* 저장소 접근 불가 시 무시 */ }
      try {
        const kills = [];
        for (let i = 0; i < sessionStorage.length; i += 1) {
          const k = sessionStorage.key(i);
          if (isAuthKey(k)) kills.push(k);
        }
        kills.forEach((k) => sessionStorage.removeItem(k));
      } catch (e) { /* ignore */ }
    },

    /* ---------------- 지점 설정 ---------------- */
    async getSettings() {
      if (this.mode === 'demo') return store.read(K.settings, DEMO.settings);
      const { data, error } = await this.client.from('branch_settings').select('*').eq('id', 1).maybeSingle();
      if (error) { console.warn('[supabase] branch_settings 조회 실패', error); return clone(DEMO.settings); }
      return data ? Object.assign(clone(DEMO.settings), this._fromRow(data)) : clone(DEMO.settings);
    },

    async saveSettings(patch) {
      if (this.mode === 'demo') {
        const next = Object.assign(store.read(K.settings, DEMO.settings), patch);
        if (!store.write(K.settings, next)) throw new Error('저장 공간이 부족합니다.');
        return next;
      }
      const row = Object.assign({ id: 1 }, this._toRow(patch), { updated_at: new Date().toISOString() });
      const { data, error } = await this.client.from('branch_settings').upsert(row).select().maybeSingle();
      if (error) throw error;
      return data ? this._fromRow(data) : patch;
    },

    _fromRow(r) {
      return {
        org_name: r.org_name, branch_name: r.branch_name, tagline: r.tagline,
        address: r.address, hours: r.hours, saturday: r.saturday,
        note_title: r.note_title, note_body: r.note_body,
        consults_count: r.consults_count, reply_minutes: r.reply_minutes,
        notice: r.notice || ''
      };
    },
    _toRow(s) {
      const out = {};
      ['org_name', 'branch_name', 'tagline', 'address', 'hours', 'saturday', 'note_title', 'note_body', 'consults_count', 'reply_minutes', 'notice']
        .forEach((k) => { if (s[k] !== undefined) out[k] = s[k]; });
      return out;
    },

    /* ---------------- 직원(설계사) ----------------
       · getStaff()      → 고객 화면 배너에 노출되는 5인 (show_in_banner = true)
       · getAuthors()    → 작성자 표기용 전체 계정(관리자 포함)
       · getStaffAdmin() → 설정 모달용 6계정 전체 */
    getStaffSync() {
      if (this.mode !== 'demo') return [];
      return store.read(K.staff, DEMO.staff).sort((a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99));
    },

    async getStaff() {
      if (this.mode === 'demo') {
        return this.getStaffSync().filter((s) => s.show_in_banner !== false && !isExcludedStaff(s));
      }
      const { data, error } = await this.client.from('public_staff_profiles').select('*').order('sort_order', { ascending: true });
      if (error) { console.warn('[supabase] 직원 목록 조회 실패', error); return []; }
      return (data || []).filter((s) => !isExcludedStaff(s));
    },

    async getAuthors() {
      if (this.mode === 'demo') {
        return this.getStaffSync().filter((s) => !isExcludedStaff(s)).map((s) => ({ id: s.id, name: s.name, role: s.role, title: s.title, specialty: s.specialty }));
      }
      const { data, error } = await this.client.from('public_author_names').select('*');
      if (error) { console.warn('[supabase] 작성자 목록 조회 실패', error); return []; }
      return (data || []).filter((s) => !isExcludedStaff(s));
    },

    async getStaffAdmin() {
      if (this.mode === 'demo') return this.getStaffSync().filter((s) => !isExcludedStaff(s));
      const { data, error } = await this.client.from('profiles')
        .select('id,name,role,title,specialty,phone,open_chat_url,show_in_banner,sort_order')
        .order('sort_order', { ascending: true });
      if (error) { console.warn('[supabase] 계정 목록 조회 실패', error); return []; }
      return (data || []).filter((s) => !isExcludedStaff(s));
    },

    async saveStaff(list) {
      if (this.mode === 'demo') {
        const clean = list.map((s, i) => ({
          id: s.id, name: s.name, role: s.role, title: s.title,
          specialty: s.specialty, phone: s.phone, open_chat_url: s.open_chat_url,
          show_in_banner: s.role === 'admin' ? false : s.show_in_banner !== false,
          sort_order: s.sort_order === 0 ? 0 : (s.sort_order || i + 1)
        }));
        if (!store.write(K.staff, clean)) throw new Error('저장 공간이 부족합니다.');
        return clean;
      }
      if (!this.isManager()) throw new Error('지사장 또는 관리자만 직원 정보를 수정할 수 있습니다.');
      for (const s of list) {
        const { error } = await this.client.from('profiles').update({
          name: s.name, title: s.title, specialty: s.specialty,
          phone: s.phone, open_chat_url: s.open_chat_url,
          show_in_banner: s.role === 'admin' ? false : s.show_in_banner !== false
        }).eq('id', s.id);
        if (error) throw error;
      }
      return this.getStaffAdmin();
    },

    /* ---------------- 게시글 ---------------- */
    async listPosts(opts) {
      const o = Object.assign({ category: 'all', q: '', includePrivate: false, sort: 'recent' }, opts || {});
      const q = (o.q || '').trim().toLowerCase();

      let rows;
      if (this.mode === 'demo') {
        rows = store.read(K.posts, DEMO.posts);
        if (!o.includePrivate) rows = rows.filter((p) => !p.is_private);
      } else {
        let query = this.client.from('posts').select('*');
        if (!o.includePrivate) query = query.eq('is_private', false);
        if (o.sort === 'views') query = query.order('views', { ascending: false });
        else query = query.order('created_at', { ascending: false });
        const { data, error } = await query.limit(300);
        if (error) { console.error('[supabase] 게시글 조회 실패', error); throw error; }
        rows = data || [];
      }

      if (o.category && o.category !== 'all') {
        rows = o.category === 'private'
          ? rows.filter((p) => p.is_private)
          : rows.filter((p) => p.category === o.category);
      }
      if (q) {
        rows = rows.filter((p) =>
          (p.title || '').toLowerCase().includes(q) ||
          (p.summary || '').toLowerCase().includes(q) ||
          (p.body || '').toLowerCase().includes(q)
        );
      }
      rows = rows.slice().sort((a, b) =>
        o.sort === 'views'
          ? (b.views || 0) - (a.views || 0)
          : new Date(b.created_at) - new Date(a.created_at)
      );
      return rows;
    },

    async getPost(id) {
      if (this.mode === 'demo') {
        return store.read(K.posts, DEMO.posts).find((p) => p.id === id) || null;
      }
      const { data, error } = await this.client.from('posts').select('*').eq('id', id).maybeSingle();
      if (error) throw error;
      return data;
    },

    async incrementViews(id) {
      if (this.mode === 'demo') {
        const posts = store.read(K.posts, DEMO.posts);
        const p = posts.find((x) => x.id === id);
        if (!p) return 0;
        p.views = (p.views || 0) + 1;
        store.write(K.posts, posts);
        return p.views;
      }
      try {
        const { data, error } = await this.client.rpc('increment_post_views', { post_id: id });
        if (error) throw error;
        return data;
      } catch (e) {
        console.warn('[supabase] 조회수 증가 실패', e);
        return null;
      }
    },

    async createPost(input) {
      const now = new Date().toISOString();
      const row = {
        title: input.title, category: input.category, summary: input.summary || '',
        body: input.body, is_private: !!input.is_private,
        youtube_url: input.youtube_url || '', drive_url: input.drive_url || '',
        image_url: input.image_url || ''
      };
      if (this.mode === 'demo') {
        const posts = store.read(K.posts, DEMO.posts);
        const post = Object.assign({
          id: 'post-' + Date.now(),
          author_id: this.session ? this.session.id : null,
          views: 0, created_at: now, updated_at: now
        }, row);
        posts.unshift(post);
        if (!store.write(K.posts, posts)) throw new Error('브라우저 저장 공간이 부족합니다. 이미지를 줄이거나 첨부를 빼고 저장해 주세요.');
        return post;
      }
      if (!this.isStaff()) throw new Error('직원만 글을 쓸 수 있습니다.');
      row.author_id = this.session.id;
      const { data, error } = await this.client.from('posts').insert(row).select().maybeSingle();
      if (error) throw error;
      return data;
    },

    async updatePost(id, input) {
      const patch = {
        title: input.title, category: input.category, summary: input.summary || '',
        body: input.body, is_private: !!input.is_private,
        youtube_url: input.youtube_url || '', drive_url: input.drive_url || '',
        image_url: input.image_url || '',
        updated_at: new Date().toISOString()
      };
      if (this.mode === 'demo') {
        const posts = store.read(K.posts, DEMO.posts);
        const p = posts.find((x) => x.id === id);
        if (!p) throw new Error('글을 찾을 수 없습니다.');
        Object.assign(p, patch);
        if (!store.write(K.posts, posts)) throw new Error('브라우저 저장 공간이 부족합니다. 이미지를 줄이거나 첨부를 빼고 저장해 주세요.');
        return p;
      }
      const { data, error } = await this.client.from('posts').update(patch).eq('id', id).select().maybeSingle();
      if (error) throw error;
      return data;
    },

    async deletePost(id) {
      if (this.mode === 'demo') {
        const posts = store.read(K.posts, DEMO.posts).filter((p) => p.id !== id);
        if (!store.write(K.posts, posts)) throw new Error('삭제 내용을 저장하지 못했습니다.');
        return true;
      }
      const { error } = await this.client.from('posts').delete().eq('id', id);
      if (error) throw error;
      return true;
    },

    /* ---------------- 1분 간편 문의함 ----------------
       · createInquiry        : 고객(비로그인 포함) 접수 — create_public_inquiry RPC(서버 해시)
       · listInquiries        : 직원만 전체 조회
       · updateInquiryStatus  : 직원만 상태 변경(접수 ↔ 답변완료)
       · replyInquiry         : 직원 답변 저장(staff_reply + 답변완료 + replied_at)
       · getPublicInquiries   : 누구나 — 마스킹된 목록만(id·topic·masked_nickname·status·created_at)
       · unlockInquiry        : 누구나 — 4자리 비밀번호 해시 일치 시에만 content·staff_reply·replied_at
       · deleteInquiry        : 지사장·관리자만(스팸·테스트 정리) */
    async createInquiry(input) {
      const now = new Date().toISOString();
      const contactType = input.contact_type === 'email' ? 'email' : (input.contact_type === 'kakao' ? 'kakao' : '');
      const contactValue = String(input.contact_value || '').trim().slice(0, 120);
      if (!contactType || contactValue.length < 2) throw new Error('답변 받을 카톡 ID 또는 이메일을 입력해 주세요.');
      const pin = String(input.pin || '').trim();
      if (!IQ_PIN_RE.test(pin)) throw new Error('조회 비밀번호를 숫자 4자리로 입력해 주세요.');
      const row = {
        topic: input.topic,
        nickname: String(input.nickname || '').trim().slice(0, 30),
        content: String(input.content || '').trim().slice(0, 500),
        contact_type: contactType,
        contact_value: contactValue
      };
      if (this.mode === 'demo') {
        const list = store.read(K.inquiries, DEMO.inquiries || []);
        const item = Object.assign({
          id: 'inq-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
          status: '접수', memo: '',
          pin_hash: await sha256Hex(pin),
          staff_reply: '', replied_at: null,
          pin_fail_count: 0, pin_locked_until: null,
          created_at: now, updated_at: now, handled_at: null, handled_by: null
        }, row);
        list.unshift(item);
        if (!store.write(K.inquiries, list)) throw new Error('브라우저 저장 공간이 부족해 문의를 저장하지 못했습니다.');
        return item;
      }
      /* anon은 테이블에 직접 접근하지 못하고 이 SECURITY DEFINER RPC만 호출합니다.
         비밀번호 해시·4자리 검증·연락처 검증은 모두 DB 함수 안에서 처리됩니다. */
      const { error } = await this.client.rpc('create_public_inquiry', {
        p_topic: row.topic,
        p_content: row.content,
        p_nickname: row.nickname,
        p_contact_type: row.contact_type,
        p_contact_value: row.contact_value,
        p_pin: pin
      });
      if (error) throw error;
      return true;
    },

    async listInquiries() {
      if (this.mode === 'demo') {
        const list = store.read(K.inquiries, DEMO.inquiries || []);
        return list.slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      }
      if (!this.isStaff()) throw new Error('직원만 문의함을 볼 수 있습니다.');
      const { data, error } = await this.client.from('inquiries')
        .select('id,topic,nickname,content,contact_type,contact_value,status,memo,staff_reply,replied_at,created_at,updated_at,handled_at,handled_by')
        .order('created_at', { ascending: false })
        .limit(300);
      if (error) throw error;
      return data || [];
    },

    async updateInquiryStatus(id, status) {
      if (['접수', '답변완료'].indexOf(status) < 0) throw new Error('알 수 없는 처리 상태입니다.');
      if (this.mode === 'demo') {
        const list = store.read(K.inquiries, DEMO.inquiries || []);
        const item = list.find((x) => x.id === id);
        if (!item) throw new Error('문의를 찾을 수 없습니다.');
        item.status = status;
        item.updated_at = new Date().toISOString();
        item.handled_at = status === '답변완료' ? item.updated_at : null;
        if (!store.write(K.inquiries, list)) throw new Error('변경 내용을 저장하지 못했습니다.');
        return item;
      }
      if (!this.isStaff()) throw new Error('직원만 문의 상태를 바꿀 수 있습니다.');
      const { data, error } = await this.client.from('inquiries')
        .update({ status })
        .eq('id', id)
        .select()
        .maybeSingle();
      if (error) throw error;
      return data;
    },

    /* 직원 답변 저장 — status='답변완료', staff_reply, replied_at(트리거가 서버 시각 기록) */
    async replyInquiry(id, reply) {
      const text = String(reply || '').trim().slice(0, 1000);
      if (text.length < 2) throw new Error('답변 내용을 2자 이상 적어 주세요.');
      if (this.mode === 'demo') {
        const list = store.read(K.inquiries, DEMO.inquiries || []);
        const item = list.find((x) => x.id === id);
        if (!item) throw new Error('문의를 찾을 수 없습니다.');
        const now = new Date().toISOString();
        item.staff_reply = text;
        item.status = '답변완료';
        item.replied_at = now;
        item.handled_at = item.handled_at || now;
        item.updated_at = now;
        if (this.session && this.session.id) item.handled_by = this.session.id;
        if (!store.write(K.inquiries, list)) throw new Error('변경 내용을 저장하지 못했습니다.');
        return item;
      }
      if (!this.isStaff()) throw new Error('직원만 문의에 답변할 수 있습니다.');
      const { data, error } = await this.client.from('inquiries')
        .update({ staff_reply: text, status: '답변완료' })
        .eq('id', id)
        .select('id,topic,nickname,content,contact_type,contact_value,status,memo,staff_reply,replied_at,created_at,updated_at,handled_at,handled_by')
        .maybeSingle();
      if (error) throw error;
      return data;
    },

    /* 공개 비밀글 목록 — anon도 호출 가능. 응답에는 본문·연락처·답변·해시가 절대 포함되지 않음 */
    async getPublicInquiries(limit) {
      const n = Math.min(Math.max(parseInt(limit, 10) || 20, 1), 50);
      const pick = (x) => ({
        id: x.id,
        topic: x.topic,
        masked_nickname: x.masked_nickname || '익명',
        status: x.status === '답변완료' ? '답변완료' : '접수',
        created_at: x.created_at
      });
      if (this.mode === 'demo') {
        const list = store.read(K.inquiries, DEMO.inquiries || []);
        return list
          .filter((x) => x && x.pin_hash)
          .slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
          .slice(0, n)
          .map((x) => pick({ id: x.id, topic: x.topic, masked_nickname: maskNickname(x.nickname), status: x.status, created_at: x.created_at }));
      }
      const { data, error } = await this.client.rpc('get_public_inquiries', { p_limit: n });
      if (error) throw error;
      return (Array.isArray(data) ? data : []).map(pick);
    },

    /* 비밀번호로 문의 열기 — 해시 일치 시에만 content·staff_reply·replied_at 반환 */
    async unlockInquiry(id, pin) {
      const p = String(pin || '').trim();
      if (!IQ_PIN_RE.test(p)) throw new Error('숫자 4자리 비밀번호를 입력해 주세요.');
      if (this.mode === 'demo') {
        const list = store.read(K.inquiries, DEMO.inquiries || []);
        const item = list.find((x) => x.id === id);
        if (!item || !item.pin_hash) throw new Error('문의를 찾을 수 없습니다.');
        if (item.pin_locked_until && new Date(item.pin_locked_until).getTime() > Date.now()) {
          throw new Error('비밀번호를 여러 번 잘못 입력해 잠시 잠겼습니다. 10분 후 다시 시도해 주세요.');
        }
        const hash = await sha256Hex(p);
        if (hash !== item.pin_hash) {
          item.pin_fail_count = (item.pin_fail_count || 0) + 1;
          if (item.pin_fail_count >= IQ_PIN_MAX_FAIL) item.pin_locked_until = new Date(Date.now() + IQ_PIN_LOCK_MS).toISOString();
          item.updated_at = new Date().toISOString();
          store.write(K.inquiries, list);
          throw new Error('비밀번호가 일치하지 않습니다.');
        }
        if (item.pin_fail_count || item.pin_locked_until) {
          item.pin_fail_count = 0;
          item.pin_locked_until = null;
          store.write(K.inquiries, list);
        }
        return {
          content: item.content || '',
          staff_reply: item.staff_reply || '',
          replied_at: item.replied_at || null
        };
      }
      const { data, error } = await this.client.rpc('unlock_inquiry', { p_id: id, p_pin: p });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      if (!row) throw new Error('비밀번호가 일치하지 않습니다.');
      return {
        content: row.content || '',
        staff_reply: row.staff_reply || '',
        replied_at: row.replied_at || null
      };
    },

    async deleteInquiry(id) {
      if (this.mode === 'demo') {
        const list = store.read(K.inquiries, DEMO.inquiries || []).filter((x) => x.id !== id);
        if (!store.write(K.inquiries, list)) throw new Error('삭제 내용을 저장하지 못했습니다.');
        return true;
      }
      if (!this.isManager()) throw new Error('지사장 또는 관리자만 문의를 삭제할 수 있습니다.');
      const { error } = await this.client.from('inquiries').delete().eq('id', id);
      if (error) throw error;
      return true;
    },

    /* ---------------- 간편청구 접수함 (claim_submissions + claim-pdfs) ----------------
       · 고객(비로그인 포함) : PDF/요약 이미지를 비공개 버킷 claim-pdfs에 업로드 +
                               claim_submissions에 상태 '대기'로 INSERT만 (조회·수정·삭제 불가)
       · 직원(로그인)        : 목록 조회 · 상태 변경(대기 ↔ 완료) · signed URL 다운로드 · PDF+행 삭제
       · SQL 미적용(404/401 등) 이면 claimErrorKind(err) === 'not_configured' */
    async createClaimSubmission(input) {
      const inb = input || {};
      let files = Array.isArray(inb.files) && inb.files.length ? inb.files.slice() : [];
      if (!files.length) {
        if (!inb.blob) throw new Error('접수할 청구서 파일이 없습니다.');
        files = [{ insurer: '', blob: inb.blob, pdf_name: inb.pdf_name || 'claim.pdf' }];
      }
      files = files.filter((f) => f && f.blob);
      if (!files.length) throw new Error('접수할 청구서 파일이 없습니다.');
      const single = files.length === 1;
      const now = new Date().toISOString();
      const agentKey = String(inb.agent_key || '').trim().slice(0, 20);
      const agentName = String(inb.agent_name || '').trim().slice(0, 40);
      const applicantName = String(inb.applicant_name || '').trim().slice(0, 40);
      const insurerNames = String(inb.insurer_names || '').trim().slice(0, 200);
      const claimType = String(inb.claim_type || '').trim().slice(0, 60);
      const extOf = (blob) => ((blob.type || '').indexOf('pdf') >= 0 ? 'pdf' : 'png');
      const mimeOf = (blob) => blob.type || 'application/pdf';
      const totalSize = files.reduce((n, f) => n + (f.blob.size || 0), 0);

      if (this.mode === 'demo') {
        const id = 'clm-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
        const paths = [];
        try {
          for (let i = 0; i < files.length; i++) {
            const path = single ? ('demo/' + id + '.' + extOf(files[i].blob))
                                : ('demo/' + id + '-' + i + '.' + extOf(files[i].blob));
            await idbPdfs.put(path, files[i].blob);
            paths.push(path);
          }
        } catch (e) {
          for (const p of paths) { try { await idbPdfs.del(p); } catch (e2) { /* ignore */ } }
          const err = new Error('브라우저 저장 공간에 파일을 저장하지 못했습니다.');
          err.claimKind = 'demo_storage';
          throw err;
        }
        let pdfPath, pdfName;
        if (single) {
          pdfPath = paths[0];
          pdfName = String(files[0].pdf_name || 'claim.pdf').trim().slice(0, 160);
        } else {
          const enc = encodeClaimFiles(files.map((f, i) => ({
            insurer: String(f.insurer || f.pdf_name || ('파일 ' + (i + 1))).slice(0, 30),
            path: paths[i],
            name: String(f.pdf_name || ('claim-' + i + '.pdf')).trim().slice(0, 120),
            size: f.blob.size || 0
          })));
          pdfPath = enc.path; pdfName = enc.name;
        }
        const item = {
          id, created_at: now, updated_at: now,
          agent_key: agentKey, agent_name: agentName,
          applicant_name: applicantName, insurer_names: insurerNames, claim_type: claimType,
          status: '대기', pdf_path: pdfPath, pdf_name: pdfName, pdf_size: totalSize,
          agreed_at: now, handled_at: null, handled_by: null, memo: ''
        };
        const list = store.read(K.claims, []);
        list.unshift(item);
        if (!store.write(K.claims, list)) {
          for (const p of paths) { try { await idbPdfs.del(p); } catch (e) { /* ignore */ } }
          throw new Error('브라우저 저장 공간이 부족해 접수 기록을 저장하지 못했습니다.');
        }
        return item;
      }

      if (!this.client) throw new Error('서버 연결이 없습니다.');
      const d = new Date();
      const p2 = (n) => (n < 10 ? '0' + n : '' + n);
      const stamp = '' + d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) + '-' + p2(d.getHours()) + p2(d.getMinutes()) + p2(d.getSeconds());
      const rand = Math.random().toString(36).slice(2, 8);
      const shortStamp = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      const paths = [];
      for (let i = 0; i < files.length; i++) {
        /* 1개사는 기존 경로 형식 그대로, 여러 곳은 pdf_path 300자 제한에 맞춘 짧은 경로(s/…) */
        const path = single
          ? ('submissions/' + (agentKey || 'none') + '/' + stamp + '-' + rand + '.' + extOf(files[i].blob))
          : ('s/' + (agentKey || 'none') + '/' + shortStamp + '-' + i + '.' + extOf(files[i].blob));
        const up = await this.client.storage.from('claim-pdfs').upload(path, files[i].blob, { contentType: mimeOf(files[i].blob), upsert: false });
        if (up.error) {
          for (const p0 of paths) { try { await this.client.storage.from('claim-pdfs').remove([p0]); } catch (e) { /* ignore */ } }
          up.error.claimStage = 'upload';
          if (claimErrorKind(up.error) === 'error') up.error.claimKind = 'error';
          throw up.error;
        }
        paths.push(path);
      }
      let pdfPath, pdfName;
      if (single) {
        pdfPath = paths[0];
        pdfName = String(files[0].pdf_name || 'claim.pdf').trim().slice(0, 160);
      } else {
        const enc = encodeClaimFiles(files.map((f, i) => ({
          insurer: String(f.insurer || f.pdf_name || ('파일 ' + (i + 1))).slice(0, 30),
          path: paths[i],
          name: String(f.pdf_name || ('claim-' + i + '.pdf')).trim().slice(0, 120),
          size: f.blob.size || 0
        })));
        pdfPath = enc.path; pdfName = enc.name;
      }
      const row = {
        agent_key: agentKey, agent_name: agentName,
        applicant_name: applicantName, insurer_names: insurerNames, claim_type: claimType,
        status: '대기', pdf_path: pdfPath, pdf_name: pdfName, pdf_size: totalSize,
        agreed_at: now
      };
      /* anon에게는 INSERT만 허용(SELECT 권한 없음) → .select()를 붙이지 않습니다 */
      const { error } = await this.client.from('claim_submissions').insert(row);
      if (error) {
        try { await this.client.storage.from('claim-pdfs').remove(paths); } catch (e) { /* ignore */ }
        error.claimStage = 'insert';
        if (claimErrorKind(error) === 'error') error.claimKind = 'error';
        throw error;
      }
      return Object.assign({ id: '', created_at: now, updated_at: now, handled_at: null, handled_by: null }, row);
    },

    async listClaimSubmissions() {
      if (this.mode === 'demo') {
        const list = store.read(K.claims, []);
        return list.slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      }
      if (!this.isStaff()) throw new Error('직원만 접수된 청구함을 볼 수 있습니다.');
      /* memo 컬럼은 선택(SQL 적용 시) — 없으면 기본 컬럼만 조회해 오류가 나지 않게 합니다 */
      const hasMemo = await this.claimMemoSupported();
      const claimCols = 'id,created_at,updated_at,agent_key,agent_name,applicant_name,insurer_names,claim_type,status,pdf_path,pdf_name,pdf_size,agreed_at,handled_at,handled_by' + (hasMemo ? ',memo' : '');
      const { data, error } = await this.client.from('claim_submissions')
        .select(claimCols)
        .order('created_at', { ascending: false })
        .limit(300);
      if (error) throw error;
      return data || [];
    },

    /* 📥 접수함 헤더 배지용 — status='대기' 건수만 가볍게 셉니다(데모 모드 포함). 실패·미적용이면 0 */
    async countPendingClaimSubmissions() {
      if (this.mode === 'demo') {
        try {
          const list = store.read(K.claims, []);
          return (Array.isArray(list) ? list : []).filter((x) => x && x.status !== '완료').length;
        } catch (e) { return 0; }
      }
      if (!this.isStaff()) return 0;
      try {
        const { count, error } = await this.client.from('claim_submissions')
          .select('id', { count: 'exact', head: true })
          .eq('status', '대기');
        if (error) { console.warn('[claim pending] 대기 건수 조회 실패', error); return 0; }
        return typeof count === 'number' ? count : 0;
      } catch (e) {
        console.warn('[claim pending] 대기 건수 조회 실패', e);
        return 0;
      }
    },

    async updateClaimSubmissionStatus(id, status) {
      if (['대기', '완료'].indexOf(status) < 0) throw new Error('알 수 없는 처리 상태입니다.');
      if (this.mode === 'demo') {
        const list = store.read(K.claims, []);
        const item = list.find((x) => x.id === id);
        if (!item) throw new Error('접수 기록을 찾을 수 없습니다.');
        const now = new Date().toISOString();
        item.status = status;
        item.updated_at = now;
        item.handled_at = status === '완료' ? now : null;
        item.handled_by = status === '완료' && this.session ? this.session.id : null;
        if (!store.write(K.claims, list)) throw new Error('변경 내용을 저장하지 못했습니다.');
        return item;
      }
      if (!this.isStaff()) throw new Error('직원만 접수 상태를 바꿀 수 있습니다.');
      const hasMemo2 = await this.claimMemoSupported();
      const updCols = 'id,created_at,updated_at,agent_key,agent_name,applicant_name,insurer_names,claim_type,status,pdf_path,pdf_name,pdf_size,agreed_at,handled_at,handled_by' + (hasMemo2 ? ',memo' : '');
      const { data, error } = await this.client.from('claim_submissions')
        .update({ status })
        .eq('id', id)
        .select(updCols)
        .maybeSingle();
      if (error) throw error;
      return data;
    },

    /* claim_submissions.memo 컬럼 존재 여부 확인(1회 캐시)
       · 스키마 변경 전(2026-12-29 SQL 그대로)에는 memo 컬럼이 없어서, 없으면 오류 없이 건너뛰고
         화면에서는 브라우저 저장(localStorage)으로 대신합니다.
       · 선택 SQL(supabase/2026-12-31-claim-memo.sql)을 실행해 memo 컬럼이 생기면
         자동으로 감지해 DB에 저장·공유합니다. */
    async claimMemoSupported() {
      if (this.mode === 'demo') return true;
      if (!this.isStaff()) return false;
      if (this._memoColOk !== undefined) return this._memoColOk;
      try {
        const { error } = await this.client.from('claim_submissions').select('id,memo').limit(1);
        this._memoColOk = !error;
      } catch (e) { this._memoColOk = false; }
      return this._memoColOk;
    },

    /* 접수 1건의 한줄 사유·메모 저장
       · demo: localStorage 목록의 item.memo
       · live: memo 컬럼이 있으면 UPDATE, 없으면 { stored:'local' } 로 돌려줘 화면이 브라우저에 보관 */
    async saveClaimMemo(id, memo) {
      const text = String(memo == null ? '' : memo).replace(/\s+/g, ' ').trim().slice(0, 60);
      if (!id) throw new Error('접수 기록을 찾을 수 없습니다.');
      if (this.mode === 'demo') {
        const list = store.read(K.claims, []);
        const item = list.find((x) => x.id === id);
        if (!item) throw new Error('접수 기록을 찾을 수 없습니다.');
        item.memo = text;
        item.updated_at = new Date().toISOString();
        if (!store.write(K.claims, list)) throw new Error('변경 내용을 저장하지 못했습니다.');
        return { memo: text, stored: 'db' };
      }
      if (!this.isStaff()) throw new Error('직원만 사유·메모를 저장할 수 있습니다.');
      const hasMemo = await this.claimMemoSupported();
      if (!hasMemo) return { memo: text, stored: 'local' };
      const { data, error } = await this.client.from('claim_submissions')
        .update({ memo: text })
        .eq('id', id)
        .select('id,memo')
        .maybeSingle();
      if (error) throw error;
      return { memo: (data && data.memo != null) ? String(data.memo) : text, stored: 'db' };
    },

    /* PDF 내려받기용 주소 — live: 2분짜리 signed URL / demo: IndexedDB Blob URL
       · file 을 주면 다중 보험사 접수 건의 그 파일(entry.path/entry.name)을 내려받습니다 */
    async getClaimPdfUrl(item, file) {
      const path = (file && file.path) || (item && item.pdf_path);
      if (!item || !path) throw new Error('저장된 청구서 파일이 없습니다.');
      const fileName = (file && file.name) || item.pdf_name || 'claim.pdf';
      if (this.mode === 'demo') {
        const blob = await idbPdfs.get(path);
        if (!blob) throw new Error('저장된 청구서 파일을 찾을 수 없습니다.');
        return { url: URL.createObjectURL(blob), fileName, revoke: true };
      }
      if (!this.isStaff()) throw new Error('직원만 청구서 PDF를 내려받을 수 있습니다.');
      const { data, error } = await this.client.storage.from('claim-pdfs')
        .createSignedUrl(path, 120, { download: fileName });
      if (error) throw error;
      if (!data || !data.signedUrl) throw new Error('다운로드 주소를 만들지 못했습니다.');
      return { url: data.signedUrl, fileName, revoke: false };
    },

    /* 접수 1건 삭제 — 연결된 Storage 파일(다중 보험사면 전부)과 DB 행을 함께 삭제 */
    async deleteClaimSubmission(item) {
      if (!item || !item.id) throw new Error('삭제할 접수 기록이 없습니다.');
      const paths = claimFilePathsOf(item);
      if (this.mode === 'demo') {
        for (const p of paths) { try { await idbPdfs.del(p); } catch (e) { /* ignore */ } }
        const list = store.read(K.claims, []).filter((x) => x.id !== item.id);
        if (!store.write(K.claims, list)) throw new Error('삭제 내용을 저장하지 못했습니다.');
        return true;
      }
      if (!this.isStaff()) throw new Error('직원만 접수 기록을 삭제할 수 있습니다.');
      if (paths.length) {
        const rm = await this.client.storage.from('claim-pdfs').remove(paths);
        if (rm.error) { rm.error.claimStage = 'storage-delete'; throw rm.error; }
      }
      const { error } = await this.client.from('claim_submissions').delete().eq('id', item.id);
      if (error) { error.claimStage = 'db-delete'; throw error; }
      return true;
    },

    claimErrorKind,

    /* ---------------- 권한 헬퍼 ---------------- */
    canEdit(post) {
      if (!post || !this.isStaff()) return false;
      if (this.session.role === 'admin') return true;        // 관리자: 모든 글
      if (this.session.role === 'branch_manager') return true; // 지사장: 지점 전체
      return post.author_id === this.session.id;             // 설계사: 본인 글
    },

    canRead(post) {
      if (!post) return false;
      return !post.is_private || this.isStaff();
    },

    /* 데모 데이터 초기화(설정 모달 안전장치) */
    resetDemo() {
      if (this.mode !== 'demo') return false;
      store.reset();
      store.seed();
      return true;
    }
  };

  window.DB = DB;
})();
