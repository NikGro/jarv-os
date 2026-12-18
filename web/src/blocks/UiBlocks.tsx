import type { BlockIcon, BlockTone, UiBlock, UiLeaf } from '@jarvos/schema';
import {
  Bell,
  BookOpen,
  Briefcase,
  Calendar,
  Car,
  ChartColumn,
  Check,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Clock,
  Cloud,
  CloudRain,
  Code,
  Dumbbell,
  ExternalLink,
  Film,
  Flame,
  Gift,
  GraduationCap,
  Heart,
  HeartPulse,
  House,
  Info,
  Leaf as LeafIcon,
  Lock,
  Mail,
  Map as MapIcon,
  Minus,
  Music,
  Phone,
  Plane,
  ShoppingCart,
  Smartphone,
  Snowflake,
  Star,
  Sun,
  Train,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
  User,
  Users,
  Utensils,
  Wallet,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { Meter } from '@/components/meter';
import { Badge } from '@/components/ui/badge';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';

const toneClasses: Record<BlockTone, string> = {
  neutral: 'bg-muted text-foreground',
  info: 'bg-primary/10 text-primary',
  success: 'bg-success/12 text-success',
  warning: 'bg-warning/15 text-warning',
  danger: 'bg-destructive/12 text-destructive',
};

const toneIcons: Record<BlockTone, LucideIcon> = {
  neutral: Info,
  info: Info,
  success: CircleCheck,
  warning: TriangleAlert,
  danger: CircleAlert,
};

const trendIcons = { up: TrendingUp, down: TrendingDown, flat: Minus } as const;

const blockIcons: Record<BlockIcon, LucideIcon> = {
  calendar: Calendar,
  clock: Clock,
  mail: Mail,
  phone: Phone,
  map: MapIcon,
  home: House,
  car: Car,
  plane: Plane,
  train: Train,
  shopping: ShoppingCart,
  money: Wallet,
  chart: ChartColumn,
  heart: Heart,
  star: Star,
  sun: Sun,
  cloud: Cloud,
  rain: CloudRain,
  snow: Snowflake,
  bolt: Zap,
  flame: Flame,
  leaf: LeafIcon,
  book: BookOpen,
  music: Music,
  film: Film,
  food: Utensils,
  gift: Gift,
  user: User,
  users: Users,
  work: Briefcase,
  school: GraduationCap,
  health: HeartPulse,
  sport: Dumbbell,
  tool: Wrench,
  code: Code,
  device: Smartphone,
  lock: Lock,
  bell: Bell,
  check: CircleCheck,
  alert: TriangleAlert,
  info: Info,
};

const panel = 'rounded-2xl border bg-card';

function hostOf(url: string): string {
  return new URL(url).hostname.replace(/^www\./, '');
}

function Leaf({ block }: { block: UiLeaf }) {
  switch (block.type) {
    case 'callout': {
      const Icon = toneIcons[block.tone];
      return (
        <div className={cn('flex gap-3 rounded-2xl px-4 py-3', toneClasses[block.tone])}>
          <Icon className="mt-0.5 size-4.5 shrink-0" aria-hidden="true" />
          <div className="grid min-w-0 gap-0.5">
            {block.title && <p className="font-semibold">{block.title}</p>}
            <p className="whitespace-pre-line text-foreground">{block.text}</p>
          </div>
        </div>
      );
    }
    case 'stats':
      return (
        <dl className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-2">
          {block.items.map((item) => {
            const Trend = item.trend ? trendIcons[item.trend] : null;
            return (
              <div key={item.label} className={cn(panel, 'grid gap-0.5 p-3')}>
                <dt className="text-xs text-muted-foreground">{item.label}</dt>
                <dd className="flex items-center gap-1.5 text-xl font-semibold tabular-nums">
                  {item.value}
                  {Trend && (
                    <Trend
                      className={cn(
                        'size-4',
                        item.trend === 'up' && 'text-success',
                        item.trend === 'down' && 'text-destructive',
                        item.trend === 'flat' && 'text-muted-foreground',
                      )}
                      aria-label={item.trend}
                    />
                  )}
                </dd>
                {item.hint && <dd className="text-xs text-muted-foreground">{item.hint}</dd>}
              </div>
            );
          })}
        </dl>
      );
    case 'progress':
      return <Meter label={block.label} value={block.value} hint={block.hint} />;
    case 'list':
      return (
        <ul className={cn(panel, 'divide-y')}>
          {block.items.map((item, index) => (
            <li key={index} className="grid gap-0.5 px-4 py-2.5">
              <div className="flex items-baseline justify-between gap-3">
                {item.url ? (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-primary underline-offset-2 hover:underline"
                  >
                    {item.title}
                  </a>
                ) : (
                  <span className="font-medium">{item.title}</span>
                )}
                {item.meta && (
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {item.meta}
                  </span>
                )}
              </div>
              {item.description && (
                <p className="text-sm whitespace-pre-line text-muted-foreground">
                  {item.description}
                </p>
              )}
            </li>
          ))}
        </ul>
      );
    case 'steps':
      return (
        <ol className="grid">
          {block.items.map((item, index) => (
            <li
              key={index}
              className="relative grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-3 pb-3 after:absolute after:top-7 after:bottom-1 after:left-[11px] after:w-0.5 after:rounded-full after:bg-border last:pb-0 last:after:hidden"
            >
              <span
                className={cn(
                  'grid size-6 place-items-center rounded-full border-2',
                  item.state === 'done' && 'border-primary bg-primary text-primary-foreground',
                  item.state === 'current' && 'border-primary',
                  item.state === 'open' && 'border-muted-foreground/40',
                )}
                aria-hidden="true"
              >
                {item.state === 'done' && <Check className="size-3.5" strokeWidth={3} />}
                {item.state === 'current' && (
                  <span className="size-2 animate-pulse rounded-full bg-primary" />
                )}
              </span>
              <div className="grid gap-0.5 pt-0.5">
                <span
                  className={cn(
                    'text-sm',
                    item.state === 'current' && 'font-medium',
                    item.state === 'done' && 'text-muted-foreground',
                  )}
                >
                  {item.title}
                </span>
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
    case 'badges':
      return (
        <div className="flex flex-wrap gap-1.5">
          {block.items.map((item) => (
            <Badge
              key={item.label}
              variant="secondary"
              className={cn('px-2.5 py-1', toneClasses[item.tone])}
            >
              {item.label}
            </Badge>
          ))}
        </div>
      );
    case 'links':
      return (
        <div className="grid gap-2 sm:grid-cols-2">
          {block.items.map((item) => (
            <a
              key={item.url}
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                panel,
                'group/link grid gap-0.5 p-3 transition-colors hover:border-primary/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
              )}
            >
              <span className="flex items-center gap-1.5 font-medium group-hover/link:text-primary">
                <span className="min-w-0 flex-1 truncate">{item.title}</span>
                <ExternalLink
                  className="size-3.5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              </span>
              <span className="truncate text-xs text-muted-foreground">{hostOf(item.url)}</span>
              {item.description && (
                <span className="line-clamp-2 text-sm text-muted-foreground">
                  {item.description}
                </span>
              )}
            </a>
          ))}
        </div>
      );
    case 'bars': {
      const max = Math.max(...block.items.map((item) => item.value), 0) || 1;
      return (
        <figure className={cn(panel, 'grid gap-2 p-4')}>
          {block.title && <figcaption className="text-sm font-medium">{block.title}</figcaption>}
          <dl className="grid grid-cols-[minmax(0,auto)_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 text-sm">
            {block.items.map((item) => (
              <div key={item.label} className="contents">
                <dt className="truncate text-muted-foreground">{item.label}</dt>
                <dd className="h-2.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${String((item.value / max) * 100)}%` }}
                  />
                </dd>
                <dd className="text-right tabular-nums">
                  {item.value.toLocaleString()}
                  {block.unit}
                </dd>
              </div>
            ))}
          </dl>
        </figure>
      );
    }
    case 'accordion':
      return (
        <div className={cn(panel, 'divide-y')}>
          {block.items.map((item, index) => (
            <details key={index} className="group/item">
              <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-2.5 font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
                <span className="min-w-0 flex-1">{item.title}</span>
                <ChevronRight
                  className="size-4 shrink-0 text-muted-foreground transition-transform group-open/item:rotate-90"
                  aria-hidden="true"
                />
              </summary>
              <p className="px-4 pb-3 text-sm whitespace-pre-line text-muted-foreground">
                {item.text}
              </p>
            </details>
          ))}
        </div>
      );
    case 'image':
      return (
        <figure className="grid gap-1.5">
          <img
            src={block.url}
            alt={block.alt}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="max-h-96 w-fit max-w-full rounded-2xl border object-contain"
          />
          {block.caption && (
            <figcaption className="text-xs text-muted-foreground">{block.caption}</figcaption>
          )}
        </figure>
      );
    case 'heading':
      return (
        <div className="grid gap-0.5 pt-1">
          <h3 className="text-base font-semibold tracking-tight">{block.text}</h3>
          {block.description && (
            <p className="text-sm text-muted-foreground">{block.description}</p>
          )}
        </div>
      );
    case 'tiles':
      return (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,10rem),1fr))] gap-2">
          {block.items.map((item, index) => {
            const Icon = item.icon ? blockIcons[item.icon] : null;
            const body = (
              <>
                {Icon && (
                  <span
                    className={cn(
                      'grid size-8 place-items-center rounded-xl',
                      toneClasses[item.tone === 'neutral' ? 'info' : item.tone],
                    )}
                  >
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                )}
                <span className="text-sm text-muted-foreground">{item.title}</span>
                {item.value && (
                  <span className="text-lg font-semibold tabular-nums">{item.value}</span>
                )}
                {item.description && (
                  <span className="text-sm whitespace-pre-line text-muted-foreground">
                    {item.description}
                  </span>
                )}
              </>
            );
            const classes = cn(panel, 'grid content-start justify-items-start gap-1 p-3');
            return item.url ? (
              <a
                key={index}
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  classes,
                  'transition-colors hover:border-primary/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                )}
              >
                {body}
              </a>
            ) : (
              <div key={index} className={classes}>
                {body}
              </div>
            );
          })}
        </div>
      );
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
    case 'divider':
      return <hr className="border-border" />;
  }
}

function Block({ block }: { block: UiBlock }) {
  if (block.type === 'grid') {
    return (
      <div
        className={cn(
          'grid grid-cols-1 gap-3 @md:grid-cols-2',
          block.columns === 3 && '@2xl:grid-cols-3',
        )}
      >
        {block.blocks.map((child, index) => (
          <div key={index} className="grid min-w-0 content-start gap-3">
            <Leaf block={child} />
          </div>
        ))}
      </div>
    );
  }
  if (block.type === 'card') {
    return (
      <Card className="gap-3 p-4">
        {(block.title || block.description) && (
          <CardHeader>
            {block.title && <CardTitle>{block.title}</CardTitle>}
            {block.description && <CardDescription>{block.description}</CardDescription>}
          </CardHeader>
        )}
        {block.blocks.map((child, index) => (
          <Leaf key={index} block={child} />
        ))}
      </Card>
    );
  }
  if (block.type === 'tabs') {
    return (
      <Tabs defaultValue="0" className="gap-3">
        <TabsList>
          {block.items.map((tab, index) => (
            <TabsTrigger key={index} value={String(index)}>
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>
        {block.items.map((tab, index) => (
          <TabsContent key={index} value={String(index)} className="grid gap-3">
            {tab.blocks.map((child, childIndex) => (
              <Leaf key={childIndex} block={child} />
            ))}
          </TabsContent>
        ))}
      </Tabs>
    );
  }
  return <Leaf block={block} />;
}

/**
 * Die UI-Bausteine aus einem `ui`-Codeblock des Agenten. Sie richten sich nach der Breite
 * ihres Platzes (Container-Abfragen), nicht des Bildschirms: Raster und Fakten stehen auf
 * schmalem Platz untereinander, Kacheln brechen um, Tabellen scrollen seitlich.
 */
export function UiBlocks({ blocks }: { blocks: readonly UiBlock[] }) {
  return (
    <div className="@container grid min-w-0 gap-3">
      {blocks.map((block, index) => (
        <Block key={index} block={block} />
      ))}
    </div>
  );
}
