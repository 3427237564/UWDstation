import {
  CATEGORY_FALLBACK,
  CLASSIFICATION_CLASS,
  STATUS_LABEL,
} from './config.js';

const HTML_ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => HTML_ESCAPES[character]);
}

export const escapeAttr = escapeHtml;

export function icon(name, className = 'icon') {
  const safeName = String(name).replace(/[^a-z0-9-]/gi, '');
  return `<svg class="${escapeAttr(className)}" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-${safeName}"></use></svg>`;
}

export function sigil(className = 'sigil') {
  return `<svg class="${escapeAttr(className)}" viewBox="0 0 120 120" aria-hidden="true"><use href="#i-sigil"></use></svg>`;
}

export function formatDate(value, withTime = false) {
  if (!value) return '未记录';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '未记录';
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      ...(withTime ? { hour: '2-digit', minute: '2-digit', hour12: false } : {}),
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function formatRelative(value) {
  if (!value) return '未知时间';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '未知时间';
  const diffSeconds = Math.round((date.getTime() - Date.now()) / 1000);
  const absolute = Math.abs(diffSeconds);
  if (absolute < 60) return '刚刚';
  try {
    const formatter = new Intl.RelativeTimeFormat('zh-CN', { numeric: 'auto' });
    if (absolute < 3600) return formatter.format(Math.round(diffSeconds / 60), 'minute');
    if (absolute < 86400) return formatter.format(Math.round(diffSeconds / 3600), 'hour');
    if (absolute < 86400 * 30) return formatter.format(Math.round(diffSeconds / 86400), 'day');
    return formatDate(value);
  } catch {
    return formatDate(value);
  }
}

export function formatNumber(value) {
  return new Intl.NumberFormat('zh-CN').format(Number(value) || 0);
}

export function formatClock(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return date.toTimeString().slice(0, 8);
  }
}

export function categoryFor(categories, id) {
  return categories?.find((category) => category.id === id) || CATEGORY_FALLBACK[id] || {
    id,
    code: '--',
    title: '未分类档案',
    en: 'UNCLASSIFIED',
    description: '',
    count: 0,
  };
}

export function classificationClass(classification) {
  return CLASSIFICATION_CLASS[classification] || 'cls-internal';
}

export function statusLabel(status) {
  return STATUS_LABEL[status] || '未知状态';
}

export function initialFor(name) {
  const clean = String(name || 'U').trim();
  if (!clean) return 'U';
  const chars = Array.from(clean);
  if (/^[a-zA-Z]/.test(clean)) return chars.slice(0, 2).join('').toUpperCase();
  return chars[0];
}

export function truncate(value, maxLength = 120) {
  const clean = String(value ?? '');
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, maxLength).trimEnd()}…`;
}

export function stripMarkdown(value) {
  return String(value ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/[*_~]/g, '')
    .replace(/^\s*[-+]\s+/gm, '')
    .replace(/^\s*\d+[.)]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function excerpt(value, maxLength = 160) {
  return truncate(stripMarkdown(value), maxLength);
}

export function debounce(fn, delay = 160) {
  let timer = null;
  return function debounced(...args) {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn.apply(this, args), delay);
  };
}

export function sleep(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export function safeJsonParse(value, fallback = null) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

export function randomId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function normalizeAlias(value, fallback = '匿名访问者') {
  const clean = String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48);
  return clean || fallback;
}

export function pluralizedCount(count, suffix = '份') {
  return `${formatNumber(count)} ${suffix}`;
}

export function clipText(value, length = 90) {
  return truncate(stripMarkdown(value), length);
}

export function setBusy(button, busy, busyLabel = '处理中…') {
  if (!button) return;
  if (busy) {
    if (!button.dataset.originalHtml) button.dataset.originalHtml = button.innerHTML;
    button.disabled = true;
    button.classList.add('is-busy');
    button.innerHTML = `<span class="button-spinner" aria-hidden="true"></span><span>${escapeHtml(busyLabel)}</span>`;
  } else {
    button.disabled = false;
    button.classList.remove('is-busy');
    if (button.dataset.originalHtml) {
      button.innerHTML = button.dataset.originalHtml;
      delete button.dataset.originalHtml;
    }
  }
}
