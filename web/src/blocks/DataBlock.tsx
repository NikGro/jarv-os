import type { UiLeaf } from '@jarvos/schema';
import { cn } from '@/lib/utils';

const panel = 'rounded-2xl border bg-card';

type DataLeaf = Extract<UiLeaf, { type: 'table' | 'facts' | 'quote' | 'timeline' }>;

export function DataBlock({ block }: { block: DataLeaf }) {
  switch (block.type) {
    case 'table':
      return (
        <figure className={cn(panel, 'grid gap-0 overflow-hidden')}>
          {block.caption && (
            <figcaption className="border-b px-4 py-2.5 text-sm font-medium">
              {block.caption}
            </figcaption>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-muted-foreground">
                <tr>
                  {block.columns.map((column, index) => (
                    <th key={index} scope="col" className="px-4 py-2 font-medium whitespace-nowrap">
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {block.rows.map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    {block.columns.map((_, index) => (
                      <td key={index} className="px-4 py-2 align-top">
                        {row[index] ?? ''}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </figure>
      );
    case 'facts':
      return (
        <dl
          className={cn(
            panel,
            'grid grid-cols-1 gap-x-4 gap-y-1 px-4 py-3 text-sm @md:grid-cols-[minmax(0,auto)_minmax(0,1fr)]',
          )}
        >
          {block.items.map((item, index) => (
            <div key={index} className="contents">
              <dt className="text-muted-foreground">{item.label}</dt>
              <dd className="pb-1.5 whitespace-pre-line @md:pb-0">{item.value}</dd>
            </div>
          ))}
        </dl>
      );
    case 'quote':
      return (
        <blockquote className="grid gap-1 border-l-4 border-primary/40 py-1 pl-4">
          <p className="whitespace-pre-line italic">{block.text}</p>
          {block.source && (
            <footer className="text-sm text-muted-foreground">{block.source}</footer>
          )}
        </blockquote>
      );
    case 'timeline':
      return (
        <ol className="grid">
          {block.items.map((item, index) => (
            <li
              key={index}
              className="relative grid grid-cols-[4.5rem_1rem_minmax(0,1fr)] gap-x-2 pb-3 after:absolute after:top-5 after:bottom-0 after:left-[calc(5rem+6px)] after:w-0.5 after:bg-border last:pb-0 last:after:hidden"
            >
              <span className="pt-0.5 text-right text-xs text-muted-foreground tabular-nums">
                {item.time}
              </span>
              <span
                className="mt-1.5 size-3.5 rounded-full border-2 border-primary bg-card"
                aria-hidden="true"
              />
              <div className="grid gap-0.5">
                <span className="text-sm font-medium">{item.title}</span>
                {item.description && (
                  <span className="text-sm whitespace-pre-line text-muted-foreground">
                    {item.description}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ol>
      );
  }
}
