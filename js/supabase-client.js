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
    session: 'p227.session',
    seeded: 'p227.seeded.v1'
  };
  const clone = (v) => JSON.parse(JSON.stringify(v));

  const hasCreds = () =>
    !!(String(window.SUPABASE_URL).trim() && String(window.SUPABASE_ANON_KEY).trim());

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
      [K.settings, K.staff, K.posts, K.inquiries, K.session, K.seeded].forEach((k) => localStorage.removeItem(k));
    }
  };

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
        return this.getStaffSync().filter((s) => s.show_in_banner !== false);
      }
      const { data, error } = await this.client.from('public_staff_profiles').select('*').order('sort_order', { ascending: true });
      if (error) { console.warn('[supabase] 직원 목록 조회 실패', error); return []; }
      return data || [];
    },

    async getAuthors() {
      if (this.mode === 'demo') {
        return this.getStaffSync().map((s) => ({ id: s.id, name: s.name, role: s.role, title: s.title, specialty: s.specialty }));
      }
      const { data, error } = await this.client.from('public_author_names').select('*');
      if (error) { console.warn('[supabase] 작성자 목록 조회 실패', error); return []; }
      return data || [];
    },

    async getStaffAdmin() {
      if (this.mode === 'demo') return this.getStaffSync();
      const { data, error } = await this.client.from('profiles')
        .select('id,name,role,title,specialty,phone,open_chat_url,show_in_banner,sort_order')
        .order('sort_order', { ascending: true });
      if (error) { console.warn('[supabase] 계정 목록 조회 실패', error); return []; }
      return data || [];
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
       · createInquiry        : 고객(비로그인 포함) 접수 — anon INSERT
       · listInquiries        : 직원만 전체 조회
       · updateInquiryStatus  : 직원만 상태 변경(접수 ↔ 답변완료)
       · deleteInquiry        : 지사장·관리자만(스팸·테스트 정리) */
    async createInquiry(input) {
      const now = new Date().toISOString();
      /* 연락처는 카톡 ID 또는 이메일 중 하나를 필수로 받습니다(2026-12-23 개편).
         DB의 check 제약(contact_type in ('none','kakao','email'))에는 kakao/email만 보내므로
         기존 SQL을 이미 실행한 DB에서도 그대로 호환됩니다. */
      const contactType = input.contact_type === 'email' ? 'email' : (input.contact_type === 'kakao' ? 'kakao' : '');
      const contactValue = String(input.contact_value || '').trim().slice(0, 120);
      if (!contactType || contactValue.length < 2) throw new Error('답변 받을 카톡 ID 또는 이메일을 입력해 주세요.');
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
          id: 'inq-' + Date.now(),
          status: '접수', memo: '',
          created_at: now, updated_at: now, handled_at: null, handled_by: null
        }, row);
        list.unshift(item);
        if (!store.write(K.inquiries, list)) throw new Error('브라우저 저장 공간이 부족해 문의를 저장하지 못했습니다.');
        return item;
      }
      /* anon에게 SELECT 권한은 없으므로 RETURNING 없이 INSERT만 합니다. */
      const { error } = await this.client.from('inquiries').insert(row);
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
        .select('id,topic,nickname,content,contact_type,contact_value,status,memo,created_at,updated_at,handled_at,handled_by')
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
