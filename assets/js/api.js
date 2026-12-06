import { CONFIG } from './config.js';
import { normalizeAlias, randomId, safeJsonParse } from './util.js';

export class ApiError extends Error {
  constructor(message, { status = 0, code = 'REQUEST_ERROR' } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

function joinApi(base, path) {
  return `${base}${path}`;
}

async function fetchJson(url, { method = 'GET', body = undefined, timeoutMs = CONFIG.requestTimeoutMs } = {}) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const raw = await response.text();
    let data = null;
    if (raw) {
      try {
        data = JSON.parse(raw);
      } catch {
        data = null;
      }
    }
    if (!response.ok) {
      const message = data?.error?.message || `档案节点返回了异常状态（HTTP ${response.status}）。`;
      throw new ApiError(message, {
        status: response.status,
        code: data?.error?.code || 'HTTP_ERROR',
      });
    }
    if (data === null) {
      throw new ApiError('档案节点返回了无法解析的内容。', { code: 'INVALID_RESPONSE' });
    }
    return data;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error.name === 'AbortError') {
      throw new ApiError('连接档案节点超时。请检查网络后重试。', { code: 'TIMEOUT' });
    }
    throw new ApiError('无法连接档案节点。请稍后重试。', { code: 'NETWORK_ERROR' });
  } finally {
    window.clearTimeout(timeout);
  }
}

function ensureSeedShape(seed) {
  if (!seed || !Array.isArray(seed.categories) || !Array.isArray(seed.documents)) {
    throw new ApiError('档案种子数据格式不正确。', { code: 'INVALID_SEED' });
  }
  return seed;
}

function nextCode(documents, prefix) {
  let max = 0;
  for (const doc of documents) {
    const match = new RegExp(`^${prefix}-(\\d+)$`).exec(String(doc.code || ''));
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `${prefix}-${String(max + 1).padStart(3, '0')}`;
}

function nextOrder(documents, category) {
  return documents
    .filter((doc) => doc.category === category)
    .reduce((max, doc) => Math.max(max, Number(doc.order) || 0), 0) + 1;
}

function assertText(value, label, { min = 0, max = 5000, multiline = false } = {}) {
  if (typeof value !== 'string') {
    throw new ApiError(`${label}格式不正确。`, { code: 'VALIDATION_ERROR' });
  }
  let text = value.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\u0000/g, '');
  if (!multiline) text = text.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ');
  text = text.trim();
  if (text.length < min) throw new ApiError(`${label}至少需要 ${min} 个字符。`, { code: 'VALIDATION_ERROR' });
  if (text.length > max) throw new ApiError(`${label}不能超过 ${max} 个字符。`, { code: 'VALIDATION_ERROR' });
  return text;
}

function normalizeTags(input) {
  const values = Array.isArray(input) ? input : typeof input === 'string' ? input.split(/[,，]/) : [];
  const tags = [];
  for (const value of values) {
    if (typeof value !== 'string') continue;
    const tag = value.trim().slice(0, 24);
    if (tag && !tags.includes(tag)) tags.push(tag);
    if (tags.length >= 8) break;
  }
  return tags;
}

function normalizeCode(value, fallback) {
  if (value === undefined || value === null || String(value).trim() === '') return fallback;
  const code = String(value).trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9-]{1,23}$/.test(code)) {
    throw new ApiError('档案编号只能包含字母、数字和连字符，长度 2–24。', { code: 'VALIDATION_ERROR' });
  }
  return code;
}

function assertCodeUnique(documents, code, exceptId = null) {
  if (documents.some((doc) => doc.id !== exceptId && String(doc.code).toUpperCase() === code.toUpperCase())) {
    throw new ApiError(`档案编号 ${code} 已被占用。`, { code: 'CODE_CONFLICT' });
  }
}

async function sha256Hex(value) {
  if (!globalThis.crypto?.subtle) return null;
  const data = new TextEncoder().encode(value);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export class ArchiveApi {
  constructor({ mode, seed = null, base = CONFIG.apiBase }) {
    this.mode = mode;
    this.seed = seed ? ensureSeedShape(structuredClone(seed)) : null;
    this.base = base;
    this.memoryDb = null;
    this.localSession = null;
  }

  static async connect() {
    const base = CONFIG.apiBase;
    const healthUrl = joinApi(base, '/api/health');
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), CONFIG.healthTimeoutMs);
      const response = await fetch(healthUrl, {
        method: 'GET',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
        cache: 'no-store',
      }).finally(() => window.clearTimeout(timer));
      if (response.ok) {
        const data = await response.json().catch(() => null);
        if (data?.service === 'uwd-archive') {
          return new ArchiveApi({ mode: 'server', base });
        }
      }
    } catch {
      // No API node. Fall through to the GitHub-backed archive.
    }

    if (CONFIG.archiveUrl) {
      try {
        const response = await fetch(CONFIG.archiveUrl, {
          cache: 'no-store',
          headers: { Accept: 'application/json' },
        });
        if (response.ok) {
          const data = await response.json();
          const archive = data?.archive ?? data;
          if (archive && Array.isArray(archive.documents) && Array.isArray(archive.categories)) {
            return new ArchiveApi({ mode: 'remote', seed: ensureSeedShape(archive) });
          }
        }
      } catch {
        // Worker 不可用时回退到本地 seed，保证只读档案仍可打开。
      }
    }

    let seed;
    try {
      const response = await fetch(CONFIG.seedUrl, { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      seed = await response.json();
    } catch {
      throw new ApiError('无法读取本地档案库。请通过 `npm start` 启动节点，或确认 assets/data/seed.json 存在。', {
        code: 'LOCAL_SEED_UNAVAILABLE',
      });
    }
    return new ArchiveApi({ mode: 'local', seed: ensureSeedShape(seed) });
  }

  get capabilities() {
    return {
      sharedReview: this.mode === 'server',
      localAdmin: this.mode === 'local',
      remoteArchive: this.mode === 'remote',
    };
  }

  // ----------------------------- sessions -----------------------------

  async getSession() {
    if (this.mode === 'server') {
      return fetchJson(joinApi(this.base, '/api/session'));
    }
    const session = this.readLocalSession();
    if (!session) return { authenticated: false };
    return {
      authenticated: true,
      role: session.role,
      isAdmin: session.role === 'admin',
      displayName: session.displayName,
      mode: 'local',
    };
  }

  async login(username, password) {
    if (this.mode === 'server') {
      return fetchJson(joinApi(this.base, '/api/session'), {
        method: 'POST',
        body: { username, password },
      });
    }

    const displayName = normalizeAlias(username);
    const passphrase = typeof password === 'string' ? password : '';
    const digest = await sha256Hex(`${CONFIG.localAdminSalt}${displayName}::${passphrase}`);
    let matchedAdmin = null;
    if (digest) {
      for (const account of CONFIG.localAdmins) {
        if (displayName === account.username && digest === account.hash) {
          matchedAdmin = account;
        }
      }
    }
    const isAdmin = Boolean(matchedAdmin);
    const previous = this.readLocalSession();
    const visitorId = previous?.vid || this.getVisitorId();
    const session = {
      vid: visitorId,
      role: isAdmin ? 'admin' : 'visitor',
      displayName: isAdmin ? matchedAdmin.alias || matchedAdmin.username : displayName,
      loginAt: new Date().toISOString(),
    };
    this.writeLocalSession(session);
    return {
      authenticated: true,
      role: session.role,
      isAdmin,
      displayName: session.displayName,
      mode: 'local',
    };
  }

  async logout() {
    if (this.mode === 'server') {
      try {
        await fetchJson(joinApi(this.base, '/api/logout'), { method: 'POST', body: {} });
      } catch {
        // A lost session is already logged out from the UI's point of view.
      }
      return { ok: true };
    }
    this.clearLocalSession();
    return { ok: true };
  }

  // ----------------------------- archive -----------------------------

  async getArchive() {
    if (this.mode === 'server') {
      return fetchJson(joinApi(this.base, '/api/archive'));
    }
    const session = this.requireLocalSession();
    const db = this.mode === 'remote' ? { documents: this.seed.documents } : this.readLocalDb();
    const visible =
      this.mode === 'remote' && session.role === 'admin'
        ? db.documents
        : db.documents.filter(
            (doc) =>
              doc.status === 'published' ||
              (doc.status !== 'published' &&
                doc.submittedBy?.visitorId &&
                doc.submittedBy.visitorId === session.vid)
          );

    const documents = visible.map((doc) => this.serializeLocalDocument(doc, session));
    const categoryCounts = new Map();
    for (const doc of documents) {
      if (doc.status === 'published') {
        categoryCounts.set(doc.category, (categoryCounts.get(doc.category) || 0) + 1);
      }
    }
    const categories = this.seed.categories.map((category) => ({
      ...category,
      count: categoryCounts.get(category.id) || 0,
    }));
    const published = documents.filter((doc) => doc.status === 'published');
    const likes = published.reduce((total, doc) => total + doc.likes, 0);
    const payload = {
      viewer: {
        displayName: session.displayName,
        role: session.role,
        isAdmin: session.role === 'admin',
      },
      categories,
      documents,
      dispatches: Array.isArray(this.seed.dispatches) ? this.seed.dispatches : [],
      siteNotice: this.seed.siteNotice || '',
      meta: {
        node: this.mode === 'remote' ? 'UWD-ARCHIVE-GITHUB' : 'UWD-ARCHIVE-LOCAL',
        protocol: 'OMEGA-7',
        generatedAt: new Date().toISOString(),
        published: published.length,
        likes,
        mode: this.mode,
      },
    };
    if (session.role === 'admin') {
      payload.adminStats = {
        pending: documents.filter((doc) => doc.status === 'pending').length,
        rejected: documents.filter((doc) => doc.status === 'rejected').length,
        published: published.length,
        protected: documents.filter((doc) => doc.protected).length,
        likes,
        total: documents.length,
      };
    }
    return payload;
  }

  async toggleLike(documentId) {
    if (this.mode === 'server') {
      return fetchJson(joinApi(this.base, `/api/documents/${encodeURIComponent(documentId)}/like`), {
        method: 'POST',
        body: {},
      });
    }
    if (this.mode === 'remote') {
      throw new ApiError('点赞数据暂未接入共享数据源。', { code: 'NOT_SUPPORTED' });
    }
    const session = this.requireLocalSession();
    const db = this.readLocalDb();
    const doc = db.documents.find((item) => item.id === documentId);
    if (!doc || doc.status !== 'published') {
      throw new ApiError('这份档案不存在，或尚未归档。', { code: 'DOCUMENT_NOT_FOUND' });
    }
    if (!Array.isArray(doc.likedBy)) doc.likedBy = [];
    const index = doc.likedBy.indexOf(session.vid);
    if (index >= 0) {
      doc.likedBy.splice(index, 1);
      doc.likes = Math.max(0, Number(doc.likes) - 1);
    } else {
      doc.likedBy.push(session.vid);
      doc.likes = Number(doc.likes) + 1;
    }
    this.saveLocalDb(db);
    return { likes: doc.likes, liked: index < 0 };
  }

  async submitDocument(payload) {
    if (this.mode === 'server') {
      return fetchJson(joinApi(this.base, '/api/submissions'), {
        method: 'POST',
        body: payload,
      });
    }
    if (this.mode === 'remote') {
      throw new ApiError('请使用 /submit/ 投稿页提交记述。', { code: 'USE_SUBMIT_PAGE' });
    }
    const session = this.requireLocalSession();
    if (session.role === 'admin') {
      throw new ApiError('代行者请通过权限中枢新建档案。', { code: 'ADMIN_USE_CONSOLE' });
    }
    const db = this.readLocalDb();
    const title = assertText(payload?.title, '标题', { min: 2, max: 80 });
    const text = assertText(payload?.body, '正文', { min: 20, max: 20000, multiline: true });
    const summaryInput = typeof payload?.summary === 'string' ? payload.summary.trim() : '';
    const summary = summaryInput
      ? assertText(payload.summary, '摘要', { min: 8, max: 320 })
      : text.replace(/\s+/g, ' ').slice(0, 160);
    const timestamp = new Date().toISOString();
    const doc = {
      id: `doc-${randomId()}`,
      code: nextCode(db.documents, 'REC'),
      title,
      category: 'visitor',
      summary,
      classification: '公开',
      status: 'pending',
      protected: false,
      featured: false,
      author: session.displayName,
      submittedBy: { visitorId: session.vid, alias: session.displayName },
      tags: ['访客记述'],
      createdAt: timestamp,
      updatedAt: timestamp,
      publishedAt: null,
      reviewNote: '',
      reviewedBy: null,
      reviewedAt: null,
      likes: 0,
      likedBy: [],
      order: nextOrder(db.documents, 'visitor'),
      body: text,
    };
    db.documents.push(doc);
    this.saveLocalDb(db);
    return { ok: true, document: this.serializeLocalDocument(doc, session) };
  }

  // ----------------------------- admin -----------------------------

  async createDocument(payload) {
    if (this.mode === 'server') {
      return fetchJson(joinApi(this.base, '/api/admin/documents'), { method: 'POST', body: payload });
    }
    if (this.mode === 'remote') {
      throw new ApiError('请使用 Decap 审核后台新建档案。', { code: 'USE_DECAP' });
    }
    const session = this.requireLocalAdmin();
    const db = this.readLocalDb();
    const title = assertText(payload?.title, '标题', { min: 2, max: 80 });
    const text = assertText(payload?.body, '正文', { min: 20, max: 40000, multiline: true });
    const summary = assertText(payload?.summary || '', '摘要', { min: 0, max: 320 });
    const category = payload?.category || 'visitor';
    if (!this.seed.categories.some((item) => item.id === category)) {
      throw new ApiError('档案分类不存在。', { code: 'VALIDATION_ERROR' });
    }
    const code = normalizeCode(payload?.code, nextCode(db.documents, 'UWD'));
    assertCodeUnique(db.documents, code);
    const timestamp = new Date().toISOString();
    const doc = {
      id: `doc-${randomId()}`,
      code,
      title,
      category,
      summary,
      classification: payload?.classification || '内部',
      status: 'published',
      protected: false,
      featured: Boolean(payload?.featured),
      author: session.displayName,
      submittedBy: null,
      tags: normalizeTags(payload?.tags).length ? normalizeTags(payload.tags) : ['联盟档案'],
      createdAt: timestamp,
      updatedAt: timestamp,
      publishedAt: timestamp,
      reviewNote: '',
      reviewedBy: session.displayName,
      reviewedAt: timestamp,
      likes: 0,
      likedBy: [],
      order: nextOrder(db.documents, category),
      body: text,
    };
    db.documents.push(doc);
    this.saveLocalDb(db);
    return { ok: true, document: this.serializeLocalDocument(doc, session) };
  }

  async updateDocument(documentId, payload) {
    if (this.mode === 'server') {
      return fetchJson(joinApi(this.base, `/api/admin/documents/${encodeURIComponent(documentId)}`), {
        method: 'PATCH',
        body: payload,
      });
    }
    if (this.mode === 'remote') {
      throw new ApiError('请使用 Decap 审核后台修改档案。', { code: 'USE_DECAP' });
    }
    const session = this.requireLocalAdmin();
    const db = this.readLocalDb();
    const doc = db.documents.find((item) => item.id === documentId);
    if (!doc) throw new ApiError('档案不存在。', { code: 'DOCUMENT_NOT_FOUND' });
    if (doc.protected) {
      throw new ApiError('核心档案为只读，任何权限均不可修改。', { code: 'CORE_PROTECTED' });
    }
    if ('title' in payload) doc.title = assertText(payload.title, '标题', { min: 2, max: 80 });
    if ('summary' in payload) doc.summary = assertText(payload.summary, '摘要', { min: 0, max: 320 });
    if ('body' in payload) doc.body = assertText(payload.body, '正文', { min: 20, max: 40000, multiline: true });
    if ('category' in payload) {
      if (!this.seed.categories.some((item) => item.id === payload.category)) {
        throw new ApiError('档案分类不存在。', { code: 'VALIDATION_ERROR' });
      }
      if (doc.category !== payload.category) {
        doc.category = payload.category;
        doc.order = nextOrder(db.documents, doc.category);
      }
    }
    if ('classification' in payload) doc.classification = payload.classification;
    if ('tags' in payload) doc.tags = normalizeTags(payload.tags);
    if ('featured' in payload) doc.featured = Boolean(payload.featured);
    if ('code' in payload) {
      const code = normalizeCode(payload.code, doc.code);
      assertCodeUnique(db.documents, code, doc.id);
      doc.code = code;
    }
    doc.updatedAt = new Date().toISOString();
    this.saveLocalDb(db);
    return { ok: true, document: this.serializeLocalDocument(doc, session) };
  }

  async reviewDocument(documentId, action, note = '') {
    if (this.mode === 'server') {
      return fetchJson(joinApi(this.base, `/api/admin/documents/${encodeURIComponent(documentId)}/review`), {
        method: 'POST',
        body: { action, note },
      });
    }
    if (this.mode === 'remote') {
      throw new ApiError('请使用 Decap 审核后台修改档案状态。', { code: 'USE_DECAP' });
    }
    const session = this.requireLocalAdmin();
    if (!['approve', 'reject'].includes(action)) {
      throw new ApiError('未知的审核操作。', { code: 'INVALID_ACTION' });
    }
    const db = this.readLocalDb();
    const doc = db.documents.find((item) => item.id === documentId);
    if (!doc) throw new ApiError('档案不存在。', { code: 'DOCUMENT_NOT_FOUND' });
    if (doc.protected) throw new ApiError('核心档案不受人工审核流程影响。', { code: 'CORE_PROTECTED' });
    const timestamp = new Date().toISOString();
    if (action === 'approve') {
      doc.status = 'published';
      doc.publishedAt = timestamp;
      doc.reviewNote = note.trim();
    } else {
      if (note.trim().length < 2) {
        throw new ApiError('驳回时请填写审核意见。', { code: 'VALIDATION_ERROR' });
      }
      doc.status = 'rejected';
      doc.publishedAt = null;
      doc.reviewNote = note.trim();
    }
    doc.reviewedBy = session.displayName;
    doc.reviewedAt = timestamp;
    doc.updatedAt = timestamp;
    this.saveLocalDb(db);
    return { ok: true, document: this.serializeLocalDocument(doc, session) };
  }

  async deleteDocument(documentId) {
    if (this.mode === 'server') {
      return fetchJson(joinApi(this.base, `/api/admin/documents/${encodeURIComponent(documentId)}`), {
        method: 'DELETE',
      });
    }
    if (this.mode === 'remote') {
      throw new ApiError('请使用 Decap 审核后台删除档案。', { code: 'USE_DECAP' });
    }
    this.requireLocalAdmin();
    const db = this.readLocalDb();
    const index = db.documents.findIndex((item) => item.id === documentId);
    if (index < 0) throw new ApiError('档案不存在。', { code: 'DOCUMENT_NOT_FOUND' });
    if (db.documents[index].protected) {
      throw new ApiError('核心档案不可删除。', { code: 'CORE_PROTECTED' });
    }
    db.documents.splice(index, 1);
    this.saveLocalDb(db);
    return { ok: true };
  }

  // ----------------------------- local persistence -----------------------------

  readLocalSession() {
    if (this.localSession) return this.localSession;
    const raw = sessionStorage.getItem(CONFIG.localSessionKey);
    const parsed = safeJsonParse(raw, null);
    if (!parsed || !parsed.vid || !parsed.role || !parsed.displayName) return null;
    this.localSession = parsed;
    return parsed;
  }

  writeLocalSession(session) {
    this.localSession = session;
    sessionStorage.setItem(CONFIG.localSessionKey, JSON.stringify(session));
  }

  clearLocalSession() {
    this.localSession = null;
    sessionStorage.removeItem(CONFIG.localSessionKey);
  }

  requireLocalSession() {
    const session = this.readLocalSession();
    if (!session) {
      throw new ApiError('访问链路已失效，请重新进入档案库。', {
        status: 401,
        code: 'SESSION_REQUIRED',
      });
    }
    return session;
  }

  requireLocalAdmin() {
    const session = this.requireLocalSession();
    if (session.role !== 'admin') {
      throw new ApiError('该操作需要代行者权限。', { status: 403, code: 'ADMIN_REQUIRED' });
    }
    return session;
  }

  getVisitorId() {
    let id = localStorage.getItem(CONFIG.visitorIdKey);
    if (!id) {
      id = randomId();
      localStorage.setItem(CONFIG.visitorIdKey, id);
    }
    return id;
  }

  readLocalDb() {
    if (this.memoryDb) return structuredClone(this.memoryDb);
    const raw = localStorage.getItem(CONFIG.localDbKey);
    const parsed = safeJsonParse(raw, null);
    if (parsed?.schemaVersion === 1 && Array.isArray(parsed.documents)) {
      this.memoryDb = parsed;
      return structuredClone(parsed);
    }
    const fresh = {
      schemaVersion: 1,
      createdAt: new Date().toISOString(),
      documents: structuredClone(this.seed.documents),
    };
    this.memoryDb = fresh;
    this.saveLocalDb(fresh);
    return structuredClone(fresh);
  }

  saveLocalDb(db) {
    this.memoryDb = structuredClone(db);
    try {
      localStorage.setItem(CONFIG.localDbKey, JSON.stringify(db));
    } catch {
      throw new ApiError('本地档案存储空间不足，无法写入。', { code: 'STORAGE_ERROR' });
    }
  }

  serializeLocalDocument(doc, session) {
    const isAdmin = session.role === 'admin';
    const isMine = Boolean(doc.submittedBy?.visitorId && doc.submittedBy.visitorId === session.vid);
    const likedBy = Array.isArray(doc.likedBy) ? doc.likedBy : [];
    const includeNote = isAdmin || (isMine && doc.status === 'rejected');
    return {
      id: doc.id,
      code: doc.code,
      title: doc.title,
      category: doc.category,
      summary: doc.summary || '',
      body: doc.body || '',
      classification: doc.classification || '公开',
      status: doc.status || 'published',
      protected: Boolean(doc.protected),
      featured: Boolean(doc.featured),
      author: doc.author || '未署名',
      submittedBy: doc.submittedBy ? { alias: doc.submittedBy.alias || '匿名访客' } : null,
      tags: Array.isArray(doc.tags) ? doc.tags : [],
      createdAt: doc.createdAt || null,
      updatedAt: doc.updatedAt || null,
      publishedAt: doc.publishedAt || null,
      reviewedAt: doc.reviewedAt || null,
      reviewedBy: doc.reviewedBy || null,
      likes: Number(doc.likes) || 0,
      liked: likedBy.includes(session.vid),
      mine: isMine,
      ...(includeNote ? { reviewNote: doc.reviewNote || '' } : {}),
    };
  }
}
