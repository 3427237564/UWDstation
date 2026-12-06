import { renderMarkdown } from './markdown.js';
import {
  categoryFor,
  classificationClass,
  escapeAttr,
  escapeHtml,
  excerpt,
  formatDate,
  formatNumber,
  initialFor,
  statusLabel,
  stripMarkdown,
} from './util.js';

const e = escapeHtml;
const a = escapeAttr;

function classificationTag(classification) {
  return `<span class="classification-tag ${classificationClass(classification)}">${e(classification || '公开')}</span>`;
}

function statusTag(status) {
  return `<span class="status-tag ${a(status)}">${e(statusLabel(status))}</span>`;
}

function tagList(tags = []) {
  if (!tags.length) return '';
  return `<div class="tag-list">${tags.slice(0, 8).map((tag) => `<span class="tag">${e(tag)}</span>`).join('')}</div>`;
}

function categoryName(state, categoryId) {
  return categoryFor(state.categories, categoryId).title;
}

function sortDocuments(documents) {
  return [...documents].sort((left, right) => {
    const orderDiff = (Number(left.order) || 0) - (Number(right.order) || 0);
    if (orderDiff !== 0) return orderDiff;
    return String(left.code).localeCompare(String(right.code));
  });
}

function sortByUpdated(documents) {
  return [...documents].sort((left, right) => {
    const leftTime = new Date(left.updatedAt || left.createdAt || 0).getTime();
    const rightTime = new Date(right.updatedAt || right.createdAt || 0).getTime();
    return rightTime - leftTime;
  });
}

function latestUpdate(documents) {
  return documents.reduce((latest, doc) => {
    if (!latest) return doc.updatedAt || doc.createdAt;
    const candidate = new Date(doc.updatedAt || doc.createdAt || 0).getTime();
    const current = new Date(latest).getTime();
    return candidate > current ? doc.updatedAt || doc.createdAt : latest;
  }, null);
}

export function renderSidebar(state) {
  const { route, session, api } = state;
  const activeCategoryId =
    route.name === 'section'
      ? route.categoryId
      : route.name === 'doc'
        ? route.document?.category
        : null;
  const activeDocId = route.name === 'doc' ? route.documentId : null;
  const myPending = state.documents.filter((doc) => doc.mine && doc.status === 'pending').length;
  const pendingCount = state.adminStats?.pending || 0;
  const admin = session.isAdmin;

  const categoriesMarkup = state.categories.map((category) => {
    const docs = sortDocuments(state.documents.filter((doc) => doc.category === category.id));
    const categoryActive = activeCategoryId === category.id;
    const sectionActive = categoryActive && route.name === 'section';
    const count = admin
      ? docs.length
      : docs.filter((doc) => doc.status === 'published' || doc.mine).length;
    const subnav = categoryActive
      ? `<div class="side-subnav" aria-label="${a(category.title)}档案">
          ${docs
            .map(
              (doc) => `<a class="${doc.id === activeDocId ? 'is-active' : ''} ${doc.status !== 'published' ? 'is-unpublished' : ''}" href="#/doc/${encodeURIComponent(doc.id)}" data-nav>
                <span class="sub-code">${e(doc.code)}</span>
                <span class="sub-title">${e(doc.title)}</span>
                ${doc.status !== 'published' ? `<span class="sub-state">${doc.status === 'pending' ? '审' : '驳'}</span>` : ''}
              </a>`
            )
            .join('')}
        </div>`
      : '';

    return `
      <a class="side-link ${sectionActive ? 'is-active' : ''} ${categoryActive ? 'is-open' : ''}"
         href="#/section/${encodeURIComponent(category.id)}" data-nav>
        <span class="side-code">${e(category.code)}</span>
        <span class="side-link-text">${e(category.title)}</span>
        <span class="side-count">${formatNumber(count)}</span>
        <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-chevron-right"></use></svg>
      </a>
      ${subnav}
    `;
  }).join('');

  const adminGroup = admin
    ? `<div class="side-admin-group">
        <div class="side-group-label"><span>权限中枢</span><span>EXECUTOR</span></div>
        <a class="side-link ${route.name === 'admin' && route.adminTab === 'review' ? 'is-active' : ''}" href="#/admin/review" data-nav>
          <span class="side-code">A1</span>
          <span class="side-link-text">审核队列</span>
          <span class="side-pending">${formatNumber(pendingCount)}</span>
        </a>
        <a class="side-link ${route.name === 'admin' && route.adminTab === 'library' ? 'is-active' : ''}" href="#/admin/library" data-nav>
          <span class="side-code">A2</span>
          <span class="side-link-text">档案管理</span>
          <span class="side-count">${formatNumber(state.documents.length)}</span>
        </a>
      </div>`
    : '';

  const visitorGroup = !admin
    ? `<div class="side-admin-group">
        <div class="side-group-label"><span>访客协作</span><span>CONTRIBUTE</span></div>
        <a class="side-link ${route.name === 'submit' ? 'is-active' : ''}" href="/submit/" data-nav>
          <span class="side-code">C1</span>
          <span class="side-link-text">提交记述</span>
          <span class="side-count">+</span>
        </a>
        <a class="side-link ${route.name === 'submissions' ? 'is-active' : ''}" href="#/submissions" data-nav>
          <span class="side-code">C2</span>
          <span class="side-link-text">我的档卷</span>
          ${myPending ? `<span class="side-pending">${formatNumber(myPending)}</span>` : '<span class="side-count">—</span>'}
        </a>
      </div>`
    : '';

  return `
    <div class="side-head">
      <div class="side-head-copy">
        <span class="eyebrow">ARCHIVE INDEX / 目录</span>
        <strong>档案库</strong>
      </div>
      <div class="side-node"><span class="signal-dot"></span>${api.mode === 'server' ? 'NODE 01' : api.mode === 'remote' ? 'GITHUB' : 'LOCAL'}</div>
      <button id="sidebar-close" class="icon-button side-close" type="button" aria-label="关闭目录">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-close"></use></svg>
      </button>
    </div>

    <nav class="side-nav" aria-label="档案分类与页面">
      <div class="side-group-label"><span>总览</span><span>OVERVIEW</span></div>
      <a class="side-link ${route.name === 'home' ? 'is-active' : ''}" href="#/" data-nav>
        <span class="side-code">00</span>
        <span class="side-link-text">档案总览</span>
        <span class="side-count">${formatNumber(state.meta?.published || 0)}</span>
      </a>

      <div class="side-group-label" style="margin-top: 8px"><span>馆藏分类</span><span>COLLECTIONS</span></div>
      ${categoriesMarkup}
      ${adminGroup}
      ${visitorGroup}
    </nav>

    <div class="side-account">
      <div class="side-account-head">
        <span class="side-account-avatar">${e(initialFor(session.displayName))}</span>
        <div class="side-account-copy">
          <small>${admin ? 'EXECUTOR CLEARANCE' : 'ARCHIVE VISITOR'}</small>
          <strong>${e(session.displayName)}</strong>
        </div>
      </div>
      <button class="side-link" id="logout-button" type="button">
        <span class="side-code">EX</span>
        <span class="side-link-text">终止访问会话</span>
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-logout"></use></svg>
      </button>
      <p class="side-footer-note">${api.mode === 'server' ? 'SERVER NODE · SHARED ARCHIVE' : api.mode === 'remote' ? 'GITHUB NODE · SHARED ARCHIVE' : 'LOCAL NODE · THIS BROWSER ONLY'}<br>UWD ARCHIVE / REV. 2026.12</p>
    </div>
  `;
}

export function renderHome(state) {
  const { session, documents, categories, meta, dispatches, api } = state;
  const admin = session.isAdmin;
  const published = documents.filter((doc) => doc.status === 'published');
  const featured = sortDocuments(published.filter((doc) => doc.featured)).slice(0, 3);
  const fallbackFeatured = sortByUpdated(published).slice(0, 3);
  const cards = featured.length ? featured : fallbackFeatured;
  const latest = latestUpdate(published);
  const agentCount = categories.find((category) => category.id === 'agents')?.count || 0;
  const orgCount = categories.find((category) => category.id === 'organizations')?.count || 0;
  const pending = state.adminStats?.pending || 0;

  const adminWelcome = admin
    ? `<div class="admin-welcome">
        <div class="admin-welcome-copy">
          <p class="eyebrow">EXECUTOR CLEARANCE · ACCESS LAYER II</p>
          <h2>欢迎回来，${e(session.displayName)}。</h2>
          <p>你已进入第二层档案。所有待审记述、未归档草稿与非公开修订，仅在此层级可见。</p>
        </div>
        <div class="admin-welcome-actions">
          <a class="button ghost-gold small" href="#/admin/review" data-nav>审核队列 · ${formatNumber(pending)}</a>
          <button class="button primary small" type="button" data-admin-action="create">
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-plus"></use></svg>新建立档
          </button>
        </div>
      </div>`
    : '';

  return `
    ${adminWelcome}
    <section class="home-hero" aria-labelledby="home-hero-title">
      <div class="hero-main">
        <p class="hero-kicker">
          <span>UWD / ARCHIVE OVERVIEW</span>
          <span class="sep">·</span>
          <span>WELCOME, ${e(session.displayName)}</span>
        </p>
        <h1 id="home-hero-title" class="hero-title">梦是唯一的边境，<br>而我们负责<em>记住它</em>。</h1>
        <p class="hero-lede">这里保存清醒世界无法解释的部分：边界的测绘记录、梦产物的收容档案，以及那些在梦中仍然记得自己名字的人。当前节点为联盟档案库的<strong>公开镜像</strong>。</p>
        <div class="hero-actions">
          ${
            admin
              ? `<a class="button primary" href="#/admin/review" data-nav>进入审核队列 ${pending ? `· ${formatNumber(pending)} 待审` : ''}</a>
                 <a class="button" href="#/admin/library" data-nav>管理馆藏</a>`
              : `<a class="button primary" href="#/section/intro" data-nav>自基本简介开始 <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-arrow-right"></use></svg></a>
                 <a class="button" href="/submit/" data-nav>提交我的记述</a>`
          }
        </div>
      </div>
      <aside class="hero-aside" aria-label="节点数据">
        <div class="hero-aside-label"><span>NODE TELEMETRY</span><span class="signal-dot"></span></div>
        <div class="hero-data">
          <div class="data-row"><span>馆藏已归档</span><strong>${formatNumber(meta?.published || published.length)} 份</strong></div>
          <div class="data-row"><span>在册代行者</span><strong>${String(agentCount).padStart(2, '0')} 条</strong></div>
          <div class="data-row"><span>关联机构</span><strong>${String(orgCount).padStart(2, '0')} 处</strong></div>
          <div class="data-row"><span>最近修订</span><strong>${e(latest ? formatDate(latest) : '未记录')}</strong></div>
          <div class="data-row"><span>节点同步</span><strong>99.982%</strong></div>
        </div>
        <div class="hero-seal">
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-shield"></use></svg>
          <span>READING PERMISSION<br>${admin ? 'EXECUTOR / DEEP LAYER' : 'VISITOR / OPEN LAYER'}</span>
        </div>
      </aside>
    </section>

    <div class="dispatch-bar">
      <span class="signal-dot"></span>
      <span class="eyebrow">LAST TRANSMISSION</span>
      <span class="dispatch-text">${e(dispatches?.[0] || '档案库已完成同步。等待新的记述进入。')}</span>
    </div>

    <div class="section-bar">
      <div class="section-bar-copy">
        <p class="eyebrow">COLLECTIONS / 馆藏索引</p>
        <h2 class="section-title">七类记录，一条边界</h2>
      </div>
      <span class="page-side-note"><strong>${api.mode === 'server' ? 'SHARED NODE' : api.mode === 'remote' ? 'GITHUB NODE' : 'LOCAL DEMO'}</strong>${api.mode === 'server' ? '跨访问者档案同步' : api.mode === 'remote' ? '档案来自 GitHub，编辑请用 Decap' : '写入仅保存在当前浏览器'}</span>
    </div>

    <div class="category-grid">
      ${categories
        .filter((category) => category.id !== 'visitor')
        .map(
          (category) => `
          <a class="category-card" href="#/section/${encodeURIComponent(category.id)}" data-nav>
            <span class="cat-code">SECTOR ${e(category.code)}</span>
            <span class="cat-en">${e(category.en)}</span>
            <h3 class="cat-title">${e(category.title)}</h3>
            <p class="cat-desc">${e(category.description || '')}</p>
            <div class="cat-foot">
              <span>${formatNumber(category.count || 0)} 份已归档</span>
              <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-arrow-up-right"></use></svg>
            </div>
          </a>`
        )
        .join('')}
      <a class="category-card is-visitor" href="#/section/visitor" data-nav>
        <span class="cat-code">SECTOR 07</span>
        <span class="cat-en">OUTSIDER RECORDS</span>
        <h3 class="cat-title">访客记述</h3>
        <p class="cat-desc">未经归档的梦，也需要一个被看见的位置。所有记述经审核后才会进入这里。</p>
        <div class="cat-foot">
          <span>${formatNumber(categories.find((item) => item.id === 'visitor')?.count || 0)} 份公开记述</span>
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-arrow-up-right"></use></svg>
        </div>
      </a>
    </div>

    <div class="section-bar">
      <div class="section-bar-copy">
        <p class="eyebrow">SELECTED RECORDS / 精选档案</p>
        <h2 class="section-title">本节点推荐阅读</h2>
      </div>
      ${
        admin
          ? '<a class="section-link" href="#/admin/library" data-nav>管理全部档案 <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-arrow-right"></use></svg></a>'
          : '<a class="section-link" href="#/section/intro" data-nav>从档案目录进入 <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-arrow-right"></use></svg></a>'
      }
    </div>
    <div class="featured-grid">
      ${
        cards.length
          ? cards
              .map(
                (doc) => `
            <a class="doc-card" href="#/doc/${encodeURIComponent(doc.id)}" data-nav>
              <div class="doc-card-top">
                <span class="doc-card-code">${e(doc.code)}</span>
                ${classificationTag(doc.classification)}
              </div>
              <h3 class="doc-card-title">${e(doc.title)}</h3>
              <p class="doc-card-summary">${e(doc.summary || excerpt(doc.body, 110))}</p>
              <div class="doc-card-foot">
                <span>${e(categoryName(state, doc.category))}</span>
                <span><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-heart"></use></svg>${formatNumber(doc.likes)}</span>
              </div>
            </a>`
              )
              .join('')
          : '<div class="empty-state"><h3>馆藏尚为空</h3><p>等待第一份档案进入节点。</p></div>'
      }
    </div>

    <div class="overview-foot">
      <p>档案库不解释梦。它只负责证明：在某个无人记得的时刻，确实有人看见过边界。<br>若你在阅读过程中感到被注视，请继续阅读。</p>
      <strong>UWD / ARCHIVUM SOMNIORUM<br>NODE 01 · ${new Date().getFullYear()}</strong>
    </div>
  `;
}

export function renderSection(state, categoryId) {
  const category = categoryFor(state.categories, categoryId);
  const docs = sortDocuments(state.documents.filter((doc) => doc.category === category.id));
  const admin = state.session.isAdmin;

  return `
    <div class="doc-topline">
      <div class="doc-topline-left">
        <a class="section-link" href="#/" data-nav>
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-arrow-right" style="transform: rotate(180deg); transform-origin: center;"></use></svg>
          档案总览
        </a>
        <span class="doc-category">/ SECTOR ${e(category.code)}</span>
      </div>
      <span class="doc-category">${e(category.en)}</span>
    </div>

    <section class="section-hero" data-code="${a(category.code)}" aria-labelledby="section-title">
      <div class="section-hero-main">
        <p class="eyebrow">ARCHIVE COLLECTION · SECTOR ${e(category.code)}</p>
        <h1 id="section-title">${e(category.title)}</h1>
        <p>${e(category.description || '')}</p>
      </div>
      <aside class="section-hero-aside">
        <div><span>馆藏条目</span><strong>${formatNumber(docs.length)}</strong></div>
        <div><span>可阅层级</span><strong>${admin ? 'DEEP' : 'OPEN'}</strong></div>
        <div><span>归档状态</span><strong>STABLE</strong></div>
        <div><span>节点编号</span><strong>UWD-${e(category.code)}</strong></div>
      </aside>
    </section>

    <div class="archive-intro">
      <span>${docs.length ? `共 ${formatNumber(docs.length)} 份记录` : '暂无记录'} · 按档案编号排序</span>
      <span>${admin ? '包含待审与已驳回档案' : '仅显示你有权阅览的档案'}</span>
    </div>

    ${
      docs.length
        ? `<div class="archive-list">
            ${docs
              .map(
                (doc) => `
              <a class="archive-row" href="#/doc/${encodeURIComponent(doc.id)}" data-nav>
                <div class="archive-row-left">
                  <span class="archive-code">${e(doc.code)}</span>
                  <span class="archive-kind">${doc.protected ? 'CORE ARCHIVE' : doc.category === 'visitor' ? 'OUTSIDER RECORD' : 'ARCHIVE FILE'}</span>
                </div>
                <div class="archive-main">
                  <div style="display:flex; align-items:center; flex-wrap:wrap; gap:9px;">
                    <h2 class="archive-title">${e(doc.title)}</h2>
                    ${classificationTag(doc.classification)}
                    ${doc.status !== 'published' ? statusTag(doc.status) : ''}
                    ${doc.protected ? '<span class="core-lock"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-lock"></use></svg>核心</span>' : ''}
                  </div>
                  <p class="archive-summary">${e(doc.summary || excerpt(doc.body, 170))}</p>
                  <div class="archive-meta">
                    <span>${e(doc.author)}</span>
                    <span>更新于 ${e(formatDate(doc.updatedAt))}</span>
                    <span><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-heart"></use></svg>${formatNumber(doc.likes)}</span>
                  </div>
                </div>
                <span class="archive-arrow"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-arrow-up-right"></use></svg></span>
              </a>`
              )
              .join('')}
          </div>`
        : `<div class="empty-state">
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-archive"></use></svg>
            <h3>这一格档案柜还是空的</h3>
            <p>${admin ? '你可以从权限中枢新建立档，或等待访客记述通过审核。' : '等待第一份记述被边界承认。'}</p>
            ${admin ? '<button class="button small ghost-gold" type="button" data-admin-action="create">新建立档</button>' : '<a class="button small" href="/submit/" data-nav>提交一份记述</a>'}
          </div>`
    }

    <div class="section-foot-note">
      ${category.id === 'visitor' ? '访客记述仅代表提交者的个人梦境内叙述，不构成联盟立场。' : '本分类下的核心档案不可编辑；其余档案可由代行者修订。'}
    </div>
  `;
}

export function renderDocument(state, doc) {
  const category = categoryFor(state.categories, doc.category);
  const { headings, html } = renderMarkdown(doc.body);
  const admin = state.session.isAdmin;
  const tags = tagList(doc.tags);
  const canLike = doc.status === 'published';
  const related = state.documents
    .filter(
      (item) =>
        item.id !== doc.id &&
        item.status === 'published' &&
        (item.category === doc.category || item.featured)
    )
    .slice(0, 2);
  const protectedBadge = doc.protected
    ? '<span class="core-lock"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-lock"></use></svg>核心档案 · 只读</span>'
    : '';
  const pendingBanner =
    doc.status === 'pending'
      ? `<div class="doc-state-banner">
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-clock"></use></svg>
          <div><strong>这份记述正在等待审核。</strong><p>目前只有你与档案管理人员能够看见它。审核通过后，它会进入访客记述分类。</p></div>
        </div>`
      : '';
  const rejectedBanner =
    doc.status === 'rejected'
      ? `<div class="doc-state-banner rejected">
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-alert"></use></svg>
          <div><strong>这份记述未通过归档审核。</strong><p>它不会出现在公开目录中，仅你与档案管理人员可见。</p>${doc.reviewNote ? `<p class="review-note">审核意见：${e(doc.reviewNote)}</p>` : ''}</div>
        </div>`
      : '';

  const adminActions = admin && !doc.protected
    ? `<div class="admin-bar">
        <div class="admin-bar-copy">
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-shield"></use></svg>
          深度权限 <span>修改将直接写入共享档案</span>
        </div>
        <div class="admin-bar-actions">
          ${doc.status === 'pending' ? `<button class="button small ghost-gold" type="button" data-admin-action="approve" data-doc-id="${a(doc.id)}">通过归档</button>
          <button class="button small danger" type="button" data-admin-action="reject" data-doc-id="${a(doc.id)}">驳回</button>` : ''}
          ${doc.status === 'rejected' ? `<button class="button small ghost-gold" type="button" data-admin-action="approve" data-doc-id="${a(doc.id)}">重新通过</button>` : ''}
          <button class="button small" type="button" data-admin-action="edit" data-doc-id="${a(doc.id)}">编辑档案</button>
          <button class="button small danger" type="button" data-admin-action="delete" data-doc-id="${a(doc.id)}">删除</button>
        </div>
      </div>`
    : admin && doc.protected
      ? `<div class="admin-bar">
          <div class="admin-bar-copy">
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-lock"></use></svg>
            核心档案 <span>受《静默公约》保护。包括代行者在内，任何权限均不可修改或删除。</span>
          </div>
        </div>`
      : '';

  const toc = headings.length
    ? `<nav class="toc" aria-label="本页目录">
        ${headings
          .map(
            (heading) => `<button type="button" class="${heading.level === 3 ? 'toc-sub' : ''}" data-toc-target="${a(heading.id)}">${e(heading.text)}</button>`
          )
          .join('')}
      </nav>`
    : '<p class="toc-empty">本页没有分节标题。</p>';

  return `
    <div class="doc-topline">
      <div class="doc-topline-left">
        <a class="section-link" href="#/section/${encodeURIComponent(category.id)}" data-nav>
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" style="transform: rotate(180deg); transform-origin: center;"><use href="#i-arrow-right"></use></svg>
          ${e(category.title)}
        </a>
        <span class="doc-category">/ ${e(category.en)}</span>
      </div>
      <div class="doc-topline-left">
        ${doc.protected ? protectedBadge : ''}
        ${statusTag(doc.status)}
      </div>
    </div>

    ${pendingBanner}
    ${rejectedBanner}
    ${adminActions}

    <header class="doc-header">
      <div class="doc-header-meta">
        <span class="doc-code">${e(doc.code)}</span>
        <span class="doc-category">SECTOR ${e(category.code)}</span>
        ${classificationTag(doc.classification)}
        ${doc.protected ? '<span class="core-lock"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-lock"></use></svg>核心</span>' : ''}
      </div>
      <h1 class="doc-title">${e(doc.title)}</h1>
      ${doc.summary ? `<p class="doc-summary">${e(doc.summary)}</p>` : ''}
      <div class="doc-meta-row">
        <span>作者 ${e(doc.author || '未署名')}</span>
        <span>创建 ${e(formatDate(doc.createdAt))}</span>
        <span>修订 ${e(formatDate(doc.updatedAt))}</span>
        <span><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-heart"></use></svg>${formatNumber(doc.likes)} 次共鸣</span>
        ${tags}
      </div>
    </header>

    <div class="doc-layout">
      <article class="doc-article">
        <div class="prose">${html}</div>
        <div class="doc-end"><i>◆</i><span>END OF RECORD · ${e(doc.code)}</span><i>◆</i></div>

        <div class="doc-actions">
          <div class="doc-actions-left">
            ${
              canLike
                ? `<button class="like-button ${doc.liked ? 'is-liked' : ''}" type="button" data-like="${a(doc.id)}" aria-pressed="${doc.liked ? 'true' : 'false'}" title="${doc.liked ? '收回共鸣' : '留下共鸣'}">
                    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-heart"></use></svg>
                    <span>${doc.liked ? '已共鸣' : '共鸣'}</span>
                    <span class="like-count">${formatNumber(doc.likes)}</span>
                  </button>`
                : `<span class="status-tag pending">尚不可共鸣</span>`
            }
          </div>
          <div class="doc-actions-right">
            <button class="button quiet small" type="button" data-copy-link>
              <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-copy"></use></svg>复制链接
            </button>
            <a class="button quiet small" href="#/section/${encodeURIComponent(category.id)}" data-nav>返回分类</a>
          </div>
        </div>

        ${
          related.length
            ? `<section class="related-docs">
                <div class="section-bar" style="margin-top:0">
                  <div class="section-bar-copy">
                    <p class="eyebrow">RELATED RECORDS</p>
                    <h2 class="section-title">继续阅读</h2>
                  </div>
                </div>
                <div class="related-docs-grid">
                  ${related
                    .map(
                      (item) => `<a class="related-doc" href="#/doc/${encodeURIComponent(item.id)}" data-nav>
                        <small>${e(item.code)} · ${e(categoryName(state, item.category))}</small>
                        <strong>${e(item.title)}</strong>
                        <span>${e(item.classification)} · ${e(formatDate(item.updatedAt))}</span>
                      </a>`
                    )
                    .join('')}
                </div>
              </section>`
            : ''
        }
      </article>

      <aside class="doc-aside" aria-label="档案信息">
        <div class="aside-panel">
          <div class="aside-label"><span>RECORD DATA / 档案信息</span><span class="signal-dot"></span></div>
          <div class="aside-rows">
            <div class="aside-row"><span>档案编号</span><strong>${e(doc.code)}</strong></div>
            <div class="aside-row"><span>所属分类</span><strong>${e(category.title)}</strong></div>
            <div class="aside-row"><span>密级</span><strong>${e(doc.classification)}</strong></div>
            <div class="aside-row"><span>状态</span><strong>${e(statusLabel(doc.status))}</strong></div>
            <div class="aside-row"><span>创建者</span><strong>${e(doc.author)}</strong></div>
            <div class="aside-row"><span>最近修订</span><strong>${e(formatDate(doc.updatedAt))}</strong></div>
            ${doc.reviewedAt ? `<div class="aside-row"><span>审核时间</span><strong>${e(formatDate(doc.reviewedAt))}</strong></div>` : ''}
          </div>
          <div class="aside-stamp">
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-shield"></use></svg>
            <span>UWD ARCHIVE NODE 01<br>RECORD VERIFIED / ${new Date().getFullYear()}</span>
          </div>
        </div>
        <div class="aside-panel">
          <div class="aside-label"><span>ON THIS PAGE / 本页目录</span><span>${String(headings.length).padStart(2, '0')}</span></div>
          ${toc}
        </div>
        <div class="aside-panel">
          <div class="aside-label"><span>NOTICE / 阅读提示</span></div>
          <p class="section-foot-note" style="margin-top:10px;padding:0;border:0;background:none;font-family:var(--font-body);font-size:9px;line-height:1.9">档案内容可能包含未完成的叙述。若文本中出现与你记忆不符之处，请以档案为准。</p>
        </div>
      </aside>
    </div>
  `;
}

export function renderSubmit(state) {
  const { session } = state;
  if (session.isAdmin) {
    return `
      <div class="page-head">
        <div class="page-head-copy">
          <p class="eyebrow">OUTSIDER RECORDS / 访客记述</p>
          <h1 class="page-title">提交记述</h1>
          <p class="page-desc">当前会话拥有代行者权限。代行者不通过访客通道投稿，请使用权限中枢建立正式档案。</p>
        </div>
      </div>
      <div class="empty-state" style="margin-top:28px">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-shield"></use></svg>
        <h3>你正处于第二层档案</h3>
        <p>访客提交通道仅对普通访问者开放。你可以直接新建一份联盟档案。</p>
        <a class="button primary small" href="#/admin/library" data-nav>前往档案管理</a>
      </div>
    `;
  }
  return `
    <div class="page-head">
      <div class="page-head-copy">
        <p class="eyebrow">OUTSIDER RECORDS / 访客记述</p>
        <h1 class="page-title">把你的梦，留在边界这一侧。</h1>
        <p class="page-desc">写下你反复梦见的场景、无法解释的细节，或一段不愿独自记住的经历。记述将进入待审档案，经审核后归入「访客记述」。</p>
      </div>
      <div class="page-side-note"><strong>SUBMISSION CHANNEL</strong>一次睡眠周期内可提交多份 · 当前通道 OPEN</div>
    </div>

    <div class="submit-layout">
      <section class="panel" aria-labelledby="submission-form-title">
        <div class="panel-head">
          <p class="eyebrow" id="submission-form-title">FORM / OUTSIDER RECORD</p>
          <strong>待归档 · PENDING REVIEW</strong>
        </div>
        <div class="panel-body">
          <form id="submission-form" novalidate>
            <div class="form-grid">
              <div class="form-field full">
                <label for="submission-title">记述标题 <span class="required">*</span> <em>TITLE</em></label>
                <input id="submission-title" name="title" class="text-input" type="text" maxlength="80" placeholder="给这段梦一个可以被记住的名字" required autocomplete="off">
                <div class="form-foot"><span>2–80 字符</span><span class="char-count" data-count-for="submission-title">0 / 80</span></div>
              </div>
              <div class="form-field full">
                <label for="submission-summary">摘要 <em>ABSTRACT · OPTIONAL</em></label>
                <input id="submission-summary" name="summary" class="text-input" type="text" maxlength="320" placeholder="用一两句话说明这份记述的内容；留空时系统将截取正文">
                <div class="form-foot"><span>最多 320 字符</span><span class="char-count" data-count-for="submission-summary">0 / 320</span></div>
              </div>
              <div class="form-field full">
                <label for="submission-body">正文 <span class="required">*</span> <em>RECORD BODY</em></label>
                <textarea id="submission-body" name="body" class="textarea" maxlength="20000" placeholder="从那一次醒来开始写……&#10;&#10;支持标题、引用、列表、粗体、斜体与行内代码。不支持 HTML。" required></textarea>
                <div class="form-foot"><span>最少 20 字符 · 支持 Markdown 子集</span><span class="char-count" data-count-for="submission-body">0 / 20000</span></div>
              </div>
            </div>
            <p id="submission-error" class="form-alert" hidden></p>
            <div class="form-actions">
              <p class="form-actions-note">提交后，只有你与档案管理人员能在审核完成前看到这份记述。请勿写入真实个人信息。</p>
              <div class="form-actions-buttons">
                <a class="button quiet" href="#/submissions" data-nav>我的档卷</a>
                <button id="submission-submit" class="button primary" type="submit">
                  <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-send"></use></svg>提交至档案库
                </button>
              </div>
            </div>
          </form>
        </div>
      </section>

      <aside>
        <div class="notice-panel">
          <p class="eyebrow">SUBMISSION PROTOCOL</p>
          <h3>在提交之前</h3>
          <ol class="notice-list">
            <li>记述会先进入待审队列。审核期间，只有你与档案管理人员可见。</li>
            <li>请尽量保留梦中的原始细节。不必把它解释成一个合理的故事。</li>
            <li>请勿提交真实姓名、住址、联系方式或其他人的隐私。</li>
            <li>审核通过后，记述会公开归档；未通过时，你会在这里看到审核意见。</li>
          </ol>
          <div class="submit-identity">
            <span class="session-avatar">${e(initialFor(session.displayName))}</span>
            <div><small>SUBMITTING AS</small><strong>${e(session.displayName)}</strong></div>
          </div>
          <p class="aside-note">「梦不是秘密。梦只是还没有找到愿意记住它的人。」</p>
        </div>
      </aside>
    </div>
  `;
}

export function renderSubmissionSuccess(state, doc) {
  return `
    <div class="page-head">
      <div class="page-head-copy">
        <p class="eyebrow">TRANSMISSION RECEIVED</p>
        <h1 class="page-title">记述已进入待审档案。</h1>
        <p class="page-desc">档案库已经接收你的文字。它现在处于审核队列中，暂不会出现在公开目录里。</p>
      </div>
    </div>
    <section class="success-receipt">
      <div class="success-seal">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-check"></use></svg>
      </div>
      <p class="eyebrow">UWD / OUTSIDER RECORD</p>
      <h2>等待边界确认</h2>
      <p>只有你与档案管理人员能在审核完成前看见这份记述。审核通过后，它会进入「访客记述」，并被所有持有所需权限的访问者读到。</p>
      <div class="receipt-meta">
        <div><span>RECORD CODE</span><strong>${e(doc.code)}</strong></div>
        <div><span>STATUS</span><strong>审核中 / PENDING</strong></div>
        <div><span>RECEIVED</span><strong>${e(formatDate(doc.createdAt, true))}</strong></div>
      </div>
      <div class="success-actions">
        <a class="button primary" href="#/doc/${encodeURIComponent(doc.id)}" data-nav>查看我的记述</a>
        <button class="button" type="button" data-reset-submit>再写一份</button>
        <a class="button quiet" href="#/submissions" data-nav>我的档卷</a>
      </div>
    </section>
  `;
}

export function renderSubmissions(state) {
  const docs = sortByUpdated(state.documents.filter((doc) => doc.mine));
  return `
    <div class="page-head">
      <div class="page-head-copy">
        <p class="eyebrow">PERSONAL FILE / 访客档案</p>
        <h1 class="page-title">我的档卷</h1>
        <p class="page-desc">这里保存你在本节点提交过的全部记述。待审与未通过的档案仅你与档案管理人员可见。</p>
      </div>
      <div class="page-side-note"><strong>VISITOR FILE · ${e(state.session.displayName)}</strong>${formatNumber(docs.length)} 份记录</div>
    </div>

    ${
      docs.length
        ? `<div class="submission-list">
            ${docs
              .map(
                (doc) => `
              <div class="submission-row">
                <div class="submission-code">
                  <span>${e(doc.code)}</span>
                  ${statusTag(doc.status)}
                </div>
                <div class="submission-main">
                  <a class="submission-title" href="#/doc/${encodeURIComponent(doc.id)}" data-nav>${e(doc.title)}</a>
                  <p class="submission-summary">${e(doc.summary || excerpt(doc.body, 160))}</p>
                  <div class="submission-meta">
                    <span>提交于 ${e(formatDate(doc.createdAt))}</span>
                    <span>更新于 ${e(formatDate(doc.updatedAt))}</span>
                    <span>${doc.status === 'published' ? `${formatNumber(doc.likes)} 次共鸣` : doc.status === 'pending' ? '等待审核' : '未通过审核'}</span>
                  </div>
                  ${doc.status === 'rejected' && doc.reviewNote ? `<p class="review-note-inline">审核意见：${e(doc.reviewNote)}</p>` : ''}
                  ${doc.status === 'pending' ? '<p class="review-note-inline" style="border-color:var(--gold);color:var(--muted)">档案管理人员正在阅读这份记述。公开目录暂时不会显示它。</p>' : ''}
                </div>
                <div class="submission-actions">
                  <a class="button tiny" href="#/doc/${encodeURIComponent(doc.id)}" data-nav>阅读</a>
                </div>
              </div>`
              )
              .join('')}
          </div>`
        : `<div class="empty-state" style="margin-top:28px">
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-file"></use></svg>
            <h3>你的档案夹还是空的</h3>
            <p>每个人的梦里都有一些不应该被独自记住的部分。把它们留在这里。</p>
            <a class="button primary small" href="/submit/" data-nav>提交第一份记述</a>
          </div>`
    }

    <div class="section-foot-note">
      ${
        state.api.mode === 'server'
          ? '你的记述与当前访问身份关联。更换浏览器或清除 Cookie 后，将无法再查看待审记述；已经通过审核的内容会保留在公开档案中。'
          : '本页面仅显示你在当前浏览器中提交的记述。清除浏览器数据或更换设备后，档案不会自动转移。'
      }
    </div>
  `;
}

export function renderAdmin(state, tab = 'review') {
  const { documents, adminStats, session, api } = state;
  const pending = sortByUpdated(documents.filter((doc) => doc.status === 'pending'));
  const sorted = sortByUpdated(documents);
  const admin = session.isAdmin;
  const stat = adminStats || {
    pending: pending.length,
    published: documents.filter((doc) => doc.status === 'published').length,
    rejected: documents.filter((doc) => doc.status === 'rejected').length,
    protected: documents.filter((doc) => doc.protected).length,
  };

  const reviewCards = pending.length
    ? pending
        .map(
          (doc) => `
        <article class="review-card" data-review-card="${a(doc.id)}">
          <div class="review-card-top">
            <span class="review-code">${e(doc.code)}</span>
            ${classificationTag(doc.classification)}
            ${statusTag(doc.status)}
          </div>
          <h3>${e(doc.title)}</h3>
          <div class="review-byline">
            <span>提交者 ${e(doc.submittedBy?.alias || doc.author)}</span>
            <span>${e(formatDate(doc.createdAt, true))}</span>
            <span>${formatNumber(doc.body?.length || 0)} 字</span>
          </div>
          <p class="review-excerpt">${e(excerpt(doc.body, 280))}</p>
          <div class="review-card-actions">
            <a class="button small quiet" href="#/doc/${encodeURIComponent(doc.id)}" data-nav>阅读全文</a>
            <button class="button small" type="button" data-admin-action="edit" data-doc-id="${a(doc.id)}">编辑</button>
            <button class="button small danger" type="button" data-admin-action="reject" data-doc-id="${a(doc.id)}">驳回</button>
            <button class="button small primary" type="button" data-admin-action="approve" data-doc-id="${a(doc.id)}">通过</button>
          </div>
        </article>`
        )
        .join('')
    : `<div class="admin-empty">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-check"></use></svg>
        <h3>待审队列已清空</h3>
        <p>没有新的访客记述等待核验。边界暂时安静。</p>
      </div>`;

  const rows = sorted.length
    ? sorted
        .map((doc) => {
          const searchText = [
            doc.code,
            doc.title,
            doc.summary,
            doc.author,
            categoryName(state, doc.category),
            doc.status,
            ...(doc.tags || []),
          ]
            .join(' ')
            .toLowerCase();
          return `
            <div class="admin-row" data-admin-row data-search="${a(searchText)}">
              <div class="admin-row-code">${e(doc.code)}</div>
              <div class="admin-row-title">
                <strong><a href="#/doc/${encodeURIComponent(doc.id)}" data-nav>${e(doc.title)}</a></strong>
                <span>${e(doc.author)} · ${e(formatDate(doc.updatedAt))}${doc.protected ? ' · 核心只读' : ''}</span>
              </div>
              <div class="admin-row-category">${e(categoryName(state, doc.category))}</div>
              <div class="admin-row-status">${statusTag(doc.status)}${doc.protected ? '<span class="core-lock"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-lock"></use></svg>核心</span>' : ''}</div>
              <div class="admin-row-actions">
                <a class="icon-button" href="#/doc/${encodeURIComponent(doc.id)}" data-nav aria-label="阅读 ${a(doc.title)}" title="阅读">
                  <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-book"></use></svg>
                </a>
                ${
                  doc.protected
                    ? ''
                    : `<button class="icon-button" type="button" data-admin-action="edit" data-doc-id="${a(doc.id)}" aria-label="编辑 ${a(doc.title)}" title="编辑">
                        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-edit"></use></svg>
                      </button>
                      <button class="icon-button danger" type="button" data-admin-action="delete" data-doc-id="${a(doc.id)}" aria-label="删除 ${a(doc.title)}" title="删除">
                        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-trash"></use></svg>
                      </button>`
                }
              </div>
            </div>`;
        })
        .join('')
    : `<div class="admin-empty">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-archive"></use></svg>
        <h3>还没有可管理的档案</h3>
        <p>新建立档，或等待访客提交第一份记述。</p>
      </div>`;

  return `
    <section class="admin-hero">
      <div class="admin-hero-top">
        <p class="eyebrow">EXECUTOR CLEARANCE · SECOND LAYER</p>
        <span class="core-lock"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-shield"></use></svg>深度权限已核验</span>
      </div>
      <h1>代行者权限中枢</h1>
      <p>欢迎回来，${e(session.displayName)}。此处是档案库的第二层：审核访客记述、修订非核心档案，并维护梦境边界的公开记录。</p>
      <div class="admin-hero-actions">
        <button class="button primary small" type="button" data-admin-action="create">新建立档</button>
        <a class="button small" href="#/admin/library" data-nav>档案管理</a>
        <a class="button small quiet" href="#/" data-nav>返回公开总览</a>
      </div>
    </section>

    <section class="decap-bridge">
      <div class="decap-bridge-copy">
        <p class="eyebrow">SHARED REVIEW · DECAP CMS</p>
        <h2>共享投稿审核</h2>
        <p>访客在 <strong>/submit/</strong> 提交的记述会写入 GitHub 的 <code>content/submissions</code>。在 Decap 审核后台里修改内容、填写审核备注，并把状态改为「已发布」，所有访客都能在投稿页看到。</p>
      </div>
      <div class="decap-bridge-actions">
        <a class="button primary" href="/admin/" target="_blank" rel="noopener">打开 Decap 审核后台</a>
        <a class="button small" href="/submit/" target="_blank" rel="noopener">访客投稿页</a>
      </div>
    </section>

    ${
      !api.capabilities.sharedReview
        ? `<div class="local-mode-note">${
            api.capabilities.remoteArchive
              ? '主站档案来自 GitHub。编辑、删除、审核请使用上方 Decap 审核后台；本站不再把正式修改写入 localStorage。'
              : '当前为本地镜像，未能连接 GitHub 内容节点；请检查网络后刷新。'
          }</div>`
        : ''
    }

    <div class="stats-grid">
      <div class="stat-card is-gold"><span>PENDING REVIEW / 待审</span><strong>${formatNumber(stat.pending)}</strong><small>需要代行者确认</small></div>
      <div class="stat-card"><span>PUBLISHED / 已归档</span><strong>${formatNumber(stat.published)}</strong><small>公开可见档案</small></div>
      <div class="stat-card"><span>REJECTED / 已驳回</span><strong>${formatNumber(stat.rejected)}</strong><small>仅提交者与管理员可见</small></div>
      <div class="stat-card"><span>CORE / 核心只读</span><strong>${formatNumber(stat.protected)}</strong><small>任何权限不可改写</small></div>
    </div>

    <div class="admin-tabs" role="tablist" aria-label="权限中枢">
      <a class="admin-tab ${tab === 'review' ? 'is-active' : ''}" href="#/admin/review" data-nav role="tab" aria-selected="${tab === 'review'}">
        审核队列 <span class="count ${stat.pending ? 'alert' : ''}">${formatNumber(stat.pending)}</span>
      </a>
      <a class="admin-tab ${tab === 'library' ? 'is-active' : ''}" href="#/admin/library" data-nav role="tab" aria-selected="${tab === 'library'}">
        档案管理 <span class="count">${formatNumber(documents.length)}</span>
      </a>
    </div>

    ${
      tab === 'review'
        ? `<div class="admin-toolbar">
            <p class="admin-toolbar-copy"><strong>${formatNumber(pending.length)}</strong> 份访客记述正在等待核验。通过后将立即进入公开归档。</p>
            <div class="admin-toolbar-actions">
              <a class="button small quiet" href="#/admin/library" data-nav>查看全部档案</a>
            </div>
          </div>
          <div class="review-grid">${reviewCards}</div>`
        : `<div class="admin-toolbar">
            <p class="admin-toolbar-copy">共 <strong>${formatNumber(documents.length)}</strong> 份档案。搜索或直接编辑非核心档案。</p>
            <div class="admin-toolbar-actions">
              <label class="inline-search">
                <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-search"></use></svg>
                <input id="admin-doc-search" type="search" placeholder="筛选标题、编号、分类…" autocomplete="off" aria-label="筛选档案">
              </label>
              <button class="button small ghost-gold" type="button" data-admin-action="create">
                <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-plus"></use></svg>新建立档
              </button>
            </div>
          </div>
          <div class="admin-list">
            <div class="admin-list-head">
              <span>编号</span><span>档案</span><span>分类</span><span>状态</span><span style="text-align:right">操作</span>
            </div>
            <div id="admin-list-body">${rows}</div>
          </div>
          <div class="form-foot" style="margin-top:11px">
            <span id="admin-list-count">显示 ${formatNumber(documents.length)} 份档案</span>
            <span>核心档案标记为只读 · 删除不可撤销</span>
          </div>`
    }
  `;
}

export function renderNotFound(state) {
  return `
    <div class="empty-state" style="min-height:52vh">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-alert"></use></svg>
      <h3>这页档案没有留下痕迹</h3>
      <p>你寻找的记录可能尚未归档、已被移除，或从未存在于这个节点。若是错觉，请忽略它。</p>
      <a class="button small" href="#/" data-nav>返回档案总览</a>
    </div>
  `;
}

export function findDocuments(state, rawQuery, limit = 8) {
  const query = String(rawQuery || '').trim().toLowerCase();
  const available = state.documents.filter(
    (doc) => doc.status === 'published' || state.session.isAdmin || doc.mine
  );
  if (!query) {
    return sortByUpdated(available).slice(0, limit);
  }
  return available
    .filter((doc) => {
      const haystack = [
        doc.code,
        doc.title,
        doc.summary,
        doc.body,
        doc.author,
        categoryName(state, doc.category),
        ...(doc.tags || []),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    })
    .slice(0, limit);
}

export function renderSearchResults(state, rawQuery, results) {
  const query = String(rawQuery || '').trim();
  if (!results.length) {
    return `<div class="search-empty">${query ? '没有找到与这个关键词相连的档案。<br>换一种说法，或去读一份还没有被命名的梦。' : '输入一个词，开始检索。'}</div>`;
  }
  return results
    .map((doc) => {
      const category = categoryFor(state.categories, doc.category);
      return `<a class="search-result" href="#/doc/${encodeURIComponent(doc.id)}" data-search-result>
        <span class="search-result-code">${e(doc.code)}</span>
        <span class="search-result-main">
          <strong>${e(doc.title)}</strong>
          <p>${e(doc.summary || excerpt(doc.body, 130))}</p>
        </span>
        <span class="search-result-meta"><span>${e(category.title)}</span><span>${e(doc.classification)}</span></span>
        <span class="search-result-arrow"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-arrow-up-right"></use></svg></span>
      </a>`;
    })
    .join('');
}

export function buildDocumentEditor(state, doc = null) {
  const isCreate = !doc;
  const categories = state.categories;
  const selectedCategory = doc?.category || 'intro';
  const selectedClassification = doc?.classification || '内部';
  const body = `
    <form id="document-editor-form" class="editor-grid" novalidate>
      <div class="form-field">
        <label for="editor-code">档案编号 <em>ARCHIVE CODE</em></label>
        <input id="editor-code" name="code" class="text-input" type="text" maxlength="24" value="${a(doc?.code || '')}" placeholder="${isCreate ? '留空则自动生成' : '例如 UWD-404'}" autocomplete="off">
        <div class="form-foot"><span>字母、数字与连字符</span><span>可选</span></div>
      </div>
      <div class="form-field">
        <label for="editor-category">档案分类 <em>SECTOR</em></label>
        <select id="editor-category" name="category" class="select-input">
          ${categories
            .map(
              (category) =>
                `<option value="${a(category.id)}" ${category.id === selectedCategory ? 'selected' : ''}>${e(category.code)} · ${e(category.title)}</option>`
            )
            .join('')}
        </select>
      </div>
      <div class="form-field full">
        <label for="editor-title">档案标题 <span class="required">*</span> <em>TITLE</em></label>
        <input id="editor-title" name="title" class="text-input" type="text" maxlength="80" value="${a(doc?.title || '')}" placeholder="为这份档案命名" required autocomplete="off">
      </div>
      <div class="form-field full">
        <label for="editor-summary">档案摘要 <em>ABSTRACT</em></label>
        <input id="editor-summary" name="summary" class="text-input" type="text" maxlength="320" value="${a(doc?.summary || '')}" placeholder="一段简短的摘要，会显示在目录与搜索结果中">
      </div>
      <div class="form-field full">
        <label for="editor-body">档案正文 <span class="required">*</span> <em>RECORD BODY · MARKDOWN</em></label>
        <textarea id="editor-body" name="body" class="textarea editor-body" maxlength="40000" placeholder="## 从这里开始写下档案正文" required>${e(doc?.body || '')}</textarea>
        <div class="form-foot"><span>支持标题、引用、列表、粗体、斜体与行内代码</span><span>最少 20 字符</span></div>
      </div>
      <div class="form-field">
        <label for="editor-classification">密级 <em>CLASSIFICATION</em></label>
        <select id="editor-classification" name="classification" class="select-input">
          ${['公开', '内部', '机密', '绝密']
            .map(
              (classification) =>
                `<option value="${a(classification)}" ${classification === selectedClassification ? 'selected' : ''}>${e(classification)}</option>`
            )
            .join('')}
        </select>
      </div>
      <div class="form-field">
        <label for="editor-tags">标签 <em>TAGS</em></label>
        <input id="editor-tags" name="tags" class="text-input" type="text" maxlength="180" value="${a((doc?.tags || []).join('，'))}" placeholder="用逗号分隔，最多 8 个" autocomplete="off">
      </div>
      <label class="check-row" for="editor-featured">
        <input id="editor-featured" name="featured" type="checkbox" ${doc?.featured ? 'checked' : ''}>
        <span>在档案总览的精选区域推荐此档案</span>
      </label>
      <p id="editor-error" class="form-alert" hidden></p>
    </form>
  `;
  return {
    eyebrow: isCreate ? 'NEW ARCHIVE ENTRY' : 'ARCHIVE REVISION',
    title: isCreate ? '新建档案' : '修订档案',
    description: isCreate ? '新档案保存后将直接进入公开馆藏。' : `正在修订 ${doc.code} · ${doc.title}`,
    body,
    footer: `
      <button type="button" class="button quiet" data-dialog-close>取消</button>
      <button type="submit" form="document-editor-form" class="button primary">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-check"></use></svg>${isCreate ? '保存并归档' : '保存修订'}
      </button>
    `,
    size: 'wide',
  };
}

export function buildRejectDialog(doc) {
  return {
    eyebrow: 'REVIEW / REJECT',
    title: '驳回这份记述',
    description: `${doc.code} · ${doc.title}`,
    body: `
      <form id="reject-form" novalidate>
        <div class="form-field">
          <label for="reject-note">审核意见 <span class="required">*</span> <em>REVIEW NOTE</em></label>
          <textarea id="reject-note" name="note" class="textarea review-note-input" maxlength="500" placeholder="写下驳回理由。提交者会在「我的档卷」中看到这段意见。" required></textarea>
          <div class="form-foot"><span>请保持简短、明确</span><span>最少 2 字符</span></div>
        </div>
        <div class="modal-warning" style="margin-top:14px">
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-alert"></use></svg>
          <span>被驳回的记述不会出现在公开目录中。你之后仍可以在档案管理中重新审核它。</span>
        </div>
        <p id="reject-error" class="form-alert" hidden></p>
      </form>
    `,
    footer: `
      <button type="button" class="button quiet" data-dialog-close>取消</button>
      <button type="submit" form="reject-form" class="button danger">确认驳回</button>
    `,
    size: 'small',
  };
}
