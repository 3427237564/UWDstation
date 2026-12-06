import { ArchiveApi, ApiError } from './api.js';
import { CONFIG } from './config.js';
import {
  findDocuments,
  renderAdmin,
  renderDocument,
  renderHome,
  renderNotFound,
  renderSearchResults,
  renderSection,
  renderSidebar,
  renderSubmissionSuccess,
  renderSubmissions,
  renderSubmit,
  buildDocumentEditor,
  buildRejectDialog,
} from './views.js';
import { confirmModal, openModal, toast } from './ui.js';
import {
  categoryFor,
  escapeHtml,
  formatClock,
  formatDate,
  formatNumber,
  initialFor,
  normalizeAlias,
  setBusy,
  sleep,
} from './util.js';

const state = {
  api: null,
  session: null,
  categories: [],
  documents: [],
  dispatches: [],
  siteNotice: '',
  meta: null,
  adminStats: null,
  route: { name: 'home' },
  lastSubmission: null,
};

let isLoggingIn = false;
let clockTimer = null;
let searchResults = [];
let searchLastQuery = '';
let progressFrame = null;
let adminVeilTimer = null;
let expiryInProgress = false;

const dom = {};
const loginStatus = {
  text: '等待身份协议握手',
  code: 'AWAITING HANDSHAKE',
};

function cacheDom() {
  dom.loginScreen = document.getElementById('login-screen');
  dom.app = document.getElementById('app');
  dom.loginForm = document.getElementById('login-form');
  dom.loginName = document.getElementById('login-name');
  dom.loginPassword = document.getElementById('login-password');
  dom.loginSubmit = document.getElementById('login-submit');
  dom.loginError = document.getElementById('login-error');
  dom.loginStatus = document.getElementById('login-status');
  dom.passwordToggle = document.getElementById('password-toggle');
  dom.view = document.getElementById('view');
  dom.sidebar = document.getElementById('sidebar');
  dom.sidebarContent = document.getElementById('sidebar-content');
  dom.sidebarScrim = document.getElementById('sidebar-scrim');
  dom.menuToggle = document.getElementById('menu-toggle');
  dom.searchOpen = document.getElementById('search-open');
  dom.searchDialog = document.getElementById('search-dialog');
  dom.searchInput = document.getElementById('global-search');
  dom.searchResults = document.getElementById('search-results');
  dom.searchCount = document.getElementById('search-count');
  dom.searchClose = document.getElementById('search-close');
  dom.sessionName = document.getElementById('session-name');
  dom.roleLine = document.getElementById('role-line');
  dom.sessionAvatar = document.getElementById('session-avatar');
  dom.adminChip = document.getElementById('admin-chip');
  dom.headerSubmit = document.getElementById('header-submit');
  dom.nodeClock = document.getElementById('node-clock');
  dom.loginClock = document.getElementById('login-clock');
  dom.stripDispatch = document.getElementById('strip-dispatch');
  dom.footerMode = document.getElementById('footer-mode');
  dom.bootError = document.getElementById('boot-error');
  dom.bootErrorMessage = document.getElementById('boot-error-message');
  dom.bootRetry = document.getElementById('boot-retry');
  dom.readingProgress = document.getElementById('reading-progress');
  dom.adminVeil = document.getElementById('admin-veil');
  dom.toastRoot = document.getElementById('toast-root');
}

function init() {
  cacheDom();
  bindStaticEvents();
  startClock();
  boot().catch(showBootError);
}

function bindStaticEvents() {
  dom.loginForm.addEventListener('submit', onLoginSubmit);
  dom.passwordToggle.addEventListener('click', togglePasswordVisibility);
  dom.menuToggle.addEventListener('click', toggleSidebar);
  dom.sidebarScrim.addEventListener('click', closeSidebar);
  dom.searchOpen.addEventListener('click', openSearch);
  dom.searchClose.addEventListener('click', closeSearch);
  dom.searchDialog.addEventListener('close', () => {
    if (!document.querySelector('dialog[open]')) document.body.classList.remove('modal-open');
  });
  dom.searchDialog.addEventListener('click', (event) => {
    if (event.target === dom.searchDialog) closeSearch();
  });
  dom.searchInput.addEventListener('input', () => {
    updateSearch(dom.searchInput.value);
  });
  dom.searchInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      const first = dom.searchResults.querySelector('[data-search-result]');
      if (first) first.click();
    }
  });
  dom.bootRetry?.addEventListener('click', () => window.location.reload());

  document.addEventListener('click', onDocumentClick);
  document.addEventListener('keydown', onKeyDown);
  window.addEventListener('hashchange', onHashChange);
  window.addEventListener('scroll', requestProgressUpdate, { passive: true });
  window.addEventListener('resize', requestProgressUpdate);
  window.addEventListener('resize', () => {
    if (window.innerWidth > 940) closeSidebar();
  });
}

function startClock() {
  const tick = () => {
    const now = new Date();
    const text = formatClock(now);
    if (dom.nodeClock) dom.nodeClock.textContent = text;
    if (dom.loginClock) dom.loginClock.textContent = text;
  };
  tick();
  clockTimer = window.setInterval(tick, 1000);
}

async function boot() {
  setLoginStatus('正在建立梦境链路…', 'ESTABLISHING DREAM LINK');
  if (dom.loginSubmit) dom.loginSubmit.disabled = true;
  try {
    state.api = await ArchiveApi.connect();
    if (dom.footerMode) {
      dom.footerMode.textContent =
        state.api.mode === 'server'
          ? 'SERVER NODE / SYNCED'
          : state.api.mode === 'remote'
            ? 'GITHUB NODE / SYNCED'
            : 'LOCAL NODE / DEMO';
    }
    const session = await state.api.getSession();
    if (session.authenticated && hasSessionFlag()) {
      await enterApp(session, { fromLogin: false });
    } else {
      showLoginScreen();
      setLoginStatus(
        '档案节点已就绪',
        state.api.mode === 'server'
          ? 'NODE 01 / SHARED ARCHIVE'
          : state.api.mode === 'remote'
            ? 'GITHUB NODE / READY'
            : 'LOCAL MIRROR / READY'
      );
      dom.loginSubmit.disabled = false;
      window.setTimeout(() => dom.loginName?.focus({ preventScroll: true }), 250);
    }
  } catch (error) {
    showBootError(error);
  }
}

function setLoginStatus(text, code, { error = false } = {}) {
  loginStatus.text = text;
  loginStatus.code = code;
  if (!dom.loginStatus) return;
  dom.loginStatus.classList.toggle('is-error', error);
  const textNode = dom.loginStatus.querySelector('.status-text');
  const codeNode = dom.loginStatus.querySelector('.status-code');
  if (textNode) textNode.textContent = text;
  if (codeNode) codeNode.textContent = code;
}

function setLoginError(message) {
  if (!dom.loginError) return;
  dom.loginError.textContent = message || '';
  dom.loginError.hidden = !message;
}

function togglePasswordVisibility() {
  const isPassword = dom.loginPassword.type === 'password';
  dom.loginPassword.type = isPassword ? 'text' : 'password';
  dom.passwordToggle.setAttribute('aria-pressed', String(isPassword));
  dom.passwordToggle.setAttribute('aria-label', isPassword ? '隐藏通行密语' : '显示通行密语');
  dom.passwordToggle.querySelector('use')?.setAttribute('href', isPassword ? '#i-eye-off' : '#i-eye');
}

function resetPasswordField() {
  if (!dom.loginPassword) return;
  dom.loginPassword.type = 'password';
  dom.passwordToggle.setAttribute('aria-pressed', 'false');
  dom.passwordToggle.setAttribute('aria-label', '显示通行密语');
  dom.passwordToggle.querySelector('use')?.setAttribute('href', '#i-eye');
}

function setLoginBusy(busy) {
  if (!dom.loginSubmit) return;
  dom.loginSubmit.disabled = busy;
  dom.loginSubmit.classList.toggle('is-loading', busy);
  const label = dom.loginSubmit.querySelector('.button-label');
  if (label) label.textContent = busy ? '正在核验身份' : '进入档案库';
}

async function onLoginSubmit(event) {
  event.preventDefault();
  if (isLoggingIn) return;
  if (!state.api) {
    setLoginError('档案链路尚未建立。请等待节点连接后重试。');
    return;
  }

  const username = dom.loginName.value.trim();
  const password = dom.loginPassword.value;
  setLoginError('');

  if (!username || !password) {
    setLoginError('请先填写访问代号与通行密语，以完成档案节点握手。');
    (!username ? dom.loginName : dom.loginPassword).focus();
    return;
  }

  isLoggingIn = true;
  setLoginBusy(true);
  setLoginStatus('正在建立梦境链路…', 'ESTABLISHING DREAM LINK');
  const statusSequence = [
    window.setTimeout(() => setLoginStatus('正在核验访问协议 Ω-7…', 'VERIFYING PROTOCOL'), 240),
    window.setTimeout(() => setLoginStatus('正在同步档案目录…', 'SYNCING ARCHIVE INDEX'), 600),
    window.setTimeout(() => setLoginStatus('正在分配阅览层级…', 'ASSIGNING CLEARANCE'), 900),
  ];

  try {
    const [session] = await Promise.all([
      state.api.login(username, password),
      sleep(CONFIG.transitionMinimumMs),
    ]);
    statusSequence.forEach((timer) => window.clearTimeout(timer));
    setLoginStatus('身份协议已确认 · 正在进入档案库', 'ACCESS GRANTED');
    setSessionFlag(true);
    dom.loginPassword.value = '';
    await enterApp(session, { fromLogin: true });
  } catch (error) {
    statusSequence.forEach((timer) => window.clearTimeout(timer));
    setLoginError(error?.message || '身份协议握手失败。请稍后重试。');
    setLoginStatus('链路握手失败', 'HANDSHAKE FAILED', { error: true });
    setLoginBusy(false);
  } finally {
    isLoggingIn = false;
  }
}

async function enterApp(session, { fromLogin }) {
  state.session = {
    displayName: session.displayName || '匿名访问者',
    role: session.role === 'admin' ? 'admin' : 'visitor',
    isAdmin: Boolean(session.isAdmin),
  };
  state.lastSubmission = null;
  applySessionToShell();

  if (!window.location.hash || window.location.hash === '#') {
    history.replaceState(null, '', '#/');
  }

  if (fromLogin) {
    dom.loginScreen.classList.add('is-leaving');
    dom.app.hidden = false;
    dom.app.classList.add('is-entering');
    window.setTimeout(() => {
      dom.loginScreen.hidden = true;
      dom.loginScreen.classList.remove('is-leaving');
      dom.app.classList.remove('is-entering');
    }, 480);
  } else {
    dom.loginScreen.hidden = true;
    dom.app.hidden = false;
  }

  dom.view.innerHTML = `<div class="loading-view"><div class="loading-mark">
    <svg viewBox="0 0 120 120" aria-hidden="true"><use href="#i-sigil"></use></svg>
    <span>正在同步档案目录 · SYNCING ARCHIVE</span>
  </div></div>`;
  dom.sidebarContent.innerHTML = '';
  closeSidebar();

  try {
    await loadArchive();
    renderRoute({ scroll: true });
    if (fromLogin && state.session.isAdmin) {
      window.setTimeout(showAdminVeil, 320);
    }
    if (fromLogin && state.api.mode === 'local') {
      toast('当前为本地镜像。未能连接 GitHub 内容节点，修改仍只保存在此浏览器。', 'info');
    } else if (fromLogin && state.api.mode === 'remote') {
      toast('已连接 GitHub 档案节点。编辑、删除、审核请使用 Decap 审核后台。', 'info');
    }
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      expireSession('会话已失效，请重新进入档案库。');
      return;
    }
    renderArchiveError(error);
  }
}

function applySessionToShell() {
  if (!state.session) return;
  const admin = state.session.isAdmin;
  try {
    if (admin) localStorage.setItem('uwd.admin.unlocked', '1');
    else localStorage.removeItem('uwd.admin.unlocked');
  } catch {
    /* 隐私模式下忽略存储错误 */
  }
  document.body.classList.toggle('is-admin', admin);
  document.body.dataset.mode = state.api?.mode || 'local';
  dom.sessionName.textContent = state.session.displayName;
  dom.roleLine.textContent = admin ? '代行者 / 深度权限' : '档案访问者 / 公开层';
  dom.sessionAvatar.textContent = initialFor(state.session.displayName);
  dom.adminChip.hidden = !admin;
  dom.headerSubmit.hidden = false;
  dom.headerSubmit.removeAttribute('aria-hidden');
  if (dom.footerMode) {
    dom.footerMode.textContent =
      state.api?.mode === 'server'
        ? 'SERVER NODE / SYNCED'
        : state.api?.mode === 'remote'
          ? 'GITHUB NODE / SYNCED'
          : 'LOCAL NODE / DEMO';
  }
}

async function loadArchive() {
  const data = await state.api.getArchive();
  applyArchive(data);
  return data;
}

function applyArchive(data) {
  state.categories = Array.isArray(data.categories) ? data.categories : [];
  state.documents = Array.isArray(data.documents) ? data.documents : [];
  state.dispatches = Array.isArray(data.dispatches) ? data.dispatches : [];
  state.siteNotice = data.siteNotice || '';
  state.meta = data.meta || {};
  state.adminStats = data.adminStats || null;
  if (data.viewer) {
    state.session = {
      displayName: data.viewer.displayName || state.session?.displayName || '匿名访问者',
      role: data.viewer.role === 'admin' ? 'admin' : 'visitor',
      isAdmin: Boolean(data.viewer.isAdmin),
    };
    applySessionToShell();
  }
  if (state.dispatches[0] && dom.stripDispatch) {
    dom.stripDispatch.textContent = state.dispatches[0];
  }
}

function getDocument(id) {
  return state.documents.find((doc) => doc.id === id) || null;
}

function parseRoute() {
  const raw = window.location.hash.replace(/^#/, '') || '/';
  const path = raw.split('?')[0];
  const parts = path.split('/').filter(Boolean).map((part) => {
    try {
      return decodeURIComponent(part);
    } catch {
      return part;
    }
  });

  if (!parts.length) return { name: 'home' };
  if (parts[0] === 'section' && parts[1]) return { name: 'section', categoryId: parts[1] };
  if (parts[0] === 'doc' && parts[1]) return { name: 'doc', documentId: parts[1] };
  if (parts[0] === 'submit') return { name: 'submit' };
  if (parts[0] === 'submissions') return { name: 'submissions' };
  if (parts[0] === 'admin') {
    return { name: 'admin', adminTab: parts[1] === 'library' ? 'library' : 'review' };
  }
  return { name: 'not-found' };
}

function renderRoute({ scroll = true } = {}) {
  if (!state.session || !state.api) return;

  // 旧的站内投稿路由统一跳到共享投稿页，避免写入浏览器 localStorage。
  if (window.location.hash === '#/submit' || window.location.hash.startsWith('#/submit?')) {
    window.location.replace('/submit/');
    return;
  }

  const route = parseRoute();
  let documentForRoute = null;
  let pageTitle = '档案库';

  if (route.name === 'section') {
    const category = state.categories.find((item) => item.id === route.categoryId);
    if (!category) route.name = 'not-found';
    else pageTitle = category.title;
  } else if (route.name === 'doc') {
    documentForRoute = getDocument(route.documentId);
    if (!documentForRoute) route.name = 'not-found';
    else {
      route.document = documentForRoute;
      pageTitle = documentForRoute.title;
    }
  } else if (route.name === 'submit') {
    pageTitle = '提交记述';
  } else if (route.name === 'submissions') {
    pageTitle = '我的档卷';
    if (state.session.isAdmin) route.name = 'not-found';
  } else if (route.name === 'admin') {
    pageTitle = '代行者权限中枢';
    if (!state.session.isAdmin) route.name = 'not-found';
  } else if (route.name === 'home') {
    pageTitle = '档案总览';
  } else {
    pageTitle = '档案不存在';
  }

  state.route = route;

  let html = '';
  if (route.name === 'home') html = renderHome(state);
  else if (route.name === 'section') html = renderSection(state, route.categoryId);
  else if (route.name === 'doc') html = renderDocument(state, documentForRoute);
  else if (route.name === 'submit') {
    html = state.lastSubmission ? renderSubmissionSuccess(state, state.lastSubmission) : renderSubmit(state);
  } else if (route.name === 'submissions') html = renderSubmissions(state);
  else if (route.name === 'admin') html = renderAdmin(state, route.adminTab);
  else html = renderNotFound(state);

  const sidebarScroll = dom.sidebarContent.scrollTop;
  dom.sidebarContent.innerHTML = renderSidebar(state);
  dom.sidebarContent.scrollTop = sidebarScroll;
  dom.view.innerHTML = html;
  dom.view.classList.remove('route-enter');
  void dom.view.offsetWidth;
  dom.view.classList.add('route-enter');

  document.title = `${pageTitle} · UWD ARCHIVE`;
  bindView();
  closeSidebar();
  if (scroll) window.scrollTo({ top: 0, behavior: 'auto' });
  window.requestAnimationFrame(updateReadingProgress);
}

function bindView() {
  bindSubmissionForm();
  bindCounterFields();
  bindAdminSearch();
}

function bindSubmissionForm() {
  const form = document.getElementById('submission-form');
  if (!form) return;
  bindCounterFields();
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const errorBox = document.getElementById('submission-error');
    const submitButton = document.getElementById('submission-submit');
    const title = form.elements.title.value.trim();
    const summary = form.elements.summary.value.trim();
    const body = form.elements.body.value.trim();
    const error = validateSubmission({ title, summary, body });
    if (error) {
      showInlineError(errorBox, error);
      return;
    }
    showInlineError(errorBox, '');
    setBusy(submitButton, true, '正在封存记述…');
    try {
      const result = await state.api.submitDocument({ title, summary, body });
      state.lastSubmission = result.document;
      await loadArchive();
      renderRoute({ scroll: true });
      toast('记述已进入待审队列。', 'success');
    } catch (errorCaught) {
      if (errorCaught instanceof ApiError && errorCaught.status === 401) {
        expireSession();
        return;
      }
      showInlineError(errorBox, errorCaught?.message || '提交失败，请稍后重试。');
      setBusy(submitButton, false);
    }
  });
}

function validateSubmission({ title, summary, body }) {
  if (title.length < 2 || title.length > 80) return '标题需要 2–80 个字符。';
  if (summary && (summary.length < 8 || summary.length > 320)) return '摘要需要 8–320 个字符，或完全留空。';
  if (body.length < 20) return '正文至少需要 20 个字符。请再写一点。';
  if (body.length > 20000) return '正文不能超过 20000 个字符。';
  return '';
}

function showInlineError(element, message) {
  if (!element) return;
  element.textContent = message || '';
  element.hidden = !message;
}

function bindCounterFields() {
  document.querySelectorAll('[data-count-for]').forEach((counter) => {
    const field = document.getElementById(counter.dataset.countFor);
    if (!field) return;
    const max = Number(field.maxLength) || 0;
    const update = () => {
      const length = field.value.length;
      counter.textContent = `${formatNumber(length)} / ${formatNumber(max)}`;
      counter.classList.toggle('is-near', max > 0 && length > max * 0.85);
      counter.classList.toggle('is-over', max > 0 && length >= max);
    };
    if (field.dataset.counterBound !== 'true') {
      field.dataset.counterBound = 'true';
      field.addEventListener('input', update);
    }
    update();
  });
}

function bindAdminSearch() {
  const input = document.getElementById('admin-doc-search');
  if (!input) return;
  const rows = [...document.querySelectorAll('[data-admin-row]')];
  const count = document.getElementById('admin-list-count');
  const filter = () => {
    const query = input.value.trim().toLowerCase();
    let visible = 0;
    rows.forEach((row) => {
      const match = !query || (row.dataset.search || '').includes(query);
      row.hidden = !match;
      if (match) visible += 1;
    });
    if (count) {
      count.textContent = query
        ? `匹配 ${formatNumber(visible)} / ${formatNumber(rows.length)} 份档案`
        : `显示 ${formatNumber(rows.length)} 份档案`;
    }
  };
  input.addEventListener('input', filter);
  filter();
}

function onHashChange() {
  if (!state.session) return;
  closeSearch();
  renderRoute({ scroll: true });
}

async function onDocumentClick(event) {
  const target = event.target;

  const navLink = target.closest('[data-nav]');
  if (navLink) {
    closeSidebar();
    closeSearch();
  }

  const searchResult = target.closest('[data-search-result]');
  if (searchResult) closeSearch();

  if (target.closest('#logout-button')) {
    event.preventDefault();
    await logout();
    return;
  }

  if (target.closest('#sidebar-close')) {
    closeSidebar();
    return;
  }

  const copyButton = target.closest('[data-copy-link]');
  if (copyButton) {
    event.preventDefault();
    await copyCurrentLink(copyButton);
    return;
  }

  const likeButton = target.closest('[data-like]');
  if (likeButton) {
    event.preventDefault();
    await toggleLike(likeButton);
    return;
  }

  const tocButton = target.closest('[data-toc-target]');
  if (tocButton) {
    event.preventDefault();
    const heading = document.getElementById(tocButton.dataset.tocTarget);
    heading?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }

  const resetSubmit = target.closest('[data-reset-submit]');
  if (resetSubmit) {
    state.lastSubmission = null;
    renderRoute({ scroll: false });
    return;
  }

  const retryButton = target.closest('[data-retry-archive]');
  if (retryButton) {
    event.preventDefault();
    await retryArchive();
    return;
  }

  const adminAction = target.closest('[data-admin-action]');
  if (adminAction) {
    event.preventDefault();
    await handleAdminAction(adminAction.dataset.adminAction, adminAction.dataset.docId || null, adminAction);
  }
}

function onKeyDown(event) {
  if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) {
    if (event.key === 'Escape') {
      closeSidebar();
    }
    return;
  }
  const tag = document.activeElement?.tagName;
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || document.querySelector('dialog[open]')) return;
  if (!state.session) return;
  event.preventDefault();
  openSearch();
}

function toggleSidebar() {
  const open = !document.body.classList.contains('sidebar-open');
  document.body.classList.toggle('sidebar-open', open);
  dom.menuToggle.setAttribute('aria-expanded', String(open));
  dom.sidebarScrim.hidden = !open;
  dom.sidebarScrim.tabIndex = open ? 0 : -1;
}

function closeSidebar() {
  if (!document.body.classList.contains('sidebar-open')) return;
  document.body.classList.remove('sidebar-open');
  dom.menuToggle.setAttribute('aria-expanded', 'false');
  dom.sidebarScrim.hidden = true;
  dom.sidebarScrim.tabIndex = -1;
}

function openSearch() {
  if (!state.session || dom.searchDialog.open) return;
  dom.searchInput.value = '';
  updateSearch('');
  dom.searchDialog.showModal();
  document.body.classList.add('modal-open');
  window.setTimeout(() => dom.searchInput.focus({ preventScroll: true }), 30);
}

function closeSearch() {
  if (dom.searchDialog?.open) dom.searchDialog.close();
}

function updateSearch(rawQuery) {
  searchLastQuery = rawQuery;
  searchResults = findDocuments(state, rawQuery, 8);
  dom.searchResults.innerHTML = renderSearchResults(state, rawQuery, searchResults);
  if (rawQuery.trim()) {
    dom.searchCount.textContent = searchResults.length
      ? `检索到 ${formatNumber(searchResults.length)} 份相关档案`
      : '没有找到匹配的档案';
  } else {
    dom.searchCount.textContent = `最近归档 · ${formatNumber(searchResults.length)} 份`;
  }
}

async function toggleLike(button) {
  if (button.disabled) return;
  button.disabled = true;
  try {
    const result = await state.api.toggleLike(button.dataset.like);
    const doc = getDocument(button.dataset.like);
    if (doc) {
      doc.likes = result.likes;
      doc.liked = result.liked;
    }
    button.classList.toggle('is-liked', result.liked);
    button.setAttribute('aria-pressed', String(result.liked));
    button.title = result.liked ? '收回共鸣' : '留下共鸣';
    const label = button.querySelector('span:not(.like-count)');
    if (label) label.textContent = result.liked ? '已共鸣' : '共鸣';
    const count = button.querySelector('.like-count');
    if (count) count.textContent = formatNumber(result.likes);
    toast(result.liked ? '共鸣已记录。' : '共鸣已收回。');
  } catch (error) {
    handleApiError(error, '无法记录共鸣。');
  } finally {
    button.disabled = false;
  }
}

async function copyCurrentLink(button) {
  try {
    await navigator.clipboard.writeText(window.location.href);
    toast('档案链接已复制。', 'success');
  } catch {
    try {
      const input = document.createElement('textarea');
      input.value = window.location.href;
      input.setAttribute('readonly', '');
      input.style.position = 'fixed';
      input.style.opacity = '0';
      document.body.append(input);
      input.select();
      document.execCommand('copy');
      input.remove();
      toast('档案链接已复制。', 'success');
    } catch {
      toast('浏览器拒绝了剪贴板访问。你可以从地址栏复制链接。', 'error');
    }
  }
}

async function logout() {
  try {
    await state.api.logout();
  } catch {
    /* noop */
  }
  try { localStorage.removeItem('uwd.admin.unlocked'); } catch { /* noop */ }
  clearSessionFlag();
  state.session = null;
  state.documents = [];
  state.categories = [];
  state.lastSubmission = null;
  state.route = { name: 'home' };
  document.body.classList.remove('is-admin', 'sidebar-open');
  dom.app.hidden = true;
  history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  showLoginScreen();
  setLoginStatus('访问会话已终止 · 等待下一次握手', 'SESSION CLOSED');
  setLoginError('');
  dom.loginName.value = '';
  dom.loginPassword.value = '';
  resetPasswordField();
  setLoginBusy(false);
  isLoggingIn = false;
  dom.loginSubmit.disabled = !state.api;
  toast('档案节点已断开连接。');
}

function showLoginScreen(message = '') {
  state.session = null;
  try { localStorage.removeItem('uwd.admin.unlocked'); } catch { /* noop */ }
  dom.app.hidden = true;
  dom.loginScreen.hidden = false;
  dom.loginScreen.classList.remove('is-leaving');
  document.title = `${CONFIG.appName} · UWD ARCHIVE`;
  document.body.classList.remove('is-admin');
  if (message) {
    setLoginStatus('访问链路已失效', 'SESSION EXPIRED', { error: true });
    dom.loginError.textContent = message;
    dom.loginError.hidden = !message;
  } else {
    document.body.classList.remove('sidebar-open');
    dom.menuToggle.setAttribute('aria-expanded', 'false');
    dom.sidebarScrim.hidden = true;
  }
  window.setTimeout(() => dom.loginName?.focus({ preventScroll: true }), 200);
}

function expireSession(message = '会话已失效，请重新进入档案库。') {
  if (expiryInProgress || !state.session) return;
  expiryInProgress = true;
  clearSessionFlag();
  if (dom.searchDialog?.open) closeSearch();
  try {
    document.querySelectorAll('#modal-root dialog[open]').forEach((dialog) => dialog.close());
  } catch {
    /* noop */
  }
  history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  state.session = null;
  dom.app.hidden = true;
  showLoginScreen(message);
  setLoginStatus('访问链路已失效', 'SESSION EXPIRED', { error: true });
  setLoginBusy(false);
  isLoggingIn = false;
  toast(message, 'error');
  window.setTimeout(() => {
    expiryInProgress = false;
  }, 500);
}

async function retryArchive() {
  if (!state.session) {
    showLoginScreen();
    return;
  }
  dom.view.innerHTML = `<div class="loading-view"><div class="loading-mark">
    <svg viewBox="0 0 120 120" aria-hidden="true"><use href="#i-sigil"></use></svg>
    <span>正在重新连接档案节点…</span>
  </div></div>`;
  try {
    await loadArchive();
    renderRoute({ scroll: true });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      expireSession();
      return;
    }
    renderArchiveError(error);
  }
}

function renderArchiveError(error) {
  dom.view.innerHTML = `<div class="empty-state" style="min-height:52vh">
    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-alert"></use></svg>
    <h3>档案链路暂时中断</h3>
    <p>${escapeHtml(error?.message || '无法读取档案库。请检查网络后重试。')}</p>
    <button class="button primary small" type="button" data-retry-archive>重新连接节点</button>
  </div>`;
}

function showBootError(error) {
  if (dom.bootError) dom.bootError.hidden = false;
  if (dom.bootErrorMessage) {
    dom.bootErrorMessage.textContent = error?.message || '无法连接档案节点，请稍后刷新页面。';
  }
  if (dom.loginSubmit) dom.loginSubmit.disabled = true;
  setLoginStatus('档案链路建立失败', 'LINK FAILURE', { error: true });
}

function showAdminVeil() {
  if (!dom.adminVeil || !state.session?.isAdmin) return;
  if (adminVeilTimer) window.clearTimeout(adminVeilTimer);
  dom.adminVeil.hidden = false;
  dom.adminVeil.classList.remove('is-hiding');
  adminVeilTimer = window.setTimeout(() => {
    dom.adminVeil.classList.add('is-hiding');
    window.setTimeout(() => {
      dom.adminVeil.hidden = true;
      dom.adminVeil.classList.remove('is-hiding');
    }, 650);
  }, 2400);
}

async function handleAdminAction(action, docId, trigger) {
  if (!state.session?.isAdmin) return;

  // 主站已改为 GitHub 数据源：第二层的编辑/删除/审核统一交给 Decap。
  if (state.api.mode === 'remote') {
    const base = 'https://uwdstation.ccwu.cc/admin/#/collections/archive';
    let url = base;
    if (action === 'create') url = `${base}/new`;
    else if (docId) url = `${base}/entries/${encodeURIComponent(docId)}`;
    const opened = window.open(url, '_blank', 'noopener');
    toast(
      opened
        ? '已打开 Decap 编辑后台；保存后会提交 GitHub。'
        : '浏览器拦截了新窗口，请允许弹窗后重试。',
      opened ? 'info' : 'error'
    );
    return;
  }

  if (action === 'create') {
    openDocumentEditor(null);
    return;
  }
  const doc = getDocument(docId);
  if (!doc) {
    toast('这份档案已经不存在。', 'error');
    await refreshArchiveAfterMutation();
    return;
  }
  if (action === 'edit') {
    if (doc.protected) {
      toast('核心档案为只读，任何权限均不可修改。', 'error');
      return;
    }
    openDocumentEditor(doc);
    return;
  }
  if (action === 'approve') {
    await approveDocument(doc);
    return;
  }
  if (action === 'reject') {
    openRejectDialog(doc);
    return;
  }
  if (action === 'delete') {
    await deleteDocument(doc);
  }
}

function openDocumentEditor(doc) {
  const create = !doc;
  if (doc?.protected) {
    toast('核心档案为只读。', 'error');
    return;
  }
  const config = buildDocumentEditor(state, doc);
  const modal = openModal({
    eyebrow: config.eyebrow,
    title: config.title,
    description: config.description,
    body: config.body,
    footer: config.footer,
    size: config.size,
    onMount: ({ dialog, close }) => {
      const form = dialog.querySelector('#document-editor-form');
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const errorBox = dialog.querySelector('#editor-error');
        const submitButton = dialog.querySelector(`button[form="document-editor-form"]`);
        const payload = {
          code: form.elements.code.value.trim(),
          title: form.elements.title.value.trim(),
          summary: form.elements.summary.value.trim(),
          body: form.elements.body.value.trim(),
          category: form.elements.category.value,
          classification: form.elements.classification.value,
          tags: form.elements.tags.value,
          featured: form.elements.featured.checked,
        };
        const validationError = validateEditor(payload);
        if (validationError) {
          showInlineError(errorBox, validationError);
          return;
        }
        showInlineError(errorBox, '');
        setBusy(submitButton, true, '正在写入档案…');
        try {
          if (create) await state.api.createDocument(payload);
          else await state.api.updateDocument(doc.id, payload);
          close();
          await refreshArchiveAfterMutation();
          toast(create ? '新档案已归档。' : '档案修订已写入。', 'success');
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) {
            close();
            expireSession();
            return;
          }
          showInlineError(errorBox, error?.message || '无法写入档案。');
          setBusy(submitButton, false);
        }
      });
    },
  });
  return modal;
}

function validateEditor(payload) {
  if (payload.title.length < 2 || payload.title.length > 80) return '标题需要 2–80 个字符。';
  if (payload.summary.length > 320) return '摘要不能超过 320 个字符。';
  if (payload.body.length < 20) return '正文至少需要 20 个字符。';
  if (payload.body.length > 40000) return '正文不能超过 40000 个字符。';
  if (payload.code && !/^[A-Za-z0-9][A-Za-z0-9-]{1,23}$/.test(payload.code)) {
    return '档案编号只能包含字母、数字和连字符，长度 2–24。';
  }
  return '';
}

function openRejectDialog(doc) {
  if (doc.protected) {
    toast('核心档案不受人工审核流程影响。', 'error');
    return;
  }
  const config = buildRejectDialog(doc);
  openModal({
    ...config,
    onMount: ({ dialog, close }) => {
      const form = dialog.querySelector('#reject-form');
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const errorBox = dialog.querySelector('#reject-error');
        const button = dialog.querySelector('button[form="reject-form"]');
        const note = form.elements.note.value.trim();
        if (note.length < 2) {
          showInlineError(errorBox, '请填写至少 2 个字符的审核意见。');
          return;
        }
        showInlineError(errorBox, '');
        setBusy(button, true, '正在驳回…');
        try {
          await state.api.reviewDocument(doc.id, 'reject', note);
          close();
          await refreshArchiveAfterMutation();
          toast('记述已驳回。审核意见已记录。', 'success');
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) {
            close();
            expireSession();
            return;
          }
          showInlineError(errorBox, error?.message || '无法驳回这份记述。');
          setBusy(button, false);
        }
      });
    },
  });
}

async function approveDocument(doc) {
  if (doc.protected) {
    toast('核心档案不受人工审核流程影响。', 'error');
    return;
  }
  const confirmed = await confirmModal({
    eyebrow: 'REVIEW / APPROVE',
    title: '通过并公开归档？',
    message: `《${doc.title}》将立即进入公开目录，所有访问者都可以读到它。`,
    confirmLabel: '通过归档',
    note: '审核通过后，你仍然可以编辑或删除这份档案。',
  });
  if (!confirmed) return;
  try {
    await state.api.reviewDocument(doc.id, 'approve', '');
    await refreshArchiveAfterMutation();
    toast('记述已通过审核并归档。', 'success');
  } catch (error) {
    handleApiError(error, '无法通过这份记述。');
  }
}

async function deleteDocument(doc) {
  if (doc.protected) {
    toast('核心档案不可删除。', 'error');
    return;
  }
  const confirmed = await confirmModal({
    eyebrow: 'ARCHIVE / DELETE',
    title: '删除这份档案？',
    message: `《${doc.title}》将从档案库中永久移除。此操作不可撤销。`,
    confirmLabel: '永久删除',
    danger: true,
    note: doc.status === 'pending' ? '这份记述尚未公开。删除后，提交者将无法再看到它。' : '已归档的内容也会立即从公开目录中消失。',
  });
  if (!confirmed) return;
  const deletingCurrentDoc = state.route.name === 'doc' && state.route.documentId === doc.id;
  try {
    await state.api.deleteDocument(doc.id);
    const data = await state.api.getArchive();
    applyArchive(data);
    if (deletingCurrentDoc) {
      history.replaceState(null, '', '#/');
      renderRoute({ scroll: true });
    } else {
      renderRoute({ scroll: false });
    }
    toast('档案已删除。', 'success');
  } catch (error) {
    handleApiError(error, '无法删除这份档案。');
  }
}

async function refreshArchiveAfterMutation() {
  try {
    const data = await state.api.getArchive();
    applyArchive(data);
    renderRoute({ scroll: false });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      expireSession();
      return;
    }
    renderArchiveError(error);
    throw error;
  }
}

function handleApiError(error, fallback = '操作失败。') {
  if (error instanceof ApiError && error.status === 401) {
    expireSession();
    return;
  }
  toast(error?.message || fallback, 'error');
}

function requestProgressUpdate() {
  if (progressFrame) return;
  progressFrame = window.requestAnimationFrame(() => {
    progressFrame = null;
    updateReadingProgress();
  });
}

function updateReadingProgress() {
  if (!dom.readingProgress) return;
  const isDoc = state.session && state.route?.name === 'doc';
  if (!isDoc) {
    dom.readingProgress.hidden = true;
    return;
  }
  dom.readingProgress.hidden = false;
  const scrollable = document.documentElement.scrollHeight - window.innerHeight;
  const ratio = scrollable > 0 ? Math.min(1, Math.max(0, window.scrollY / scrollable)) : 0;
  const bar = dom.readingProgress.querySelector('span');
  if (bar) bar.style.width = `${(ratio * 100).toFixed(2)}%`;
}

function hasSessionFlag() {
  try {
    return sessionStorage.getItem(CONFIG.sessionFlagKey) === '1';
  } catch {
    return false;
  }
}

function setSessionFlag(value) {
  try {
    if (value) sessionStorage.setItem(CONFIG.sessionFlagKey, '1');
    else sessionStorage.removeItem(CONFIG.sessionFlagKey);
  } catch {
    /* sessionStorage may be unavailable; the session itself still works */
  }
}

function clearSessionFlag() {
  setSessionFlag(false);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}
