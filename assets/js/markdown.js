import { escapeHtml } from './util.js';

function inline(raw) {
  let text = escapeHtml(String(raw ?? '').replace(/[\uE000\uE001]/g, ''));
  const tokens = [];

  text = text.replace(/`([^`\n]+)`/g, (_, code) => {
    tokens.push(`<code>${code}</code>`);
    return `\uE000${tokens.length - 1}\uE001`;
  });

  text = text.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/(^|[\s(（])\*([^*\n]+)\*(?=$|[\s)）。，,.;；:：!?！？])/g, '$1<em>$2</em>');
  text = text.replace(/\n/g, '<br>');
  text = text.replace(/\uE000(\d+)\uE001/g, (_, index) => tokens[Number(index)] || '');
  return text;
}

function plainInline(raw) {
  return String(raw ?? '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .trim();
}

function isBlockStart(line) {
  return (
    /^ {0,3}(#{1,4})\s+/.test(line) ||
    /^ {0,3}(```|~~~)/.test(line) ||
    /^ {0,3}(---+|\*\*\*+|___+)\s*$/.test(line) ||
    /^ {0,3}>\s?/.test(line) ||
    /^ {0,3}[-*+]\s+/.test(line) ||
    /^ {0,3}\d+[.)]\s+/.test(line)
  );
}

/**
 * A deliberately small, HTML-escaping Markdown subset.
 * It covers headings, blockquotes, lists, emphasis, inline code and fenced
 * code. Raw HTML is never emitted, which keeps visitor submissions safe.
 */
export function renderMarkdown(source) {
  const normalized = String(source ?? '').replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const headings = [];
  const html = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];

    if (/^\s*$/.test(line)) {
      index += 1;
      continue;
    }

    const fenceMatch = /^ {0,3}(```|~~~)/.exec(line);
    if (fenceMatch) {
      const fence = fenceMatch[1];
      const codeLines = [];
      index += 1;
      while (index < lines.length && !new RegExp(`^ {0,3}${fence}`).test(lines[index])) {
        codeLines.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      html.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
      continue;
    }

    if (/^ {0,3}(---+|\*\*\*+|___+)\s*$/.test(line)) {
      html.push('<hr>');
      index += 1;
      continue;
    }

    const headingMatch = /^ {0,3}(#{1,4})\s+(.+?)\s*#*\s*$/.exec(line);
    if (headingMatch) {
      const rawLevel = headingMatch[1].length;
      const level = rawLevel === 1 || rawLevel === 2 ? 2 : rawLevel === 3 ? 3 : 4;
      const text = plainInline(headingMatch[2]);
      if (text) {
        const id = `section-${headings.length + 1}`;
        headings.push({ level, text, id });
        html.push(`<h${level} id="${id}">${inline(text)}</h${level}>`);
      }
      index += 1;
      continue;
    }

    if (/^ {0,3}>\s?/.test(line)) {
      const quoteLines = [];
      while (index < lines.length && /^ {0,3}>\s?/.test(lines[index])) {
        quoteLines.push(lines[index].replace(/^ {0,3}>\s?/, ''));
        index += 1;
      }
      html.push(`<blockquote><p>${inline(quoteLines.join('\n'))}</p></blockquote>`);
      continue;
    }

    const unorderedMatch = /^ {0,3}[-*+]\s+(.+)$/.exec(line);
    if (unorderedMatch) {
      const items = [];
      while (index < lines.length) {
        const match = /^ {0,3}[-*+]\s+(.+)$/.exec(lines[index]);
        if (!match) break;
        items.push(match[1]);
        index += 1;
      }
      html.push(`<ul>${items.map((item) => `<li>${inline(item)}</li>`).join('')}</ul>`);
      continue;
    }

    const orderedMatch = /^ {0,3}\d+[.)]\s+(.+)$/.exec(line);
    if (orderedMatch) {
      const items = [];
      while (index < lines.length) {
        const match = /^ {0,3}\d+[.)]\s+(.+)$/.exec(lines[index]);
        if (!match) break;
        items.push(match[1]);
        index += 1;
      }
      html.push(`<ol>${items.map((item) => `<li>${inline(item)}</li>`).join('')}</ol>`);
      continue;
    }

    const paragraphLines = [line];
    index += 1;
    while (
      index < lines.length &&
      !/^\s*$/.test(lines[index]) &&
      !isBlockStart(lines[index])
    ) {
      paragraphLines.push(lines[index]);
      index += 1;
    }
    html.push(`<p>${inline(paragraphLines.join('\n'))}</p>`);
  }

  return {
    html: html.join('\n'),
    headings,
  };
}

export function safeUsageNote() {
  return '支持标题、引用、列表、粗体、斜体与行内代码；不支持 HTML。';
}
