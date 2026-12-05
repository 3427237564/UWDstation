import { escapeHtml, icon } from './util.js';

let activeDialog = null;

export function toast(message, type = 'info') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  while (root.children.length >= 4) {
    root.firstElementChild?.remove();
  }
  const item = document.createElement('div');
  item.className = `toast ${type === 'success' || type === 'error' ? type : ''}`.trim();
  item.setAttribute('role', type === 'error' ? 'alert' : 'status');
  const iconName = type === 'success' ? 'check' : type === 'error' ? 'alert' : 'shield';
  item.innerHTML = `${icon(iconName)}<span>${escapeHtml(message)}</span>`;
  root.append(item);

  window.setTimeout(() => {
    item.classList.add('is-leaving');
    window.setTimeout(() => item.remove(), 250);
  }, 3600);
}

export function openModal({
  eyebrow = '',
  title = '',
  description = '',
  body = '',
  footer = '',
  size = '',
  className = '',
  onMount = null,
  onClose = null,
  closable = true,
} = {}) {
  if (activeDialog) {
    try {
      activeDialog.close();
    } catch {
      /* noop */
    }
    activeDialog.remove();
    activeDialog = null;
  }

  const dialog = document.createElement('dialog');
  dialog.className = `modal ${size === 'wide' ? 'modal-wide' : size === 'small' ? 'modal-small' : ''} ${className}`.trim();
  const footerMarkup = footer || (closable
    ? '<button type="button" class="button quiet" data-dialog-close>关闭</button>'
    : '');
  dialog.innerHTML = `
    <div class="modal-form">
      <div class="modal-head">
        <div>
          ${eyebrow ? `<p class="eyebrow">${escapeHtml(eyebrow)}</p>` : ''}
          <h2>${escapeHtml(title)}</h2>
          ${description ? `<p>${escapeHtml(description)}</p>` : ''}
        </div>
        ${closable ? `<button type="button" class="icon-button" data-dialog-close aria-label="关闭对话框">${icon('close')}</button>` : ''}
      </div>
      <div class="modal-body">${body}</div>
      ${footerMarkup ? `<div class="modal-foot">${footerMarkup}</div>` : ''}
    </div>
  `;

  document.getElementById('modal-root').append(dialog);
  activeDialog = dialog;
  let closed = false;

  const close = () => {
    if (closed) return;
    closed = true;
    try {
      dialog.close();
    } catch {
      dialog.remove();
    }
    activeDialog = null;
    if (typeof onClose === 'function') onClose();
  };

  dialog.addEventListener('close', () => {
    dialog.remove();
    if (activeDialog === dialog) activeDialog = null;
    if (!closed) {
      closed = true;
      if (typeof onClose === 'function') onClose();
    }
  });

  dialog.addEventListener('click', (event) => {
    if (!closable) return;
    if (event.target.closest('[data-dialog-close]')) {
      event.preventDefault();
      close();
      return;
    }
    if (event.target === dialog) close();
  });

  document.body.classList.add('modal-open');
  dialog.addEventListener('close', () => {
    if (!document.querySelector('dialog[open]')) {
      document.body.classList.remove('modal-open');
    }
  });

  dialog.showModal();

  window.requestAnimationFrame(() => {
    const preferred = dialog.querySelector('[autofocus], input:not([type="hidden"]), textarea, select, .modal-foot .button.primary');
    preferred?.focus({ preventScroll: true });
  });

  if (typeof onMount === 'function') {
    onMount({ dialog, close });
  }

  return { dialog, close };
}

export function confirmModal({
  title,
  message,
  eyebrow = 'CONFIRM ACTION',
  description = '',
  confirmLabel = '确认',
  cancelLabel = '取消',
  danger = false,
  note = '',
}) {
  return new Promise((resolve) => {
    let settled = false;
    const settle = (value, close) => {
      if (settled) return;
      settled = true;
      resolve(value);
      close();
    };
    const body = `
      <p>${escapeHtml(message)}</p>
      ${note ? `<div class="modal-warning">${icon('alert')}<span>${escapeHtml(note)}</span></div>` : ''}
    `;
    const footer = `
      <button type="button" class="button quiet" data-confirm-cancel>${escapeHtml(cancelLabel)}</button>
      <button type="button" class="button ${danger ? 'danger' : 'primary'}" data-confirm-ok>${escapeHtml(confirmLabel)}</button>
    `;
    const modal = openModal({
      eyebrow,
      title,
      description,
      body,
      footer,
      size: 'small',
      closable: false,
      onMount: ({ dialog, close }) => {
        dialog.querySelector('[data-confirm-cancel]')?.addEventListener('click', () => settle(false, close));
        dialog.querySelector('[data-confirm-ok]')?.addEventListener('click', () => settle(true, close));
        dialog.addEventListener('cancel', (event) => {
          event.preventDefault();
          settle(false, close);
        });
      },
      onClose: () => {
        if (!settled) {
          settled = true;
          resolve(false);
        }
      },
    });
    return modal;
  });
}
