import { parseUiBlocks, splitUiFences, uiFence } from '@jarvos/schema';
import { memo, type ComponentProps } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { UiBlocks } from '@/blocks/UiBlocks';
import { CopyButton } from '@/components/copy-button';
import { useI18n } from '@/i18n';

function textOf(children: unknown): string {
  if (typeof children === 'string') return children;
  if (Array.isArray(children)) return children.map(textOf).join('');
  if (children && typeof children === 'object' && 'props' in children) {
    return textOf((children as { props: { children?: unknown } }).props.children);
  }
  return '';
}

function CodeBlock({ children, ...props }: ComponentProps<'pre'>) {
  const { t } = useI18n();
  return (
    <div className="code-block group/code relative">
      <pre {...props}>{children}</pre>
      <div className="absolute top-1.5 right-1.5 opacity-0 transition-opacity group-focus-within/code:opacity-100 group-hover/code:opacity-100">
        <CopyButton text={textOf(children).replace(/\n$/, '')} label={t('common.copy')} />
      </div>
    </div>
  );
}

const components: Components = {
  a: ({ node: _node, ...props }) =>
    props.href?.startsWith('#') ? (
      <a {...props} />
    ) : (
      <a {...props} target="_blank" rel="noopener noreferrer" />
    ),
  pre: ({ node: _node, ...props }) => <CodeBlock {...props} />,
  table: ({ node: _node, ...props }) => (
    <div className="table-wrap">
      <table {...props} />
    </div>
  ),
};

/**
 * Markdown mit GitHub-Erweiterungen (Tabellen, Aufgabenlisten, Durchstreichen).
 * Rohes HTML wird nicht ausgeführt, nur als Text gezeigt.
 */
const MarkdownText = memo(function MarkdownText({ text }: { text: string }) {
  return (
    <div className="markdown">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {text}
      </ReactMarkdown>
    </div>
  );
});

/** Platzhalter, solange ein Baustein beim Streamen noch entsteht. */
function PendingBlock() {
  const { t } = useI18n();
  return (
    <div
      className="h-20 animate-pulse rounded-2xl border bg-muted/60"
      role="status"
      aria-label={t('chat.block.pending')}
    />
  );
}

/**
 * Eine Antwort: Markdown, dazwischen die UI-Bausteine aus `ui`-Codeblöcken. Ein Block, der
 * sich nicht als Baustein lesen lässt, bleibt als Code stehen.
 */
export function Markdown({ text, streaming = false }: { text: string; streaming?: boolean }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      {splitUiFences(text).map((segment, index) => {
        if (segment.kind === 'markdown') return <MarkdownText key={index} text={segment.text} />;
        if (!segment.closed && streaming) return <PendingBlock key={index} />;
        const blocks = segment.closed ? parseUiBlocks(segment.source) : null;
        return blocks ? (
          <UiBlocks key={index} blocks={blocks} />
        ) : (
          <MarkdownText key={index} text={uiFence(segment.source)} />
        );
      })}
    </div>
  );
}
