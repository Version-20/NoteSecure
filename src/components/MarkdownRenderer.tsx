import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';
import { ExternalLink, Check, Copy } from 'lucide-react';

interface MarkdownRendererProps {
  content: string;
  onToggleTask?: (lineNumber: number, completed: boolean, taskText?: string) => void;
  fontFamily?: 'sans' | 'serif' | 'mono';
  fontSize?: 'sm' | 'base' | 'lg';
}

function extractPlainText(node: React.ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractPlainText).join('');
  if (React.isValidElement(node) && (node.props as { children?: React.ReactNode })?.children) {
    return extractPlainText((node.props as { children?: React.ReactNode }).children);
  }
  return '';
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
  content,
  onToggleTask,
  fontFamily = 'sans',
  fontSize = 'base',
}) => {
  const [copiedCodeId, setCopiedCodeId] = React.useState<string | null>(null);

  const handleCopyCode = (code: string, id: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCodeId(id);
    setTimeout(() => setCopiedCodeId(null), 2000);
  };

  const fontClass =
    fontFamily === 'serif'
      ? 'font-serif'
      : fontFamily === 'mono'
      ? 'font-mono'
      : 'font-sans';

  const sizeClass =
    fontSize === 'sm'
      ? 'text-xs'
      : fontSize === 'lg'
      ? 'text-base'
      : 'text-sm';

  // Clean empty formatting tokens and auto-balance unclosed tags so color never leaks to other sections
  const cleanContent = React.useMemo(() => {
    if (!content) return '';
    let result = content
      .replace(/(?<!\n)\*{4,}(?!\n)/g, '')
      .replace(/\*{4,}/g, '')
      .replace(/~{4,}/g, '')
      .replace(/`{4,}/g, '')
      .replace(/<mark[^>]*>\s*<\/mark>/gi, '')
      .replace(/<span[^>]*>\s*<\/span>/gi, '')
      .replace(/<u>\s*<\/u>/gi, '');

    // Auto-close unclosed <span ...> tags so they NEVER leak color to the rest of the document
    const openSpans = (result.match(/<span(?:\s+[^>]*)?>/gi) || []).length;
    const closeSpans = (result.match(/<\/span>/gi) || []).length;
    if (openSpans > closeSpans) {
      result += '</span>'.repeat(openSpans - closeSpans);
    }

    return result;
  }, [content]);

  return (
    <div
      className={`markdown-content w-full leading-relaxed text-stone-200 select-text ${fontClass} ${sizeClass}`}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeRaw]}
        components={{
          h1: ({ children }) => (
            <h1 className="text-2xl sm:text-3xl font-bold text-stone-100 tracking-tight mt-6 mb-3 pb-2 border-b border-stone-800/80">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="text-xl sm:text-2xl font-bold text-stone-100 tracking-tight mt-5 mb-2.5">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="text-lg sm:text-xl font-semibold text-stone-200 mt-4 mb-2">
              {children}
            </h3>
          ),
          h4: ({ children }) => (
            <h4 className="text-base font-semibold text-stone-200 mt-3 mb-1.5">
              {children}
            </h4>
          ),
          p: ({ children }) => (
            <p className="mb-3 leading-relaxed last:mb-0 text-stone-300">
              {children}
            </p>
          ),
          strong: ({ children }) => (
            <strong className="font-bold">
              {children}
            </strong>
          ),
          em: ({ children }) => (
            <em className="italic">
              {children}
            </em>
          ),
          span: ({ children, style, className, ...props }) => (
            <span style={style} className={className} {...props}>
              {children}
            </span>
          ),
          u: ({ children }) => (
            <span className="underline underline-offset-3 decoration-stone-500">
              {children}
            </span>
          ),
          del: ({ children }) => (
            <del className="line-through text-stone-500 opacity-80">
              {children}
            </del>
          ),
          mark: ({ children, className }) => (
            <mark
              className={
                className
                  ? className
                  : 'bg-amber-400/25 text-amber-200 px-1 py-0.5 rounded font-medium'
              }
            >
              {children}
            </mark>
          ),
          blockquote: ({ children }) => (
            <blockquote className="border-l-3 border-amber-500/80 bg-stone-900/60 pl-3.5 py-1.5 my-3 rounded-r-lg italic text-stone-300 text-[0.95em]">
              {children}
            </blockquote>
          ),
          ul: ({ className, children, ...props }) => {
            const isTaskList = className?.includes('contains-task-list');
            return (
              <ul
                className={`${
                  isTaskList ? 'list-none pl-0.5 space-y-2' : 'list-disc list-outside pl-5 space-y-1'
                } my-2.5 text-stone-300`}
                {...props}
              >
                {children}
              </ul>
            );
          },
          ol: ({ children }) => (
            <ol className="list-decimal list-outside pl-5 my-2.5 space-y-1 text-stone-300">
              {children}
            </ol>
          ),
          input: ({ type, checked, ...props }) => {
            if (type === 'checkbox') {
              // The custom li component renders the styled checkbox button, hide default input checkbox
              return null;
            }
            return <input type={type} checked={checked} {...props} />;
          },
          li: ({ node, children, className, ...props }: React.ComponentPropsWithoutRef<'li'> & { checked?: boolean | null; node?: { position?: { start?: { line?: number } } } }) => {
            let isTask = Boolean(
              className?.includes('task-list-item') ||
              typeof props.checked === 'boolean'
            );
            let isChecked = typeof props.checked === 'boolean' ? props.checked : false;

            const contentChildren: React.ReactNode[] = [];
            React.Children.forEach(children, (child) => {
              if (
                React.isValidElement(child) &&
                (child.type === 'input' || (child.props as { type?: string })?.type === 'checkbox')
              ) {
                isTask = true;
                if ((child.props as { checked?: boolean })?.checked !== undefined) {
                  isChecked = Boolean((child.props as { checked?: boolean }).checked);
                }
              } else {
                contentChildren.push(child);
              }
            });

            if (isTask) {
              const lineNumber = node?.position?.start?.line ?? -1;
              const taskText = extractPlainText(contentChildren).trim();
              return (
                <li className="list-none flex items-start gap-2.5 my-1.5 group">
                  <button
                    type="button"
                    aria-checked={isChecked}
                    role="checkbox"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleTask?.(lineNumber, !isChecked, taskText);
                    }}
                    className={`mt-0.5 w-4.5 h-4.5 rounded-md border-2 flex items-center justify-center transition-all shrink-0 cursor-pointer ${
                      isChecked
                        ? 'bg-amber-500 border-amber-500 text-stone-950 shadow-xs'
                        : 'border-stone-600 bg-stone-900/90 hover:border-amber-400/80 hover:bg-stone-800'
                    }`}
                    title={isChecked ? 'Mark as incomplete' : 'Mark as complete'}
                  >
                    {isChecked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                  </button>
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleTask?.(lineNumber, !isChecked, taskText);
                    }}
                    className={`cursor-pointer select-text leading-snug transition-colors ${
                      isChecked
                        ? 'line-through text-stone-500'
                        : 'text-stone-200 group-hover:text-stone-100'
                    }`}
                  >
                    {contentChildren}
                  </span>
                </li>
              );
            }
            return <li className="leading-relaxed">{children}</li>;
          },
          hr: () => (
            <hr className="my-5 border-stone-800" />
          ),
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-amber-400 hover:text-amber-300 underline underline-offset-2 transition-colors font-medium"
            >
              <span>{children}</span>
              <ExternalLink className="w-3 h-3 inline-block opacity-70" />
            </a>
          ),
          code: ({ className, children }) => {
            const isInline = !className;
            const codeString = String(children).replace(/\n$/, '');
            const codeId = React.useId();

            if (isInline) {
              return (
                <code className="px-1.5 py-0.5 rounded bg-stone-900 text-amber-300 font-mono text-[0.88em] border border-stone-800">
                  {children}
                </code>
              );
            }

            return (
              <div className="relative my-3 rounded-xl overflow-hidden border border-stone-800 bg-stone-950">
                <div className="flex items-center justify-between px-3 py-1.5 bg-stone-900/80 border-b border-stone-800/80 text-[11px] text-stone-400 font-mono">
                  <span>Code</span>
                  <button
                    type="button"
                    onClick={() => handleCopyCode(codeString, codeId)}
                    className="flex items-center gap-1 px-2 py-0.5 rounded bg-stone-800 hover:bg-stone-700 text-stone-300 text-[10px] transition-colors"
                  >
                    {copiedCodeId === codeId ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-3 overflow-x-auto text-xs font-mono text-emerald-300 leading-relaxed">
                  <code>{children}</code>
                </pre>
              </div>
            );
          },
        }}
      >
        {cleanContent}
      </ReactMarkdown>
    </div>
  );
};
