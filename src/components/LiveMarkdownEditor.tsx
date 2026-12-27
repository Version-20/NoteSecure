import React, {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  forwardRef,
  useCallback,
} from 'react';
import { ActiveFormats } from '../utils/textFormatting';
import {
  createBlockElement,
  createTaskElement,
  normalizeColorToHex,
  renderMarkdownIntoEditor,
  serializeEditorToMarkdown,
  syncTaskCheckboxVisual,
} from '../utils/markdownDom';
import { triggerHaptic } from '../utils/crypto';
import { FontFamily, FontSize } from './TextFormattingToolbar';

export interface LiveMarkdownEditorHandle {
  applyFormat: (
    formatType: string,
    extra?: { color?: string; highlightClass?: string; url?: string }
  ) => void;
  focus: () => void;
}

interface LiveMarkdownEditorProps {
  value: string;
  onChange: (nextMarkdown: string) => void;
  onActiveFormatsChange?: (formats: ActiveFormats) => void;
  fontFamily: FontFamily;
  fontSize: FontSize;
  placeholder?: string;
  className?: string;
}

const EMPTY_FORMATS: ActiveFormats = {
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

function getEditableTarget(block: HTMLElement): HTMLElement {
  if (block.getAttribute('data-task') === 'true') {
    return (block.querySelector('.live-task-text') as HTMLElement) || block;
  }
  return block;
}

function getDirectBlock(root: HTMLElement, node: Node | null): HTMLElement | null {
  let curr: Node | null = node;
  while (curr && curr !== root) {
    if (curr.parentNode === root && curr.nodeType === Node.ELEMENT_NODE) {
      return curr as HTMLElement;
    }
    curr = curr.parentNode;
  }
  return null;
}

function getTextOffsetWithin(container: Node, targetNode: Node, targetOffset: number): number {
  let total = 0;
  const walker = document.createTreeWalker(
    container,
    NodeFilter.SHOW_TEXT,
    {
      acceptNode: (n) => {
        const parent = n.parentElement;
        if (parent && parent.closest('[contenteditable="false"]')) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    }
  );

  if (targetNode.nodeType === Node.ELEMENT_NODE) {
    const refRange = document.createRange();
    refRange.setStart(container, 0);
    refRange.setEnd(targetNode, targetOffset);
    return refRange.toString().length;
  }

  let current = walker.nextNode();
  while (current) {
    if (current === targetNode) {
      return total + targetOffset;
    }
    total += current.nodeValue?.length || 0;
    current = walker.nextNode();
  }
  return total;
}

function setCaretAtOffset(container: HTMLElement, charOffset: number): void {
  const sel = window.getSelection();
  if (!sel) return;

  const walker = document.createTreeWalker(
    container,
    NodeFilter.SHOW_TEXT,
    {
      acceptNode: (n) => {
        const parent = n.parentElement;
        if (parent && parent.closest('[contenteditable="false"]')) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    }
  );

  let remaining = Math.max(0, charOffset);
  let node = walker.nextNode();
  let lastTextNode: Node | null = null;

  while (node) {
    lastTextNode = node;
    const len = node.nodeValue?.length || 0;
    if (remaining <= len) {
      const range = document.createRange();
      range.setStart(node, remaining);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      return;
    }
    remaining -= len;
    node = walker.nextNode();
  }

  const range = document.createRange();
  if (lastTextNode) {
    range.setStart(lastTextNode, lastTextNode.nodeValue?.length || 0);
    range.collapse(true);
  } else {
    range.setStart(container, 0);
    range.collapse(true);
  }
  sel.removeAllRanges();
  sel.addRange(range);
}

function restoreSelectionAcrossOffsets(
  startContainer: HTMLElement,
  startOffset: number,
  endContainer: HTMLElement,
  endOffset: number
): void {
  const sel = window.getSelection();
  if (!sel) return;

  const resolvePos = (root: HTMLElement, offset: number): { node: Node; offset: number } => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => {
        const parent = n.parentElement;
        if (parent && parent.closest('[contenteditable="false"]')) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    let remaining = Math.max(0, offset);
    let node = walker.nextNode();
    let last: Node | null = null;
    while (node) {
      last = node;
      const len = node.nodeValue?.length || 0;
      if (remaining <= len) {
        return { node, offset: remaining };
      }
      remaining -= len;
      node = walker.nextNode();
    }
    if (last) {
      return { node: last, offset: last.nodeValue?.length || 0 };
    }
    return { node: root, offset: 0 };
  };

  const s = resolvePos(startContainer, startOffset);
  const e = resolvePos(endContainer, endOffset);
  const range = document.createRange();
  range.setStart(s.node, s.offset);
  range.setEnd(e.node, e.offset);
  sel.removeAllRanges();
  sel.addRange(range);
}

function isBlockEmpty(block: HTMLElement): boolean {
  const target = getEditableTarget(block);
  const text = (target.textContent || '').replace(/\u200B/g, '');
  return text.length === 0;
}

function ensureNonEmptyBreak(el: HTMLElement): void {
  const hasVisibleContent =
    ((el.textContent || '').replace(/\u200B/g, '').length > 0) ||
    Boolean(el.querySelector('br, img'));
  if (!hasVisibleContent) {
    el.appendChild(document.createElement('br'));
  }
}

function moveChildrenTo(source: HTMLElement, dest: HTMLElement): void {
  while (source.firstChild) {
    dest.appendChild(source.firstChild);
  }
  ensureNonEmptyBreak(dest);
}

export const LiveMarkdownEditor = forwardRef<LiveMarkdownEditorHandle, LiveMarkdownEditorProps>(
  (
    {
      value,
      onChange,
      onActiveFormatsChange,
      fontFamily,
      fontSize,
      placeholder = 'Start typing or click H1–H3, Bold, Color, Checkbox above...',
      className = '',
    },
    ref
  ) => {
    const editorRef = useRef<HTMLDivElement>(null);
    const lastSerializedRef = useRef<string | null>(null);
    const lastRangeRef = useRef<Range | null>(null);
    const [isEmpty, setIsEmpty] = useState<boolean>(!value || value.length === 0);

    const fontClass =
      fontFamily === 'serif' ? 'font-serif' : fontFamily === 'mono' ? 'font-mono' : 'font-sans';
    const sizeClass =
      fontSize === 'sm' ? 'text-xs' : fontSize === 'lg' ? 'text-base' : 'text-sm';

    // Ensure semantic HTML tags are used for execCommand where supported
    useEffect(() => {
      try {
        document.execCommand('styleWithCSS', false, 'false');
      } catch {
        // Ignore unsupported browsers
      }
    }, []);

    // Populate DOM ONLY when value changes externally (note load, unlock, split preview toggle)
    useEffect(() => {
      const editor = editorRef.current;
      if (!editor) return;
      if (lastSerializedRef.current === value) return;

      renderMarkdownIntoEditor(editor, value);
      lastSerializedRef.current = value;
      setIsEmpty(!value || value.length === 0);
    }, [value]);

    const computeAndEmitFormats = useCallback(() => {
      const editor = editorRef.current;
      if (!editor || !onActiveFormatsChange) return;

      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || !editor.contains(sel.anchorNode)) {
        return;
      }

      const range = sel.getRangeAt(0);
      lastRangeRef.current = range.cloneRange();

      const block = getDirectBlock(editor, sel.anchorNode);
      const tag = block?.tagName.toLowerCase();
      const isTask = block?.getAttribute('data-task') === 'true';

      let color: string | null = null;
      let curr: Node | null = sel.anchorNode;
      while (curr && curr !== editor) {
        if (curr.nodeType === Node.ELEMENT_NODE) {
          const el = curr as HTMLElement;
          if (el.tagName.toLowerCase() === 'font' && el.getAttribute('color')) {
            color = normalizeColorToHex(el.getAttribute('color'));
            break;
          }
          if (el.tagName.toLowerCase() === 'span' && el.style?.color) {
            color = normalizeColorToHex(el.style.color);
            break;
          }
        }
        curr = curr.parentNode;
      }

      let bold = false;
      let italic = false;
      let underline = false;
      let strikethrough = false;
      try {
        bold = document.queryCommandState('bold');
        italic = document.queryCommandState('italic');
        underline = document.queryCommandState('underline');
        strikethrough = document.queryCommandState('strikeThrough');
      } catch {
        // Fallback if queryCommandState unavailable
      }

      // Headings are bold visually, don't light up Bold button unless explicitly wrapped in <strong>/<b>
      if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
        let insideStrong = false;
        let checkNode: Node | null = sel.anchorNode;
        while (checkNode && checkNode !== block) {
          const t = checkNode.nodeType === Node.ELEMENT_NODE ? (checkNode as HTMLElement).tagName.toLowerCase() : '';
          if (t === 'strong' || t === 'b') {
            insideStrong = true;
            break;
          }
          checkNode = checkNode.parentNode;
        }
        bold = insideStrong;
      }

      onActiveFormatsChange({
        bold,
        italic,
        underline,
        strikethrough,
        code: Boolean(
          sel.anchorNode?.parentElement?.closest('code') &&
            !sel.anchorNode?.parentElement?.closest('pre')
        ),
        h1: tag === 'h1',
        h2: tag === 'h2',
        h3: tag === 'h3',
        bullet: Boolean(sel.anchorNode?.parentElement?.closest('ul')),
        number: Boolean(sel.anchorNode?.parentElement?.closest('ol')),
        checklist: isTask,
        quote: tag === 'blockquote',
        color,
      });
    }, [onActiveFormatsChange]);

    // Listen to global selectionchange so toolbar highlights always track cursor immediately
    useEffect(() => {
      const handleSelectionChange = () => {
        const editor = editorRef.current;
        if (!editor) return;
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0 && editor.contains(sel.anchorNode)) {
          computeAndEmitFormats();
        }
      };
      document.addEventListener('selectionchange', handleSelectionChange);
      return () => document.removeEventListener('selectionchange', handleSelectionChange);
    }, [computeAndEmitFormats]);

    const emitChange = useCallback(() => {
      const editor = editorRef.current;
      if (!editor) return;

      // Guarantee the editor always has at least one editable block
      if (editor.childNodes.length === 0) {
        const p = createBlockElement('p');
        p.appendChild(document.createElement('br'));
        editor.appendChild(p);
        setCaretAtOffset(p, 0);
      }

      const md = serializeEditorToMarkdown(editor);
      lastSerializedRef.current = md;
      setIsEmpty(md.length === 0);
      onChange(md);
    }, [onChange]);

    // Convert any direct block (or list item) cleanly to a target block type
    const convertBlock = (
      editor: HTMLElement,
      block: HTMLElement,
      target: 'h1' | 'h2' | 'h3' | 'h4' | 'p' | 'blockquote' | 'task'
    ): HTMLElement => {
      const sourceEditable = getEditableTarget(block);

      if (target === 'task') {
        if (block.getAttribute('data-task') === 'true') return block;
        const taskEl = createTaskElement(false);
        const textSpan = taskEl.querySelector('.live-task-text') as HTMLElement;
        while (textSpan.firstChild) textSpan.removeChild(textSpan.firstChild);
        moveChildrenTo(sourceEditable, textSpan);
        editor.replaceChild(taskEl, block);
        return taskEl;
      }

      const currentTag = block.tagName.toLowerCase();
      if (currentTag === target && block.getAttribute('data-task') !== 'true') {
        return block;
      }

      const newBlock = createBlockElement(target);
      moveChildrenTo(sourceEditable, newBlock);
      editor.replaceChild(newBlock, block);
      return newBlock;
    };

    // Unwrap list items covered by a selection when applying heading / task
    const getSelectedBlocks = (editor: HTMLElement, range: Range): HTMLElement[] => {
      const blocks: HTMLElement[] = [];

      const expandListItem = (el: HTMLElement): HTMLElement => {
        const li = el.closest('li');
        if (li && (li.parentElement?.tagName === 'UL' || li.parentElement?.tagName === 'OL')) {
          const list = li.parentElement;
          const wrapper = createBlockElement('p');
          moveChildrenTo(li, wrapper);
          if (list.children.length === 1) {
            editor.replaceChild(wrapper, list);
          } else {
            // Split list into before / wrapper / after
            const afterItems: HTMLElement[] = [];
            let passed = false;
            Array.from(list.children).forEach((child) => {
              if (child === li) {
                passed = true;
                return;
              }
              if (passed) afterItems.push(child as HTMLElement);
            });
            li.remove();
            if (list.children.length === 0) {
              editor.replaceChild(wrapper, list);
            } else {
              list.after(wrapper);
              if (afterItems.length > 0) {
                const newList = document.createElement(list.tagName.toLowerCase());
                newList.className = list.className;
                afterItems.forEach((item) => newList.appendChild(item));
                wrapper.after(newList);
              }
            }
          }
          return wrapper;
        }
        return el;
      };

      const startBlock = getDirectBlock(editor, range.startContainer);
      const endBlock = getDirectBlock(editor, range.endContainer);

      if (!startBlock) {
        const p = createBlockElement('p');
        p.appendChild(document.createElement('br'));
        editor.appendChild(p);
        return [p];
      }

      if (startBlock.tagName === 'UL' || startBlock.tagName === 'OL') {
        const startLi = (range.startContainer.nodeType === Node.ELEMENT_NODE
          ? (range.startContainer as HTMLElement)
          : range.startContainer.parentElement
        )?.closest('li');
        if (startLi) {
          return [expandListItem(startLi as HTMLElement)];
        }
      }

      if (!endBlock || startBlock === endBlock) {
        return [startBlock];
      }

      let inRange = false;
      Array.from(editor.children).forEach((child) => {
        if (child === startBlock) inRange = true;
        if (inRange) blocks.push(child as HTMLElement);
        if (child === endBlock) inRange = false;
      });
      return blocks.length > 0 ? blocks : [startBlock];
    };

    const ensureFocusAndRange = useCallback((): { editor: HTMLElement; sel: Selection; range: Range } | null => {
      const editor = editorRef.current;
      if (!editor) return null;

      editor.focus();
      const sel = window.getSelection();
      if (!sel) return null;

      if (sel.rangeCount === 0 || !editor.contains(sel.anchorNode)) {
        if (lastRangeRef.current && editor.contains(lastRangeRef.current.startContainer)) {
          sel.removeAllRanges();
          sel.addRange(lastRangeRef.current.cloneRange());
        } else {
          // Place caret at end of last block
          const lastBlock = (editor.lastElementChild as HTMLElement) || editor;
          const target = lastBlock !== editor ? getEditableTarget(lastBlock) : editor;
          const len = (target.textContent || '').replace(/\u200B/g, '').length;
          setCaretAtOffset(target, len);
        }
      }

      if (sel.rangeCount === 0) return null;
      return { editor, sel, range: sel.getRangeAt(0) };
    }, []);

    const applyHeadingToggle = useCallback(
      (level: 'h1' | 'h2' | 'h3') => {
        const ctx = ensureFocusAndRange();
        if (!ctx) return;
        const { editor, range } = ctx;

        // Capture offsets relative to start/end editable blocks BEFORE modifying DOM
        const startBlockOrig = getDirectBlock(editor, range.startContainer);
        const endBlockOrig = getDirectBlock(editor, range.endContainer);
        const startEditableOrig = startBlockOrig ? getEditableTarget(startBlockOrig) : editor;
        const endEditableOrig = endBlockOrig ? getEditableTarget(endBlockOrig) : editor;

        const savedStartOffset = getTextOffsetWithin(
          startEditableOrig,
          range.startContainer,
          range.startOffset
        );
        const savedEndOffset = getTextOffsetWithin(
          endEditableOrig,
          range.endContainer,
          range.endOffset
        );

        const blocks = getSelectedBlocks(editor, range).filter(
          (b) => b.tagName !== 'HR' && b.tagName !== 'PRE'
        );
        if (blocks.length === 0) return;

        // If ALL selected blocks already match this heading level, UNSELECT them back to normal paragraph!
        const allAlreadyTarget = blocks.every(
          (b) => b.tagName.toLowerCase() === level && b.getAttribute('data-task') !== 'true'
        );
        const targetType: 'h1' | 'h2' | 'h3' | 'p' = allAlreadyTarget ? 'p' : level;

        const converted = blocks.map((b) => convertBlock(editor, b, targetType));
        const firstTarget = getEditableTarget(converted[0]);
        const lastTarget = getEditableTarget(converted[converted.length - 1]);

        restoreSelectionAcrossOffsets(firstTarget, savedStartOffset, lastTarget, savedEndOffset);
        emitChange();
        computeAndEmitFormats();
      },
      [computeAndEmitFormats, emitChange, ensureFocusAndRange]
    );

    const applyChecklistToggle = useCallback(() => {
      const ctx = ensureFocusAndRange();
      if (!ctx) return;
      const { editor, range } = ctx;

      const startBlockOrig = getDirectBlock(editor, range.startContainer);
      const endBlockOrig = getDirectBlock(editor, range.endContainer);
      const startEditableOrig = startBlockOrig ? getEditableTarget(startBlockOrig) : editor;
      const endEditableOrig = endBlockOrig ? getEditableTarget(endBlockOrig) : editor;
      const savedStart = getTextOffsetWithin(startEditableOrig, range.startContainer, range.startOffset);
      const savedEnd = getTextOffsetWithin(endEditableOrig, range.endContainer, range.endOffset);

      const blocks = getSelectedBlocks(editor, range).filter(
        (b) => b.tagName !== 'HR' && b.tagName !== 'PRE'
      );
      if (blocks.length === 0) return;

      const allTasks = blocks.every((b) => b.getAttribute('data-task') === 'true');
      const targetType: 'task' | 'p' = allTasks ? 'p' : 'task';

      const converted = blocks.map((b) => convertBlock(editor, b, targetType));
      const firstTarget = getEditableTarget(converted[0]);
      const lastTarget = getEditableTarget(converted[converted.length - 1]);

      restoreSelectionAcrossOffsets(firstTarget, savedStart, lastTarget, savedEnd);
      emitChange();
      computeAndEmitFormats();
    }, [computeAndEmitFormats, emitChange, ensureFocusAndRange]);

    const applyColorFormat = useCallback(
      (colorHex?: string) => {
        const ctx = ensureFocusAndRange();
        if (!ctx) return;
        const { editor, sel, range } = ctx;

        const isReset = !colorHex || colorHex === 'default';

        // Helper to unwrap closest color span/font around caret when resetting or toggling off
        const findColorAncestor = (node: Node | null): HTMLElement | null => {
          let curr: Node | null = node;
          while (curr && curr !== editor) {
            if (curr.nodeType === Node.ELEMENT_NODE) {
              const el = curr as HTMLElement;
              const tag = el.tagName.toLowerCase();
              if (tag === 'font' && el.getAttribute('color')) return el;
              if (tag === 'span' && el.style?.color) return el;
            }
            curr = curr.parentNode;
          }
          return null;
        };

        const unwrapColorEl = (el: HTMLElement) => {
          const parent = el.parentNode;
          if (!parent) return;
          while (el.firstChild) {
            parent.insertBefore(el.firstChild, el);
          }
          parent.removeChild(el);
        };

        if (isReset) {
          if (!range.collapsed) {
            // Strip ONLY color formatting inside the selection while preserving bold/italic/underline/strikethrough
            const ancestor = findColorAncestor(range.commonAncestorContainer);
            if (ancestor) {
              unwrapColorEl(ancestor);
            }
            const innerColored = editor.querySelectorAll('font[color], span[style*="color"]');
            innerColored.forEach((node) => {
              if (range.intersectsNode(node)) {
                const el = node as HTMLElement;
                if (el.tagName.toLowerCase() === 'font') {
                  unwrapColorEl(el);
                } else {
                  el.style.color = '';
                  if (!el.getAttribute('style')?.trim() && el.attributes.length === 1) {
                    unwrapColorEl(el);
                  }
                }
              }
            });
          } else {
            const ancestor = findColorAncestor(sel.anchorNode);
            if (ancestor) {
              // Step out of color span so next typed characters return to default color
              const zwsp = document.createTextNode('\u200B');
              ancestor.after(zwsp);
              const nextRange = document.createRange();
              nextRange.setStart(zwsp, 1);
              nextRange.collapse(true);
              sel.removeAllRanges();
              sel.addRange(nextRange);
            }
          }
          emitChange();
          computeAndEmitFormats();
          return;
        }

        if (!range.collapsed) {
          document.execCommand('foreColor', false, colorHex);
          emitChange();
          computeAndEmitFormats();
          return;
        }

        // Collapsed caret: toggle off if clicking the same active color
        const currentAncestor = findColorAncestor(sel.anchorNode);
        const currentColor =
          currentAncestor?.tagName.toLowerCase() === 'font'
            ? normalizeColorToHex(currentAncestor.getAttribute('color'))
            : normalizeColorToHex(currentAncestor?.style?.color);

        if (currentAncestor && currentColor === normalizeColorToHex(colorHex)) {
          const zwsp = document.createTextNode('\u200B');
          currentAncestor.after(zwsp);
          const nextRange = document.createRange();
          nextRange.setStart(zwsp, 1);
          nextRange.collapse(true);
          sel.removeAllRanges();
          sel.addRange(nextRange);
          emitChange();
          computeAndEmitFormats();
          return;
        }

        // Insert a live colored span with ZWSP so next typed letter appears in that color immediately
        const span = document.createElement('span');
        span.style.color = colorHex;
        const zwsp = document.createTextNode('\u200B');
        span.appendChild(zwsp);
        range.insertNode(span);
        const nextRange = document.createRange();
        nextRange.setStart(zwsp, 1);
        nextRange.collapse(true);
        sel.removeAllRanges();
        sel.addRange(nextRange);

        emitChange();
        computeAndEmitFormats();
      },
      [computeAndEmitFormats, emitChange, ensureFocusAndRange]
    );

    const applyFormat = useCallback(
      (
        formatType: string,
        extra?: { color?: string; highlightClass?: string; url?: string }
      ) => {
        if (formatType === 'h1' || formatType === 'h2' || formatType === 'h3') {
          applyHeadingToggle(formatType);
          return;
        }
        if (formatType === 'checklist') {
          applyChecklistToggle();
          return;
        }
        if (formatType === 'color') {
          applyColorFormat(extra?.color);
          return;
        }
        if (formatType === 'paragraph') {
          const ctx = ensureFocusAndRange();
          if (!ctx) return;
          const blocks = getSelectedBlocks(ctx.editor, ctx.range);
          const converted = blocks.map((b) => convertBlock(ctx.editor, b, 'p'));
          setCaretAtOffset(converted[0], 0);
          emitChange();
          computeAndEmitFormats();
          return;
        }

        const ctx = ensureFocusAndRange();
        if (!ctx) return;

        switch (formatType) {
          case 'bold':
            document.execCommand('bold', false);
            break;
          case 'italic':
            document.execCommand('italic', false);
            break;
          case 'underline':
            document.execCommand('underline', false);
            break;
          case 'strikethrough':
            document.execCommand('strikeThrough', false);
            break;
          default:
            break;
        }

        emitChange();
        computeAndEmitFormats();
      },
      [
        applyChecklistToggle,
        applyColorFormat,
        applyHeadingToggle,
        computeAndEmitFormats,
        emitChange,
        ensureFocusAndRange,
      ]
    );

    useImperativeHandle(
      ref,
      () => ({
        applyFormat,
        focus: () => editorRef.current?.focus(),
      }),
      [applyFormat]
    );

    // Handle clicking a task checkbox directly on the DOM row (ZERO index mismatch!)
    const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement;
      const checkboxBtn = target.closest('.live-task-checkbox') as HTMLButtonElement | null;
      if (checkboxBtn) {
        e.preventDefault();
        e.stopPropagation();
        const taskEl = checkboxBtn.closest('[data-task="true"]') as HTMLElement | null;
        if (!taskEl) return;
        const isChecked = taskEl.getAttribute('data-checked') === 'true';
        syncTaskCheckboxVisual(taskEl, !isChecked);
        triggerHaptic('light');
        emitChange();
      }
    };

    // Normalize rogue browser-inserted wrappers and auto-convert markdown shortcuts (# , ## , ### , - [ ] , > )
    const handleInput = () => {
      const editor = editorRef.current;
      if (!editor) return;

      // Wrap any bare text node directly under editor in <p class="live-p">
      Array.from(editor.childNodes).forEach((child) => {
        if (child.nodeType === Node.TEXT_NODE && (child.nodeValue || '').length > 0) {
          const p = createBlockElement('p');
          editor.insertBefore(p, child);
          p.appendChild(child);
        } else if (child.nodeType === Node.ELEMENT_NODE) {
          const el = child as HTMLElement;
          const tag = el.tagName.toLowerCase();
          if (tag === 'div' && el.getAttribute('data-task') !== 'true') {
            const p = createBlockElement('p');
            moveChildrenTo(el, p);
            editor.replaceChild(p, el);
          }
        }
      });

      // Check markdown shortcut auto-conversion on the current <p> block
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && sel.isCollapsed) {
        const range = sel.getRangeAt(0);
        const block = getDirectBlock(editor, range.startContainer);
        if (block && block.tagName.toLowerCase() === 'p') {
          const offset = getTextOffsetWithin(block, range.startContainer, range.startOffset);
          const fullText = (block.textContent || '').replace(/\u200B/g, '');
          const beforeCaret = fullText.slice(0, offset);
          const afterCaret = fullText.slice(offset);

          const headingShortcut = beforeCaret.match(/^(#{1,4})[ \u00A0]$/);
          const taskShortcut = beforeCaret.match(/^(?:-[ \u00A0]+)?\[( |x|X)\][ \u00A0]$/);
          const quoteShortcut = beforeCaret.match(/^>[ \u00A0]$/);
          const bulletShortcut = beforeCaret.match(/^[-*][ \u00A0]$/);
          const numberShortcut = beforeCaret.match(/^(\d+)\.[ \u00A0]$/);

          if (headingShortcut) {
            const level = headingShortcut[1].length as 1 | 2 | 3 | 4;
            const headingEl = createBlockElement(`h${level}` as 'h1' | 'h2' | 'h3' | 'h4');
            if (afterCaret) headingEl.textContent = afterCaret;
            else headingEl.appendChild(document.createElement('br'));
            editor.replaceChild(headingEl, block);
            setCaretAtOffset(headingEl, 0);
          } else if (taskShortcut) {
            const checked = taskShortcut[1].toLowerCase() === 'x';
            const taskEl = createTaskElement(checked, afterCaret);
            editor.replaceChild(taskEl, block);
            const textSpan = taskEl.querySelector('.live-task-text') as HTMLElement;
            setCaretAtOffset(textSpan, 0);
          } else if (quoteShortcut) {
            const bq = createBlockElement('blockquote');
            if (afterCaret) bq.textContent = afterCaret;
            else bq.appendChild(document.createElement('br'));
            editor.replaceChild(bq, block);
            setCaretAtOffset(bq, 0);
          } else if (bulletShortcut) {
            const ul = document.createElement('ul');
            ul.className = 'live-ul';
            const li = document.createElement('li');
            li.className = 'live-li';
            if (afterCaret) li.textContent = afterCaret;
            else li.appendChild(document.createElement('br'));
            ul.appendChild(li);
            editor.replaceChild(ul, block);
            setCaretAtOffset(li, 0);
          } else if (numberShortcut) {
            const ol = document.createElement('ol');
            ol.className = 'live-ol';
            const li = document.createElement('li');
            li.className = 'live-li';
            if (afterCaret) li.textContent = afterCaret;
            else li.appendChild(document.createElement('br'));
            ol.appendChild(li);
            editor.replaceChild(ol, block);
            setCaretAtOffset(li, 0);
          }
        }
      }

      emitChange();
      computeAndEmitFormats();
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
      const editor = editorRef.current;
      if (!editor) return;

      const isMac =
        typeof navigator !== 'undefined' && navigator.platform.toUpperCase().indexOf('MAC') >= 0;
      const isModifier = isMac ? e.metaKey : e.ctrlKey;

      if (isModifier) {
        if (e.key === 'b' || e.key === 'B') {
          e.preventDefault();
          applyFormat('bold');
          return;
        }
        if (e.key === 'i' || e.key === 'I') {
          e.preventDefault();
          applyFormat('italic');
          return;
        }
        if (e.key === 'u' || e.key === 'U') {
          e.preventDefault();
          applyFormat('underline');
          return;
        }
        if (e.shiftKey && (e.key === 'x' || e.key === 'X')) {
          e.preventDefault();
          applyFormat('strikethrough');
          return;
        }
      }

      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      const block = getDirectBlock(editor, range.startContainer);
      if (!block) return;

      const tag = block.tagName.toLowerCase();
      const isTask = block.getAttribute('data-task') === 'true';

      // Smart ENTER handling
      if (e.key === 'Enter' && !e.shiftKey) {
        if (tag === 'pre' || tag === 'ul' || tag === 'ol') {
          return; // Let browser handle newlines in code/lists naturally
        }

        e.preventDefault();

        // Delete current selection if non-collapsed and refresh range
        if (!range.collapsed) {
          range.deleteContents();
        }

        const freshSel = window.getSelection();
        const activeRange =
          freshSel && freshSel.rangeCount > 0 ? freshSel.getRangeAt(0) : range;
        const editable = getEditableTarget(block);
        const startNode = editable.contains(activeRange.startContainer)
          ? activeRange.startContainer
          : editable;
        const startOff = startNode === editable ? Math.min(activeRange.startOffset, editable.childNodes.length) : activeRange.startOffset;
        const caretOffset = getTextOffsetWithin(editable, startNode, startOff);

        // If pressing Enter on an empty task, blockquote, or heading, exit back to normal paragraph
        if ((isTask || tag === 'blockquote' || /^h[1-4]$/.test(tag)) && isBlockEmpty(block)) {
          const p = createBlockElement('p');
          p.appendChild(document.createElement('br'));
          editor.replaceChild(p, block);
          setCaretAtOffset(p, 0);
          emitChange();
          computeAndEmitFormats();
          return;
        }

        // Extract tail contents after caret
        const tailRange = document.createRange();
        tailRange.setStart(startNode, startOff);
        tailRange.setEnd(editable, editable.childNodes.length);
        const tailFragment = tailRange.extractContents();

        ensureNonEmptyBreak(editable);

        if (isTask) {
          const newTask = createTaskElement(false);
          const textSpan = newTask.querySelector('.live-task-text') as HTMLElement;
          while (textSpan.firstChild) textSpan.removeChild(textSpan.firstChild);
          textSpan.appendChild(tailFragment);
          ensureNonEmptyBreak(textSpan);
          block.after(newTask);
          setCaretAtOffset(textSpan, 0);
        } else {
          // Pressing Enter inside a heading (H1-H4) ALWAYS drops to normal paragraph size below!
          // Pressing Enter at very start of a non-empty heading inserts blank paragraph above.
          if (/^h[1-4]$/.test(tag) && caretOffset === 0) {
            const blankP = createBlockElement('p');
            blankP.appendChild(document.createElement('br'));
            // Restore extracted fragment into heading since caret was at 0
            while (editable.firstChild) editable.removeChild(editable.firstChild);
            editable.appendChild(tailFragment);
            ensureNonEmptyBreak(editable);
            editor.insertBefore(blankP, block);
            setCaretAtOffset(editable, 0);
          } else {
            const newP = createBlockElement('p');
            newP.appendChild(tailFragment);
            ensureNonEmptyBreak(newP);
            block.after(newP);
            setCaretAtOffset(newP, 0);
          }
        }

        emitChange();
        computeAndEmitFormats();
        return;
      }

      // Smart BACKSPACE handling at start of heading / task / blockquote
      if (e.key === 'Backspace' && range.collapsed) {
        const editable = getEditableTarget(block);
        const offset = getTextOffsetWithin(editable, range.startContainer, range.startOffset);

        if (offset === 0 && (/^h[1-4]$/.test(tag) || tag === 'blockquote' || isTask)) {
          e.preventDefault();
          const p = createBlockElement('p');
          moveChildrenTo(editable, p);
          editor.replaceChild(p, block);
          setCaretAtOffset(p, 0);
          emitChange();
          computeAndEmitFormats();
        }
      }
    };

    const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
      // Allow image pastes to bubble up to NoteEditor's attachment handler
      if (e.clipboardData?.files && e.clipboardData.files.length > 0) {
        const hasImage = Array.from(e.clipboardData.files).some((f) =>
          f.type.startsWith('image/')
        );
        if (hasImage) return;
      }

      const plainText = e.clipboardData?.getData('text/plain');
      if (plainText === undefined) return;
      e.preventDefault();

      // Strip messy web/Word styles and insert cleanly as plain text
      document.execCommand('insertText', false, plainText);
      handleInput();
    };

    return (
      <div className={`relative w-full flex-1 flex flex-col ${className}`}>
        <div
          ref={editorRef}
          id="editor-body-live"
          contentEditable
          suppressContentEditableWarning
          spellCheck
          role="textbox"
          aria-multiline="true"
          data-placeholder={placeholder}
          data-empty={isEmpty ? 'true' : 'false'}
          onInput={handleInput}
          onKeyDown={handleKeyDown}
          onMouseDown={handleMouseDown}
          onKeyUp={computeAndEmitFormats}
          onMouseUp={computeAndEmitFormats}
          onBlur={(e) => {
            const nextFocused = e.relatedTarget as HTMLElement | null;
            if (nextFocused?.closest('#text-formatting-toolbar')) return;
            onActiveFormatsChange?.({ ...EMPTY_FORMATS });
          }}
          onPaste={handlePaste}
          className={`live-editor w-full flex-1 min-h-[350px] bg-transparent ${fontClass} ${sizeClass}`}
        />
      </div>
    );
  }
);

LiveMarkdownEditor.displayName = 'LiveMarkdownEditor';
