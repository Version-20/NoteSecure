/**
 * Safe, lossless Markdown <-> contentEditable DOM utilities.
 * Builds real DOM nodes using createElement/createTextNode (never raw innerHTML)
 * so H1-H3, bold, italic, underline, strikethrough, colors, and interactive
 * checkboxes render live without showing markdown syntax characters.
 */

const SAFE_COLOR_RE = /^(#[0-9a-f]{3,8}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*[\d.]+\s*\)|[a-z]{3,20})$/i;
const SAFE_URL_RE = /^(https?:\/\/|mailto:)/i;

export const LIVE_BLOCK_CLASSES = {
  h1: 'live-h1',
  h2: 'live-h2',
  h3: 'live-h3',
  h4: 'live-h4',
  p: 'live-p',
  blockquote: 'live-blockquote',
  task: 'live-task',
  ul: 'live-ul',
  ol: 'live-ol',
  li: 'live-li',
  pre: 'live-pre',
  hr: 'live-hr',
} as const;

export function normalizeColorToHex(color: string | null | undefined): string | null {
  if (!color) return null;
  const trimmed = color.trim().toLowerCase();
  if (!trimmed || trimmed === 'inherit' || trimmed === 'initial' || trimmed === 'currentcolor') {
    return null;
  }
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed;
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  const rgbMatch = trimmed.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/);
  if (rgbMatch) {
    const toHex = (n: string) =>
      Math.max(0, Math.min(255, parseInt(n, 10))).toString(16).padStart(2, '0');
    return `#${toHex(rgbMatch[1])}${toHex(rgbMatch[2])}${toHex(rgbMatch[3])}`;
  }
  if (SAFE_COLOR_RE.test(trimmed)) return trimmed;
  return null;
}

function sanitizeColor(color: string | null | undefined): string | null {
  if (!color) return null;
  const trimmed = color.trim();
  if (!SAFE_COLOR_RE.test(trimmed)) return null;
  return normalizeColorToHex(trimmed) || trimmed;
}

function sanitizeUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  return SAFE_URL_RE.test(trimmed) ? trimmed : null;
}

/**
 * Creates a task row DOM node with a real non-editable checkbox button + editable text span.
 */
export function createTaskElement(checked: boolean, textContent?: string): HTMLDivElement {
  const row = document.createElement('div');
  row.className = LIVE_BLOCK_CLASSES.task;
  row.setAttribute('data-task', 'true');
  row.setAttribute('data-checked', checked ? 'true' : 'false');

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.contentEditable = 'false';
  btn.className = 'live-task-checkbox';
  btn.setAttribute('role', 'checkbox');
  btn.setAttribute('aria-checked', checked ? 'true' : 'false');
  btn.setAttribute('aria-label', checked ? 'Mark task incomplete' : 'Mark task complete');
  if (checked) {
    btn.appendChild(createCheckSvg());
  }

  const textSpan = document.createElement('span');
  textSpan.className = 'live-task-text';
  if (textContent !== undefined) {
    if (textContent.length > 0) {
      appendInlineNodes(textSpan, textContent);
    } else {
      textSpan.appendChild(document.createElement('br'));
    }
  } else {
    textSpan.appendChild(document.createElement('br'));
  }

  row.appendChild(btn);
  row.appendChild(textSpan);
  return row;
}

export function createCheckSvg(): SVGSVGElement {
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '3.2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('class', 'w-3 h-3 pointer-events-none');
  const path = document.createElementNS(svgNS, 'path');
  path.setAttribute('d', 'M20 6 9 17l-5-5');
  svg.appendChild(path);
  return svg;
}

export function syncTaskCheckboxVisual(taskEl: HTMLElement, checked: boolean): void {
  taskEl.setAttribute('data-checked', checked ? 'true' : 'false');
  const btn = taskEl.querySelector('.live-task-checkbox') as HTMLButtonElement | null;
  if (btn) {
    btn.setAttribute('aria-checked', checked ? 'true' : 'false');
    btn.setAttribute('aria-label', checked ? 'Mark task incomplete' : 'Mark task complete');
    while (btn.firstChild) btn.removeChild(btn.firstChild);
    if (checked) {
      btn.appendChild(createCheckSvg());
    }
  }
}

export function createBlockElement(tag: 'h1' | 'h2' | 'h3' | 'h4' | 'p' | 'blockquote'): HTMLElement {
  const el = document.createElement(tag);
  el.className = LIVE_BLOCK_CLASSES[tag];
  return el;
}

/**
 * Safely parses inline markdown & allowlisted HTML formatting tags into real DOM nodes.
 * Zero innerHTML usage — completely XSS-safe.
 */
export function appendInlineNodes(parent: Node, input: string): void {
  if (!input) return;

  // Tokenize inline HTML tags and markdown markers cleanly
  const tokenRe =
    /(<span\s+style="color:\s*([^;"]+)[^"]*">([\s\S]*?)<\/span>|<mark(?:\s+class="([^"]*)")?>([\s\S]*?)<\/mark>|<u>([\s\S]*?)<\/u>|<s>([\s\S]*?)<\/s>|<del>([\s\S]*?)<\/del>|<strong>([\s\S]*?)<\/strong>|<b>([\s\S]*?)<\/b>|<em>([\s\S]*?)<\/em>|<i>([\s\S]*?)<\/i>|\*\*([^\n]+?)\*\*|~~([^\n]+?)~~|`([^`\n]+)`|\[([^\]]+)\]\(([^)]+)\)|(?<!\*)\*([^*\n]+?)\*(?!\*))/gi;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(input)) !== null) {
    if (match.index > lastIndex) {
      parent.appendChild(document.createTextNode(input.slice(lastIndex, match.index)));
    }

    if (match[2] !== undefined && match[3] !== undefined) {
      // <span style="color: ...">...</span>
      const safeColor = sanitizeColor(match[2]);
      if (safeColor) {
        const span = document.createElement('span');
        span.style.color = safeColor;
        appendInlineNodes(span, match[3]);
        parent.appendChild(span);
      } else {
        appendInlineNodes(parent, match[3]);
      }
    } else if (match[5] !== undefined) {
      // <mark>...</mark>
      const mark = document.createElement('mark');
      mark.className = match[4] || 'bg-amber-400/25 text-amber-200 px-1 py-0.5 rounded font-medium';
      appendInlineNodes(mark, match[5]);
      parent.appendChild(mark);
    } else if (match[6] !== undefined) {
      // <u>...</u>
      const u = document.createElement('u');
      appendInlineNodes(u, match[6]);
      parent.appendChild(u);
    } else if (match[7] !== undefined || match[8] !== undefined) {
      // <s> or <del>
      const s = document.createElement('s');
      appendInlineNodes(s, match[7] ?? match[8]);
      parent.appendChild(s);
    } else if (match[9] !== undefined || match[10] !== undefined) {
      // <strong> or <b>
      const strong = document.createElement('strong');
      appendInlineNodes(strong, match[9] ?? match[10]);
      parent.appendChild(strong);
    } else if (match[11] !== undefined || match[12] !== undefined) {
      // <em> or <i>
      const em = document.createElement('em');
      appendInlineNodes(em, match[11] ?? match[12]);
      parent.appendChild(em);
    } else if (match[13] !== undefined) {
      // **bold**
      const strong = document.createElement('strong');
      appendInlineNodes(strong, match[13]);
      parent.appendChild(strong);
    } else if (match[14] !== undefined) {
      // ~~strikethrough~~
      const s = document.createElement('s');
      appendInlineNodes(s, match[14]);
      parent.appendChild(s);
    } else if (match[15] !== undefined) {
      // `inline code`
      const code = document.createElement('code');
      code.className = 'live-inline-code';
      code.textContent = match[15];
      parent.appendChild(code);
    } else if (match[16] !== undefined && match[17] !== undefined) {
      // [label](url)
      const safeUrl = sanitizeUrl(match[17]);
      if (safeUrl) {
        const a = document.createElement('a');
        a.href = safeUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.className = 'live-link';
        appendInlineNodes(a, match[16]);
        parent.appendChild(a);
      } else {
        parent.appendChild(document.createTextNode(match[0]));
      }
    } else if (match[18] !== undefined) {
      // *italic*
      const em = document.createElement('em');
      appendInlineNodes(em, match[18]);
      parent.appendChild(em);
    }

    lastIndex = tokenRe.lastIndex;
  }

  if (lastIndex < input.length) {
    parent.appendChild(document.createTextNode(input.slice(lastIndex)));
  }
}

/**
 * Populates a contentEditable container cleanly from a markdown string.
 */
export function renderMarkdownIntoEditor(container: HTMLElement, markdown: string): void {
  const fragment = document.createDocumentFragment();
  const normalized = (markdown || '').replace(/\r\n/g, '\n');

  if (!normalized) {
    const p = createBlockElement('p');
    p.appendChild(document.createElement('br'));
    fragment.appendChild(p);
    container.replaceChildren(fragment);
    return;
  }

  const lines = normalized.split('\n');
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    if (/^```/.test(line.trim())) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i].trim())) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++; // skip closing ```
      const pre = document.createElement('pre');
      pre.className = LIVE_BLOCK_CLASSES.pre;
      const code = document.createElement('code');
      code.textContent = codeLines.join('\n') || '';
      if (!code.textContent) code.appendChild(document.createElement('br'));
      pre.appendChild(code);
      fragment.appendChild(pre);
      continue;
    }

    // Horizontal rule
    if (/^(\s*---+\s*|\s*\*\*\*+\s*|\s*___+\s*)$/.test(line)) {
      const hr = document.createElement('hr');
      hr.className = LIVE_BLOCK_CLASSES.hr;
      hr.contentEditable = 'false';
      fragment.appendChild(hr);
      i++;
      continue;
    }

    // Headings (H1-H4)
    const headingMatch = line.match(/^(#{1,4})\s+(.*)$/);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4;
      const tag = `h${level}` as 'h1' | 'h2' | 'h3' | 'h4';
      const el = createBlockElement(tag);
      if (headingMatch[2].length > 0) {
        appendInlineNodes(el, headingMatch[2]);
      } else {
        el.appendChild(document.createElement('br'));
      }
      fragment.appendChild(el);
      i++;
      continue;
    }

    // Task checkbox item
    const taskMatch = line.match(/^(\s*)[-*+]\s+\[( |x|X)\]\s?(.*)$/);
    if (taskMatch) {
      const isChecked = taskMatch[2].toLowerCase() === 'x';
      const taskEl = createTaskElement(isChecked, taskMatch[3]);
      fragment.appendChild(taskEl);
      i++;
      continue;
    }

    // Blockquote
    const quoteMatch = line.match(/^>\s?(.*)$/);
    if (quoteMatch) {
      const bq = createBlockElement('blockquote');
      if (quoteMatch[1].length > 0) {
        appendInlineNodes(bq, quoteMatch[1]);
      } else {
        bq.appendChild(document.createElement('br'));
      }
      fragment.appendChild(bq);
      i++;
      continue;
    }

    // Unordered list (consecutive non-task bullet lines)
    if (/^\s*[-*+]\s+(?!\[[ xX]\])/.test(line)) {
      const ul = document.createElement('ul');
      ul.className = LIVE_BLOCK_CLASSES.ul;
      while (i < lines.length) {
        const bm = lines[i].match(/^\s*[-*+]\s+(?!\[[ xX]\])(.*)$/);
        if (!bm) break;
        const li = document.createElement('li');
        li.className = LIVE_BLOCK_CLASSES.li;
        if (bm[1].length > 0) {
          appendInlineNodes(li, bm[1]);
        } else {
          li.appendChild(document.createElement('br'));
        }
        ul.appendChild(li);
        i++;
      }
      fragment.appendChild(ul);
      continue;
    }

    // Ordered list (consecutive numbered lines)
    if (/^\s*\d+\.\s+/.test(line)) {
      const ol = document.createElement('ol');
      ol.className = LIVE_BLOCK_CLASSES.ol;
      while (i < lines.length) {
        const nm = lines[i].match(/^\s*\d+\.\s+(.*)$/);
        if (!nm) break;
        const li = document.createElement('li');
        li.className = LIVE_BLOCK_CLASSES.li;
        if (nm[1].length > 0) {
          appendInlineNodes(li, nm[1]);
        } else {
          li.appendChild(document.createElement('br'));
        }
        ol.appendChild(li);
        i++;
      }
      fragment.appendChild(ol);
      continue;
    }

    // Normal paragraph (or empty line)
    const p = createBlockElement('p');
    if (line.length > 0) {
      appendInlineNodes(p, line);
    } else {
      p.appendChild(document.createElement('br'));
    }
    fragment.appendChild(p);
    i++;
  }

  container.replaceChildren(fragment);
}

// ---------- Serialization: DOM -> Clean Markdown ----------

function stripZeroWidth(str: string): string {
  return str.replace(/\u200B/g, '');
}

function serializeInlineChildren(node: Node): string {
  let out = '';
  node.childNodes.forEach((child) => {
    out += serializeInlineNode(child);
  });
  return out;
}

function wrapInline(inner: string, prefix: string, suffix: string): string {
  if (!inner) return '';
  // Move leading/trailing spaces outside markdown markers so **bold ** never breaks
  if (prefix === '**' || prefix === '*' || prefix === '~~') {
    const leading = inner.match(/^\s*/)?.[0] || '';
    const trailing = inner.match(/\s*$/)?.[0] || '';
    const core = inner.slice(leading.length, inner.length - trailing.length);
    if (!core) return inner;
    return `${leading}${prefix}${core}${suffix}${trailing}`;
  }
  return `${prefix}${inner}${suffix}`;
}

function serializeInlineNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return stripZeroWidth(node.nodeValue || '');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return '';

  const el = node as HTMLElement;
  if (el.getAttribute('contenteditable') === 'false') {
    return '';
  }

  const tag = el.tagName.toLowerCase();
  if (tag === 'br') return '';

  const inner = serializeInlineChildren(el);

  switch (tag) {
    case 'strong':
    case 'b':
      return wrapInline(inner, '**', '**');
    case 'em':
    case 'i':
      return wrapInline(inner, '*', '*');
    case 'u':
      return inner ? `<u>${inner}</u>` : '';
    case 's':
    case 'del':
    case 'strike':
      return wrapInline(inner, '~~', '~~');
    case 'code':
      return inner ? `\`${inner}\`` : '';
    case 'mark':
      return inner ? `<mark>${inner}</mark>` : '';
    case 'a': {
      const href = sanitizeUrl(el.getAttribute('href'));
      return href && inner ? `[${inner}](${href})` : inner;
    }
    case 'font': {
      const colorAttr = sanitizeColor(el.getAttribute('color'));
      return colorAttr && inner ? `<span style="color: ${colorAttr}">${inner}</span>` : inner;
    }
    case 'span': {
      const rawColor = el.style?.color;
      const hex = sanitizeColor(rawColor);
      if (hex && inner) {
        return `<span style="color: ${hex}">${inner}</span>`;
      }
      // Browser execCommand('styleWithCSS') sometimes sets fontWeight / fontStyle / textDecoration on spans
      let result = inner;
      if (el.style?.textDecorationLine?.includes('line-through') || el.style?.textDecoration?.includes('line-through')) {
        result = wrapInline(result, '~~', '~~');
      }
      if (el.style?.textDecorationLine?.includes('underline') || el.style?.textDecoration?.includes('underline')) {
        result = result ? `<u>${result}</u>` : '';
      }
      if (el.style?.fontStyle === 'italic') {
        result = wrapInline(result, '*', '*');
      }
      if (el.style?.fontWeight === 'bold' || Number(el.style?.fontWeight) >= 600) {
        result = wrapInline(result, '**', '**');
      }
      return result;
    }
    default:
      return inner;
  }
}

/**
 * Serializes the contentEditable container cleanly back to standard Markdown.
 */
export function serializeEditorToMarkdown(container: HTMLElement): string {
  const lines: string[] = [];

  container.childNodes.forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) {
      const text = stripZeroWidth(child.nodeValue || '');
      if (text) lines.push(text);
      return;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) return;

    const el = child as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (el.getAttribute('data-task') === 'true') {
      const checked = el.getAttribute('data-checked') === 'true';
      const textEl = el.querySelector('.live-task-text');
      const text = textEl ? serializeInlineChildren(textEl) : serializeInlineChildren(el);
      lines.push(`- [${checked ? 'x' : ' '}] ${text}`);
      return;
    }

    if (tag === 'h1') {
      lines.push(`# ${serializeInlineChildren(el)}`);
    } else if (tag === 'h2') {
      lines.push(`## ${serializeInlineChildren(el)}`);
    } else if (tag === 'h3') {
      lines.push(`### ${serializeInlineChildren(el)}`);
    } else if (tag === 'h4') {
      lines.push(`#### ${serializeInlineChildren(el)}`);
    } else if (tag === 'blockquote') {
      lines.push(`> ${serializeInlineChildren(el)}`);
    } else if (tag === 'hr') {
      lines.push('---');
    } else if (tag === 'pre') {
      const codeText = stripZeroWidth(el.textContent || '');
      lines.push('```\n' + codeText + '\n```');
    } else if (tag === 'ul') {
      el.querySelectorAll(':scope > li').forEach((li) => {
        lines.push(`- ${serializeInlineChildren(li)}`);
      });
    } else if (tag === 'ol') {
      let idx = 1;
      el.querySelectorAll(':scope > li').forEach((li) => {
        lines.push(`${idx++}. ${serializeInlineChildren(li)}`);
      });
    } else if (tag === 'p' || tag === 'div') {
      // Handle nested <br> splitting if browser inserted soft breaks
      const text = serializeInlineChildren(el);
      lines.push(text);
    } else if (tag === 'br') {
      lines.push('');
    } else {
      lines.push(serializeInlineNode(el));
    }
  });

  // Remove a single trailing empty line only if editor has strictly a single empty placeholder block
  if (lines.length === 1 && lines[0] === '') {
    return '';
  }

  return lines.join('\n');
}
