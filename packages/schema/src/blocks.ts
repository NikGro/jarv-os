import { z } from 'zod';

/**
 * UI-Bausteine, mit denen der Agent Antworten gestaltet. Er schreibt sie als Codeblock mit
 * der Sprache `ui` und JSON darin (ein Baustein oder eine Liste) mitten in seinen Text;
 * die Web-GUI zeigt sie als Komponenten, andere Kanäle bekommen eine Textfassung.
 */
export const UI_FENCE = 'ui';

const short = z.string().trim().min(1).max(200);
const text = z.string().trim().max(4000);
const url = z.url({ protocol: /^https?$/ });

export const BlockTone = z.enum(['neutral', 'info', 'success', 'warning', 'danger']);
export type BlockTone = z.infer<typeof BlockTone>;

const Callout = z.object({
  type: z.literal('callout'),
  tone: BlockTone.default('info'),
  title: short.optional(),
  text,
});

const Stats = z.object({
  type: z.literal('stats'),
  items: z
    .array(
      z.object({
        label: short,
        value: short,
        hint: short.optional(),
        trend: z.enum(['up', 'down', 'flat']).optional(),
      }),
    )
    .min(1)
    .max(6),
});

const Progress = z.object({
  type: z.literal('progress'),
  label: short,
  value: z.number().min(0).max(100),
  hint: short.optional(),
});

const List = z.object({
  type: z.literal('list'),
  items: z
    .array(
      z.object({
        title: short,
        description: text.optional(),
        meta: short.optional(),
        url: url.optional(),
      }),
    )
    .min(1)
    .max(30),
});

const Steps = z.object({
  type: z.literal('steps'),
  items: z
    .array(
      z.object({
        title: short,
        description: text.optional(),
        state: z.enum(['done', 'current', 'open']).default('open'),
      }),
    )
    .min(1)
    .max(20),
});

const Badges = z.object({
  type: z.literal('badges'),
  items: z
    .array(z.object({ label: short, tone: BlockTone.default('neutral') }))
    .min(1)
    .max(20),
});

const Links = z.object({
  type: z.literal('links'),
  items: z
    .array(z.object({ title: short, url, description: text.optional() }))
    .min(1)
    .max(12),
});

const Bars = z.object({
  type: z.literal('bars'),
  title: short.optional(),
  unit: z.string().max(20).optional(),
  items: z
    .array(z.object({ label: short, value: z.number().min(0) }))
    .min(1)
    .max(20),
});

const Accordion = z.object({
  type: z.literal('accordion'),
  items: z
    .array(z.object({ title: short, text }))
    .min(1)
    .max(20),
});

const Image = z.object({
  type: z.literal('image'),
  url,
  alt: short,
  caption: short.optional(),
});

const Heading = z.object({
  type: z.literal('heading'),
  text: short,
  /** Ein Untertitel unter der Überschrift. */
  description: text.optional(),
});

/** Symbole für Kacheln; die Oberfläche bildet sie auf ihre Icon-Bibliothek ab. */
export const BLOCK_ICONS = [
  'calendar',
  'clock',
  'mail',
  'phone',
  'map',
  'home',
  'car',
  'plane',
  'train',
  'shopping',
  'money',
  'chart',
  'heart',
  'star',
  'sun',
  'cloud',
  'rain',
  'snow',
  'bolt',
  'flame',
  'leaf',
  'book',
  'music',
  'film',
  'food',
  'gift',
  'user',
  'users',
  'work',
  'school',
  'health',
  'sport',
  'tool',
  'code',
  'device',
  'lock',
  'bell',
  'check',
  'alert',
  'info',
] as const;
export const BlockIcon = z.enum(BLOCK_ICONS);
export type BlockIcon = z.infer<typeof BlockIcon>;

const Tiles = z.object({
  type: z.literal('tiles'),
  items: z
    .array(
      z.object({
        title: short,
        value: short.optional(),
        description: text.optional(),
        icon: BlockIcon.optional(),
        tone: BlockTone.default('neutral'),
        url: url.optional(),
      }),
    )
    .min(1)
    .max(12),
});

const Table = z.object({
  type: z.literal('table'),
  caption: short.optional(),
  columns: z.array(short).min(1).max(8),
  rows: z
    .array(z.array(z.string().trim().max(500)).max(8))
    .min(1)
    .max(50),
});

const Facts = z.object({
  type: z.literal('facts'),
  items: z
    .array(z.object({ label: short, value: text }))
    .min(1)
    .max(20),
});

const Quote = z.object({
  type: z.literal('quote'),
  text,
  source: short.optional(),
});

const Timeline = z.object({
  type: z.literal('timeline'),
  items: z
    .array(z.object({ time: short, title: short, description: text.optional() }))
    .min(1)
    .max(20),
});

/** Etwas zum Scannen mit dem Handy: ein Link, ein WLAN, der Kopplungs-Code der App. */
const Qr = z.object({
  type: z.literal('qr'),
  content: z.string().min(1).max(1000),
  label: short,
});

const Divider = z.object({ type: z.literal('divider') });

/** Bausteine ohne Kinder. */
const Leaf = z.discriminatedUnion('type', [
  Callout,
  Stats,
  Progress,
  List,
  Steps,
  Badges,
  Links,
  Bars,
  Accordion,
  Image,
  Heading,
  Tiles,
  Table,
  Facts,
  Quote,
  Timeline,
  Qr,
  Divider,
]);

/** Karte, Reiter und Raster fassen andere Bausteine zusammen, eine Ebene tief. */
const Card = z.object({
  type: z.literal('card'),
  title: short.optional(),
  description: text.optional(),
  blocks: z.array(Leaf).min(1).max(12),
});

const Tabs = z.object({
  type: z.literal('tabs'),
  items: z
    .array(z.object({ label: short, blocks: z.array(Leaf).min(1).max(12) }))
    .min(2)
    .max(6),
});

/** Bausteine nebeneinander; auf schmalen Bildschirmen untereinander. */
const Grid = z.object({
  type: z.literal('grid'),
  columns: z.union([z.literal(2), z.literal(3)]).default(2),
  blocks: z.array(Leaf).min(2).max(12),
});

export const UiBlock = z.discriminatedUnion('type', [...Leaf.options, Card, Tabs, Grid]);
export type UiBlock = z.infer<typeof UiBlock>;
export type UiLeaf = z.infer<typeof Leaf>;

const UiBlocks = z.union([UiBlock.transform((block) => [block]), z.array(UiBlock).min(1).max(12)]);

/** Liest den Inhalt eines `ui`-Codeblocks; `null`, wenn er (noch) kein gültiger Baustein ist. */
export function parseUiBlocks(source: string): UiBlock[] | null {
  let json: unknown;
  try {
    json = JSON.parse(source);
  } catch {
    return null;
  }
  const result = UiBlocks.safeParse(json);
  return result.success ? result.data : null;
}

function leafText(block: UiLeaf): string[] {
  switch (block.type) {
    case 'callout':
      return [block.title ? `${block.title}: ${block.text}` : block.text];
    case 'stats':
      return block.items.map((i) => `${i.label}: ${i.value}${i.hint ? ` (${i.hint})` : ''}`);
    case 'progress':
      return [`${block.label}: ${String(Math.round(block.value))} %`];
    case 'list':
      return block.items.map(
        (i) =>
          `- ${i.title}${i.meta ? ` (${i.meta})` : ''}${i.description ? `: ${i.description}` : ''}`,
      );
    case 'steps':
      return block.items.map((i) => `${i.state === 'done' ? '[x]' : '[ ]'} ${i.title}`);
    case 'badges':
      return [block.items.map((i) => i.label).join(', ')];
    case 'links':
      return block.items.map((i) => `- ${i.title}: ${i.url}`);
    case 'bars':
      return [
        ...(block.title ? [block.title] : []),
        ...block.items.map((i) => `${i.label}: ${String(i.value)}${block.unit ?? ''}`),
      ];
    case 'accordion':
      return block.items.map((i) => `${i.title}: ${i.text}`);
    case 'image':
      return [block.caption ?? block.alt];
    case 'heading':
      return [block.text, ...(block.description ? [block.description] : [])];
    case 'tiles':
      return block.items.map(
        (i) =>
          `- ${i.title}${i.value ? `: ${i.value}` : ''}${i.description ? ` (${i.description})` : ''}`,
      );
    case 'table':
      return [
        ...(block.caption ? [block.caption] : []),
        block.columns.join(' | '),
        ...block.rows.map((row) => row.join(' | ')),
      ];
    case 'facts':
      return block.items.map((i) => `${i.label}: ${i.value}`);
    case 'quote':
      return [`„${block.text}“${block.source ? ` (${block.source})` : ''}`];
    case 'timeline':
      return block.items.map(
        (i) => `${i.time}: ${i.title}${i.description ? ` (${i.description})` : ''}`,
      );
    case 'qr':
      return [`${block.label}: ${block.content}`];
    case 'divider':
      return ['---'];
  }
}

/** Die Textfassung eines Bausteins, für Kanäle ohne Bausteine, das Journal und Mitteilungen. */
export function uiBlockText(block: UiBlock): string {
  if (block.type === 'grid') return block.blocks.flatMap(leafText).join('\n');
  if (block.type === 'card') {
    return [block.title, block.description, ...block.blocks.flatMap(leafText)]
      .filter(Boolean)
      .join('\n');
  }
  if (block.type === 'tabs') {
    return block.items
      .map((tab) => [tab.label, ...tab.blocks.flatMap(leafText)].join('\n'))
      .join('\n\n');
  }
  return leafText(block).join('\n');
}

/** Ein Stück Antwort: Markdown oder der Inhalt eines `ui`-Codeblocks. */
export type UiSegment =
  | { kind: 'markdown'; text: string }
  /** `closed` ist falsch, solange der Block beim Streamen noch nicht zu Ende ist. */
  | { kind: 'ui'; source: string; closed: boolean };

const OPEN = new RegExp(String.raw`^\`\`\`${UI_FENCE}[^\S\n]*$`);
const CLOSE = /^```\s*$/;

/** Zerlegt eine Antwort an ihren `ui`-Codeblöcken, in Reihenfolge. */
export function splitUiFences(markdown: string): UiSegment[] {
  const segments: UiSegment[] = [];
  let text: string[] = [];
  let ui: string[] | null = null;
  const flush = () => {
    if (text.join('\n').trim()) segments.push({ kind: 'markdown', text: text.join('\n') });
    text = [];
  };
  for (const line of markdown.split('\n')) {
    if (ui === null && OPEN.test(line)) {
      flush();
      ui = [];
    } else if (ui !== null && CLOSE.test(line)) {
      segments.push({ kind: 'ui', source: ui.join('\n'), closed: true });
      ui = null;
    } else if (ui !== null) {
      ui.push(line);
    } else {
      text.push(line);
    }
  }
  flush();
  if (ui !== null) segments.push({ kind: 'ui', source: ui.join('\n'), closed: false });
  return segments;
}

/** Ein `ui`-Codeblock zurück als Markdown, wenn er sich nicht als Baustein lesen lässt. */
export function uiFence(source: string): string {
  return `\`\`\`${UI_FENCE}\n${source}\n\`\`\``;
}

/** Ersetzt die `ui`-Codeblöcke eines Textes durch ihre Textfassung. */
export function uiBlocksToText(markdown: string): string {
  return splitUiFences(markdown)
    .map((segment) => {
      if (segment.kind === 'markdown') return segment.text;
      const blocks = segment.closed ? parseUiBlocks(segment.source) : null;
      return blocks ? blocks.map(uiBlockText).join('\n\n') : uiFence(segment.source);
    })
    .join('\n');
}
