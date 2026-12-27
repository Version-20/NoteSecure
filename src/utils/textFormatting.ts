export interface FormattingResult {
  newContent: string;
  selectionStart: number;
  selectionEnd: number;
}

export interface ActiveFormats {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikethrough: boolean;
  code: boolean;
  h1: boolean;
  h2: boolean;
  h3: boolean;
  bullet: boolean;
  number: boolean;
  checklist: boolean;
  quote: boolean;
  color: string | null;
}

/**
 * Applies markdown or HTML formatting to a text selection or at cursor position.
 */
export function applyFormat(
  content: string,
  start: number,
  end: number,
  format: string,
  extra?: { color?: string; highlightClass?: string; url?: string }
): FormattingResult {
  const selectedText = content.substring(start, end);
  const beforeText = content.substring(0, start);
  const afterText = content.substring(end);

  switch (format) {
    case 'h1':
      return applyHeading(content, start, end, '# ');
    case 'h2':
      return applyHeading(content, start, end, '## ');
    case 'h3':
      return applyHeading(content, start, end, '### ');
    case 'paragraph':
      return removeLinePrefixes(content, start, end);

    case 'bold':
      return wrapSelection(content, start, end, '**', '**', 'bold text');

    case 'italic':
      return wrapSelection(content, start, end, '*', '*', 'italic text');

    case 'underline':
      return wrapSelection(content, start, end, '<u>', '</u>', 'underlined text');

    case 'strikethrough':
      return wrapSelection(content, start, end, '~~', '~~', 'strikethrough text');

    case 'color':
      return applyColor(content, start, end, extra?.color);

    case 'checklist':
      return applyChecklist(content, start, end);

    default:
      return { newContent: content, selectionStart: start, selectionEnd: end };
  }
}

interface EnclosingSpan {
  prefixStart: number;
  prefixEnd: number;
  suffixStart: number;
  suffixEnd: number;
  innerText: string;
}

/**
 * Finds if a cursor position is inside a formatted prefix/suffix span on its current line.
 */
function findEnclosingWrapper(
  content: string,
  pos: number,
  prefix: string,
  suffix: string
): EnclosingSpan | null {
  const lineStart = content.lastIndexOf('\n', pos - 1) + 1;
  const lineEnd = content.indexOf('\n', pos);
  const actualLineEnd = lineEnd === -1 ? content.length : lineEnd;
  const line = content.substring(lineStart, actualLineEnd);
  const posInLine = pos - lineStart;

  let searchIdx = 0;
  while (searchIdx < line.length) {
    const pIdx = line.indexOf(prefix, searchIdx);
    if (pIdx === -1) break;
    const contentStart = pIdx + prefix.length;
    const sIdx = line.indexOf(suffix, contentStart);
    if (sIdx === -1) break;
    const contentEnd = sIdx;
    const suffixEnd = sIdx + suffix.length;

    // Check if cursor is inside this pair (between prefixEnd and suffixStart)
    // or right before suffix (posInLine === contentEnd) or right after prefix (posInLine === contentStart)
    if (posInLine >= contentStart && posInLine <= contentEnd) {
      return {
        prefixStart: lineStart + pIdx,
        prefixEnd: lineStart + contentStart,
        suffixStart: lineStart + sIdx,
        suffixEnd: lineStart + suffixEnd,
        innerText: line.substring(contentStart, contentEnd),
      };
    }

    searchIdx = suffixEnd;
  }

  return null;
}

/**
 * Detects which formats are active at the current selection / cursor position.
 */
export function detectActiveFormats(
  content: string,
  start: number,
  _end: number
): ActiveFormats {
  if (!content) {
    return {
      bold: false,
      italic: false,
      underline: false,
      strikethrough: false,
      code: false,
      h1: false,
      h2: false,
      h3: false,
      bullet: false,
      number: false,
      checklist: false,
      quote: false,
      color: null,
    };
  }

  const cursor = Math.min(start, content.length);
  const lineStart = content.lastIndexOf('\n', cursor - 1) + 1;
  const lineEnd = content.indexOf('\n', cursor);
  const actualLineEnd = lineEnd === -1 ? content.length : lineEnd;
  const currentLine = content.substring(lineStart, actualLineEnd);

  const h1 = /^#\s/.test(currentLine);
  const h2 = /^##\s/.test(currentLine);
  const h3 = /^###\s/.test(currentLine);
  const checklist = /^\s*[-*+]\s+\[(?: |x|X)\]/i.test(currentLine);
  const bullet = !checklist && /^\s*[-*+]\s/.test(currentLine);
  const number = /^\s*\d+\.\s/.test(currentLine);
  const quote = /^>\s/.test(currentLine);

  const bold = !!findEnclosingWrapper(content, cursor, '**', '**');
  const italic = !bold && (!!findEnclosingWrapper(content, cursor, '*', '*') || !!findEnclosingWrapper(content, cursor, '_', '_'));
  const underline = !!findEnclosingWrapper(content, cursor, '<u>', '</u>');
  const strikethrough = !!findEnclosingWrapper(content, cursor, '~~', '~~');
  const code = !!findEnclosingWrapper(content, cursor, '`', '`');

  let color: string | null = null;
  const spanRegex = /<span\s+style="color:\s*([^;"]+)[^"]*">([\s\S]*?)<\/span>/gi;
  let sm: RegExpExecArray | null;
  const posInLine = cursor - lineStart;
  while ((sm = spanRegex.exec(currentLine)) !== null) {
    if (posInLine >= sm.index && posInLine <= sm.index + sm[0].length) {
      color = sm[1].trim();
      break;
    }
  }

  return {
    bold,
    italic,
    underline,
    strikethrough,
    code,
    h1,
    h2,
    h3,
    bullet,
    number,
    checklist,
    quote,
    color,
  };
}

function wrapSelection(
  content: string,
  start: number,
  end: number,
  prefix: string,
  suffix: string,
  _defaultText: string
): FormattingResult {
  const selected = content.substring(start, end);
  const before = content.substring(0, start);
  const after = content.substring(end);

  // 1. Text is explicitly selected (start < end)
  if (start < end) {
    // Check if selection itself starts and ends with prefix & suffix
    if (
      selected.startsWith(prefix) &&
      selected.endsWith(suffix) &&
      selected.length >= prefix.length + suffix.length
    ) {
      const inner = selected.substring(prefix.length, selected.length - suffix.length);
      return {
        newContent: before + inner + after,
        selectionStart: start,
        selectionEnd: start + inner.length,
      };
    }

    // Check if immediate boundaries outside the selection are prefix & suffix
    if (before.endsWith(prefix) && after.startsWith(suffix)) {
      const unwrapBefore = before.substring(0, before.length - prefix.length);
      const unwrapAfter = after.substring(suffix.length);
      return {
        newContent: unwrapBefore + selected + unwrapAfter,
        selectionStart: start - prefix.length,
        selectionEnd: end - prefix.length,
      };
    }

    // Wrap the selected text
    const wrapped = `${prefix}${selected}${suffix}`;
    return {
      newContent: before + wrapped + after,
      selectionStart: start,
      selectionEnd: start + wrapped.length,
    };
  }

  // 2. Cursor position (no text selected: start === end)
  // Case 2A: Check if cursor is directly between empty prefix/suffix: e.g. **|**
  // (User clicked bold, typed nothing, and clicked bold again to cancel)
  if (before.endsWith(prefix) && after.startsWith(suffix)) {
    const unwrapBefore = before.substring(0, before.length - prefix.length);
    const unwrapAfter = after.substring(suffix.length);
    return {
      newContent: unwrapBefore + unwrapAfter,
      selectionStart: start - prefix.length,
      selectionEnd: start - prefix.length,
    };
  }

  // Case 2B: Check if cursor is right after empty pair: e.g. ****|
  if (before.endsWith(prefix + suffix)) {
    const unwrapBefore = before.substring(0, before.length - (prefix.length + suffix.length));
    return {
      newContent: unwrapBefore + after,
      selectionStart: start - (prefix.length + suffix.length),
      selectionEnd: start - (prefix.length + suffix.length),
    };
  }

  // Case 2C: Check if cursor is right before empty pair: e.g. |****
  if (after.startsWith(prefix + suffix)) {
    const unwrapAfter = after.substring(prefix.length + suffix.length);
    return {
      newContent: before + unwrapAfter,
      selectionStart: start,
      selectionEnd: start,
    };
  }

  // Case 2D: Check if cursor is inside an existing formatted wrapper on the line
  const enclosing = findEnclosingWrapper(content, start, prefix, suffix);
  if (enclosing) {
    // If the wrapper is empty: remove it cleanly
    if (enclosing.innerText.length === 0) {
      const newContent =
        content.substring(0, enclosing.prefixStart) + content.substring(enclosing.suffixEnd);
      return {
        newContent,
        selectionStart: enclosing.prefixStart,
        selectionEnd: enclosing.prefixStart,
      };
    }

    // THE USER TYPED BOLD TEXT AND NOW CLICKS BOLD TO STOP BOLDING:
    // Do NOT unbold what was just typed! Step out so the NEXT text will not be bold!
    const cleanInner = enclosing.innerText.trimEnd();
    const hasTrailingSpace = enclosing.innerText.length > cleanInner.length;

    // Reconstruct with spaces moved outside the tags for strict markdown validity
    const prefixBlock = content.substring(0, enclosing.prefixStart);
    const suffixBlock = content.substring(enclosing.suffixEnd);

    // Ensure there is a space after the closing tag so the next typed word is cleanly separated
    const needsSpaceAfter =
      hasTrailingSpace ||
      suffixBlock.length === 0 ||
      (!suffixBlock.startsWith(' ') && !suffixBlock.startsWith('\n'));

    const spaceStr = needsSpaceAfter ? ' ' : '';
    const formattedBlock = `${prefix}${cleanInner}${suffix}${spaceStr}`;
    const newContent = prefixBlock + formattedBlock + suffixBlock;
    const newCursor = prefixBlock.length + formattedBlock.length;

    return {
      newContent,
      selectionStart: newCursor,
      selectionEnd: newCursor,
    };
  }

  // Case 2E: Cursor is outside any active format.
  // Start formatting! Insert prefix + suffix with cursor in between: e.g. **|**
  // If the preceding character is an alphanumeric character, insert a leading space for clean markdown
  const charBefore = before.slice(-1);
  const needsLeadingSpace = charBefore !== '' && !/\s/.test(charBefore);
  const leadingSpace = needsLeadingSpace ? ' ' : '';

  const insert = `${leadingSpace}${prefix}${suffix}`;
  const newContent = before + insert + after;
  const newCursor = start + leadingSpace.length + prefix.length;

  return {
    newContent,
    selectionStart: newCursor,
    selectionEnd: newCursor,
  };
}

export function applyHeading(
  content: string,
  start: number,
  end: number,
  prefix: string
): FormattingResult {
  // Case 1: Specific text is selected (start < end)
  if (start < end) {
    const selected = content.substring(start, end);
    const before = content.substring(0, start);
    const after = content.substring(end);

    // Clean any existing header prefixes from selected text
    const cleanSelected = selected.replace(/^#+\s*/, '');
    const isAlreadyThisPrefix = selected.startsWith(prefix);

    if (isAlreadyThisPrefix) {
      // Toggle off: remove prefix from selection
      const newContent = before + cleanSelected + after;
      return {
        newContent,
        selectionStart: start,
        selectionEnd: start + cleanSelected.length,
      };
    }

    // Ensure heading starts on its own line if preceded by non-newline characters
    const needsLeadingNewline = before.length > 0 && !before.endsWith('\n');
    const leadingBreaks = needsLeadingNewline ? (before.endsWith('\n\n') ? '' : '\n\n') : '';

    // Ensure heading ends on its own line if followed by non-newline characters
    const needsTrailingNewline = after.length > 0 && !after.startsWith('\n');
    const trailingBreaks = needsTrailingNewline ? (after.startsWith('\n\n') ? '' : '\n\n') : '';

    const headingBlock = `${leadingBreaks}${prefix}${cleanSelected}${trailingBreaks}`;
    const newContent = before + headingBlock + after;
    const newStart = before.length + leadingBreaks.length;
    const newEnd = newStart + prefix.length + cleanSelected.length;

    return {
      newContent,
      selectionStart: newStart,
      selectionEnd: newEnd,
    };
  }

  // Case 2: Cursor position (no text selected: start === end)
  const lineStart = content.lastIndexOf('\n', start - 1) + 1;
  const lineEnd = content.indexOf('\n', start);
  const actualLineEnd = lineEnd === -1 ? content.length : lineEnd;
  const currentLine = content.substring(lineStart, actualLineEnd);

  const cleanLine = currentLine.replace(/^#+\s*/, '');
  const isAlreadyThisPrefix = currentLine.startsWith(prefix);

  // If the line already has this heading prefix, UNSELECT it back to normal text.
  // Otherwise, switch/apply this heading prefix to the current line directly.
  const newLine = isAlreadyThisPrefix ? cleanLine : `${prefix}${cleanLine}`;
  const diff = newLine.length - currentLine.length;

  const newContent =
    content.substring(0, lineStart) + newLine + content.substring(actualLineEnd);

  const newCursor = Math.max(lineStart, start + diff);
  return {
    newContent,
    selectionStart: newCursor,
    selectionEnd: newCursor,
  };
}

export function applyColor(
  content: string,
  start: number,
  end: number,
  colorHex?: string
): FormattingResult {
  const isReset = !colorHex || colorHex === 'default';

  // Case 1: Text is selected (start < end)
  if (start < end) {
    const selected = content.substring(start, end);
    const before = content.substring(0, start);
    const after = content.substring(end);

    // Strip any existing color span tags from inside the selection
    const cleanSelected = selected
      .replace(/<span\s+style="color:[^"]*">/gi, '')
      .replace(/<\/span>/gi, '');

    if (isReset) {
      // Check if immediate boundaries before and after are color tags
      const beforeSpanMatch = before.match(/<span\s+style="color:[^"]*">$/i);
      if (beforeSpanMatch && after.startsWith('</span>')) {
        const unwrapBefore = before.substring(0, before.length - beforeSpanMatch[0].length);
        const unwrapAfter = after.substring(7); // '</span>'.length
        return {
          newContent: unwrapBefore + cleanSelected + unwrapAfter,
          selectionStart: unwrapBefore.length,
          selectionEnd: unwrapBefore.length + cleanSelected.length,
        };
      }
      return {
        newContent: before + cleanSelected + after,
        selectionStart: start,
        selectionEnd: start + cleanSelected.length,
      };
    }

    // Check if immediate boundaries before and after are already a color span:
    const beforeSpanMatch = before.match(/<span\s+style="color:[^"]*">$/i);
    if (beforeSpanMatch && after.startsWith('</span>')) {
      const newBefore =
        before.substring(0, before.length - beforeSpanMatch[0].length) +
        `<span style="color: ${colorHex}">`;
      return {
        newContent: newBefore + cleanSelected + after,
        selectionStart: newBefore.length,
        selectionEnd: newBefore.length + cleanSelected.length,
      };
    }

    // Wrap the clean selected text with color span
    const wrapped = `<span style="color: ${colorHex}">${cleanSelected}</span>`;
    return {
      newContent: before + wrapped + after,
      selectionStart: start,
      selectionEnd: start + wrapped.length,
    };
  }

  // Case 2: Cursor position (no text selected: start === end)
  const lineStart = content.lastIndexOf('\n', start - 1) + 1;
  const lineEnd = content.indexOf('\n', start);
  const actualLineEnd = lineEnd === -1 ? content.length : lineEnd;
  const line = content.substring(lineStart, actualLineEnd);
  const posInLine = start - lineStart;

  // Search if cursor is inside an existing <span style="color: ..."> ... </span> on this line
  const spanRegex = /<span\s+style="color:\s*([^;"]+)[^"]*">([\s\S]*?)<\/span>/gi;
  let match: RegExpExecArray | null;
  while ((match = spanRegex.exec(line)) !== null) {
    const spanStartInLine = match.index;
    const spanEndInLine = match.index + match[0].length;

    if (posInLine >= spanStartInLine && posInLine <= spanEndInLine) {
      const absSpanStart = lineStart + spanStartInLine;
      const absSpanEnd = lineStart + spanEndInLine;
      const innerText = match[2];

      if (isReset || match[1].toLowerCase() === colorHex.toLowerCase()) {
        // Toggle off or reset: remove the span wrapper
        const newContent =
          content.substring(0, absSpanStart) + innerText + content.substring(absSpanEnd);
        const newCursor = Math.max(absSpanStart, Math.min(absSpanStart + innerText.length, start));
        return {
          newContent,
          selectionStart: newCursor,
          selectionEnd: newCursor,
        };
      }

      // Update color in existing span
      const updatedSpan = `<span style="color: ${colorHex}">${innerText}</span>`;
      const newContent =
        content.substring(0, absSpanStart) + updatedSpan + content.substring(absSpanEnd);
      return {
        newContent,
        selectionStart: start,
        selectionEnd: start,
      };
    }
  }

  if (isReset) {
    return { newContent: content, selectionStart: start, selectionEnd: end };
  }

  // Insert a fresh color tag with cursor inside
  const prefix = `<span style="color: ${colorHex}">`;
  const suffix = '</span>';
  const insert = `${prefix}${suffix}`;
  const newContent = content.substring(0, start) + insert + content.substring(start);
  const newCursor = start + prefix.length;

  return {
    newContent,
    selectionStart: newCursor,
    selectionEnd: newCursor,
  };
}

function removeLinePrefixes(
  content: string,
  start: number,
  end: number
): FormattingResult {
  const lineStart = content.lastIndexOf('\n', start - 1) + 1;
  const lineEnd = content.indexOf('\n', end);
  const actualLineEnd = lineEnd === -1 ? content.length : lineEnd;
  const line = content.substring(lineStart, actualLineEnd);

  const cleanLine = line
    .replace(/^#+\s*/, '')
    .replace(/^[-*+]\s*/, '')
    .replace(/^>\s*/, '')
    .replace(/^- \[[ x]\]\s*/, '')
    .replace(/^\d+\.\s*/, '');

  const diff = cleanLine.length - line.length;
  const newContent =
    content.substring(0, lineStart) + cleanLine + content.substring(actualLineEnd);

  return {
    newContent,
    selectionStart: Math.max(lineStart, start + diff),
    selectionEnd: Math.max(lineStart, end + diff),
  };
}

function toggleMultiLinePrefix(
  content: string,
  start: number,
  end: number,
  prefix: string
): FormattingResult {
  const lineStart = content.lastIndexOf('\n', start - 1) + 1;
  const lineEnd = content.indexOf('\n', end);
  const actualLineEnd = lineEnd === -1 ? content.length : lineEnd;
  const targetBlock = content.substring(lineStart, actualLineEnd);

  const lines = targetBlock.split('\n');
  const allHavePrefix = lines.every((l) => l.startsWith(prefix));

  const newLines = lines.map((l) => {
    if (allHavePrefix) {
      return l.substring(prefix.length);
    }
    // Clean other prefixes first
    const cleaned = l.replace(/^[-*+]\s*/, '').replace(/^- \[[ x]\]\s*/, '');
    return `${prefix}${cleaned}`;
  });

  const joined = newLines.join('\n');
  const diff = joined.length - targetBlock.length;

  const newContent =
    content.substring(0, lineStart) + joined + content.substring(actualLineEnd);

  return {
    newContent,
    selectionStart: lineStart,
    selectionEnd: lineStart + joined.length,
  };
}

function toggleNumberList(
  content: string,
  start: number,
  end: number
): FormattingResult {
  const lineStart = content.lastIndexOf('\n', start - 1) + 1;
  const lineEnd = content.indexOf('\n', end);
  const actualLineEnd = lineEnd === -1 ? content.length : lineEnd;
  const targetBlock = content.substring(lineStart, actualLineEnd);

  const lines = targetBlock.split('\n');
  const allNumbered = lines.every((l) => /^\d+\.\s/.test(l));

  const newLines = lines.map((l, index) => {
    if (allNumbered) {
      return l.replace(/^\d+\.\s*/, '');
    }
    const cleaned = l.replace(/^[-*+]\s*/, '').replace(/^- \[[ x]\]\s*/, '').replace(/^\d+\.\s*/, '');
    return `${index + 1}. ${cleaned}`;
  });

  const joined = newLines.join('\n');
  const newContent =
    content.substring(0, lineStart) + joined + content.substring(actualLineEnd);

  return {
    newContent,
    selectionStart: lineStart,
    selectionEnd: lineStart + joined.length,
  };
}

/**
 * Inserts or toggles markdown task checkbox formatting: - [ ]
 */
export function applyChecklist(
  content: string,
  start: number,
  end: number
): FormattingResult {
  const lineStart = content.lastIndexOf('\n', start - 1) + 1;
  const lineEnd = content.indexOf('\n', end);
  const actualLineEnd = lineEnd === -1 ? content.length : lineEnd;
  const targetBlock = content.substring(lineStart, actualLineEnd);

  // If start === end on an empty line, insert "- [ ] " and place cursor at end ready to type
  if (start === end && targetBlock.trim().length === 0) {
    const insert = '- [ ] ';
    const newContent = content.substring(0, start) + insert + content.substring(start);
    const newCursor = start + insert.length;
    return {
      newContent,
      selectionStart: newCursor,
      selectionEnd: newCursor,
    };
  }

  const lines = targetBlock.split('\n');
  const taskRegex = /^(\s*[-*+]\s+\[(?: |x|X)\]\s*)/;
  const allAreTasks = lines.every((l) => taskRegex.test(l));

  if (allAreTasks) {
    // Toggle off: remove checklist prefix from each line
    const newLines = lines.map((l) => l.replace(taskRegex, ''));
    const joined = newLines.join('\n');
    const newContent =
      content.substring(0, lineStart) + joined + content.substring(actualLineEnd);
    return {
      newContent,
      selectionStart: lineStart,
      selectionEnd: lineStart + joined.length,
    };
  }

  // Toggle on: add - [ ] prefix to each line
  const newLines = lines.map((l) => {
    const cleaned = l
      .replace(taskRegex, '')
      .replace(/^(\s*[-*+]\s+)/, '')
      .replace(/^(\s*\d+\.\s+)/, '');
    return `- [ ] ${cleaned}`;
  });

  const joined = newLines.join('\n');
  const newContent =
    content.substring(0, lineStart) + joined + content.substring(actualLineEnd);

  // If single line with cursor at end
  if (start === end) {
    const newCursor = lineStart + joined.length;
    return {
      newContent,
      selectionStart: newCursor,
      selectionEnd: newCursor,
    };
  }

  return {
    newContent,
    selectionStart: lineStart,
    selectionEnd: lineStart + joined.length,
  };
}

/**
 * Toggles a checkbox in markdown text: [ ] <-> [x]
 * Uses exact 1-based source line number (with small ±2 search fallback and optional text match)
 * so clicking any checkbox always toggles that exact task line.
 */
export function toggleTaskInContent(
  content: string,
  lineNumberOrIndex: number,
  taskText?: string
): string {
  if (!content) return '';
  const hasCRLF = content.includes('\r\n');
  const eol = hasCRLF ? '\r\n' : '\n';
  const lines = content.split(/\r?\n/);
  const taskRegex = /^(\s*[-*+]\s+\[)( |x|X)(\])(.*)$/;

  const toggleLine = (line: string): string =>
    line.replace(taskRegex, (_, prefix, state, suffix, rest) => {
      const isCurrentlyChecked = state.toLowerCase() === 'x';
      return `${prefix}${isCurrentlyChecked ? ' ' : 'x'}${suffix}${rest}`;
    });

  const cleanTargetText = taskText ? taskText.trim().toLowerCase() : '';

  const textMatches = (line: string): boolean => {
    if (!cleanTargetText) return true;
    const lineRest = line.replace(taskRegex, '$4').trim().toLowerCase();
    return (
      lineRest === cleanTargetText ||
      lineRest.includes(cleanTargetText) ||
      cleanTargetText.includes(lineRest)
    );
  };

  if (lineNumberOrIndex >= 1 && lineNumberOrIndex <= lines.length) {
    const targetIdx = lineNumberOrIndex - 1;
    if (taskRegex.test(lines[targetIdx]) && textMatches(lines[targetIdx])) {
      lines[targetIdx] = toggleLine(lines[targetIdx]);
      return lines.join(eol);
    }

    for (let offset = -2; offset <= 2; offset++) {
      if (offset === 0) continue;
      const idx = targetIdx + offset;
      if (idx >= 0 && idx < lines.length && taskRegex.test(lines[idx]) && textMatches(lines[idx])) {
        lines[idx] = toggleLine(lines[idx]);
        return lines.join(eol);
      }
    }

    // If line is a task even without fuzzy text match (e.g., inline markdown markers), still toggle exact line
    if (taskRegex.test(lines[targetIdx])) {
      lines[targetIdx] = toggleLine(lines[targetIdx]);
      return lines.join(eol);
    }
  }

  // Fallback by matching task text globally
  if (cleanTargetText) {
    for (let i = 0; i < lines.length; i++) {
      if (taskRegex.test(lines[i]) && textMatches(lines[i])) {
        lines[i] = toggleLine(lines[i]);
        return lines.join(eol);
      }
    }
  }

  return content;
}

/**
 * Returns clean plain text snippet for list cards, removing markdown/html markup
 */
export function getPlainTextSnippet(markdown: string): string {
  if (!markdown) return '';
  return markdown
    .replace(/^#+\s+/gm, '')
    .replace(/^[-*+]\s+/gm, '')
    .replace(/^- \[[ x]\]\s+/gm, '')
    .replace(/^\d+\.\s+/gm, '')
    .replace(/^>\s+/gm, '')
    .replace(/```[\s\S]*?```/g, ' [Code] ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_~]/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
