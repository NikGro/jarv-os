import type { MessageKey } from '@jarvos/i18n';
import {
  BACKGROUND_EVENT_SOURCES,
  uiBlocksToText,
  type EventSource,
  type JarvObject,
  type Learned,
  type MessageError,
} from '@jarvos/schema';
import type { Message } from '@jarvos/sdk';
import {
  Activity,
  ChevronRight,
  Eye,
  Clock,
  Egg,
  Link,
  LoaderCircle,
  HeartPulse,
  RotateCcw,
  Sparkles,
  SquareTerminal,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { CopyButton } from '@/components/copy-button';
import { IconButton } from '@/components/icon-button';
import { Button } from '@/components/ui/button';
import { formatTime } from '@/format';
import { SecretRequestCard } from '@/vault/SecretRequestCard';
import { useI18n } from '@/i18n';
import { useJarvState } from '@/jarv';
import { cn } from '@/lib/utils';
import { Markdown } from '@/markdown';
import { routeHref } from '@/router';
import { ReadAloudButton, useSpeaking } from '@/speech/ReadAloud';
import { ApprovalCard } from '@/widgets/ApprovalCard';
import { ProjectCard } from '@/widgets/ProjectCard';
import { replySegments } from '@/chat/segments';
import { FileCard } from '@/widgets/FileCard';
import { TaskItem } from '@/widgets/TaskItem';

const errorKeys = {
  not_connected: 'chat.error.not_connected',
  limited: 'chat.error.limited',
  failed: 'chat.error.failed',
} as const satisfies Record<MessageError, MessageKey>;

const eventIcons: Record<EventSource, LucideIcon> = {
  heartbeat: Activity,
  schedule: Clock,
  webhook: Link,
  watcher: Eye,
  process: SquareTerminal,
  hatching: Egg,
  connector: HeartPulse,
};

/** Ereigniskarte: Ein Auslöser hat den Agenten geweckt, bei gleichen Fehlschlägen mit ihrer Zahl. */
function EventCard({ message, repeats }: { message: Message; repeats: readonly Message[] }) {
  const { t, locale } = useI18n();
  const { event, text } = message.data;
  if (!event || BACKGROUND_EVENT_SOURCES.has(event.source)) return null;
  const label = t(`chat.event.${event.source}`);
  const Icon = eventIcons[event.source];
  return (
    <li id={`message-${message.id}`} className="flex justify-center">
      <details className="group w-full max-w-md rounded-2xl border bg-card text-sm open:bg-secondary">
        <summary
          title={t('chat.event.details')}
          className="flex cursor-pointer list-none items-center gap-2 px-3.5 py-2 text-muted-foreground [&::-webkit-details-marker]:hidden"
        >
          <Icon className="size-3.5 text-primary" />
          <span className="min-w-0 flex-1 truncate">
            {event.title ? `${label}: ${event.title}` : label}
          </span>
          {repeats.length > 0 && (
            <span className="rounded-full bg-muted px-2 text-xs tabular-nums">
              ×{repeats.length + 1}
            </span>
          )}
          <time dateTime={message.createdAt} className="text-xs">
            {formatTime(message.createdAt, locale)}
          </time>
          <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" />
        </summary>
        <div className="grid gap-2 border-t px-3.5 py-3">
          <Markdown text={text} />
          {event.payload && (
            <pre className="max-h-48 overflow-auto rounded-lg bg-muted p-2 font-mono text-xs whitespace-pre-wrap">
              {event.payload}
            </pre>
          )}
          {repeats.length > 0 && (
            <p className="text-xs text-muted-foreground">
              {t('chat.event.repeats', {
                times: repeats.map((m) => formatTime(m.createdAt, locale)).join(', '),
              })}
            </p>
          )}
        </div>
      </details>
    </li>
  );
}

/** Werkzeuge mit eigener Beschriftung. Reine Anzeige-Werkzeuge erscheinen nicht als Chip. */
const toolKeys: Record<string, MessageKey | null> = {
  read_objects: 'chat.tool.read_objects',
  show_objects: null,
  offer_choices: null,
  share_file: null,
  gesture: null,
  create_task: 'chat.tool.create_task',
  update_task: 'chat.tool.update_task',
  delete_object: 'chat.tool.delete_object',
  create_schedule: 'chat.tool.schedule',
  update_schedule: 'chat.tool.schedule',
  write_user_memory: 'chat.tool.write_user_memory',
  write_character: 'chat.tool.write_character',
  list_vault: 'chat.tool.vault',
  request_secret: 'chat.tool.vault',
  save_secret: 'chat.tool.vault',
  suggest_project: 'chat.tool.suggest_project',
  create_webhook: 'chat.tool.webhook',
  update_webhook: 'chat.tool.webhook',
  create_script_trigger: 'chat.tool.watcher',
  update_script_trigger: 'chat.tool.watcher',
  read_system: 'chat.tool.read_system',
  change_settings: 'chat.tool.change_settings',
  control_system: 'chat.tool.control_system',
  read_skill: 'chat.tool.read_skill',
  write_skill: 'chat.tool.write_skill',
  delete_skill: 'chat.tool.write_skill',
  run_command: 'chat.tool.run_command',
  start_background_process: 'chat.tool.background',
  stop_background_process: 'chat.tool.run_command',
  Agent: 'chat.tool.subagent',
  list_files: 'chat.tool.workspace_read',
  read_file: 'chat.tool.workspace_read',
  write_file: 'chat.tool.workspace_write',
};

/** Fasst gleiche Beschriftungen zusammen, in der Reihenfolge des ersten Auftretens. */
function toolChips(tools: readonly string[], t: (key: MessageKey) => string): [string, number][] {
  const chips = new Map<string, number>();
  for (const name of tools) {
    const key = name in toolKeys ? toolKeys[name] : 'chat.tool.other';
    if (key === null || key === undefined) continue;
    const label = t(key);
    chips.set(label, (chips.get(label) ?? 0) + 1);
  }
  return [...chips.entries()];
}

function Attachment({ id, creatureName }: { id: string; creatureName: string }) {
  const { t } = useI18n();
  const { objects } = useJarvState();
  const object = objects[id];
  if (object?.kind === 'conversation') {
    return <ProjectCard conversation={object as JarvObject<'conversation'>} />;
  }
  if (object?.kind === 'file') return <FileCard file={object as JarvObject<'file'>} />;
  if (object?.kind === 'approval') {
    return <ApprovalCard approval={object as JarvObject<'approval'>} creatureName={creatureName} />;
  }
  if (object?.kind === 'secret_request') {
    return (
      <SecretRequestCard
        request={object as JarvObject<'secret_request'>}
        creatureName={creatureName}
      />
    );
  }
  return <p className="text-sm text-muted-foreground">{t('chat.attachment.gone')}</p>;
}

/** Was der Agent an einer Stelle anhängt: Aufgaben als Liste aufklappbarer Karten, dann den Rest. */
function Attachments({ ids, creatureName }: { ids: readonly string[]; creatureName: string }) {
  const { objects } = useJarvState();
  const tasks = ids
    .map((id) => objects[id])
    .filter((o): o is JarvObject<'task'> => o?.kind === 'task');
  const rest = ids.filter((id) => objects[id]?.kind !== 'task');
  return (
    <div className="grid gap-2.5">
      {tasks.length > 0 && (
        <ul className="grid max-w-xl gap-2">
          {tasks.map((task) => (
            <TaskItem key={task.id} task={task} />
          ))}
        </ul>
      )}
      {rest.map((id) => (
        <Attachment key={id} id={id} creatureName={creatureName} />
      ))}
    </div>
  );
}

/** Was der Lern-Wächter nach der Antwort abgelegt hat, mit Link zum Nachsehen und Ändern. */
function LearnedNote({ learned }: { learned: readonly Learned[] }) {
  const { t } = useI18n();
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
      <Sparkles className="size-3.5 text-primary" aria-hidden="true" />
      {t('chat.learned')}
      {learned.map(({ kind, name }) => (
        <a
          key={`${kind}:${name}`}
          href={
            kind === 'user' ? routeHref('memory', 'user') : routeHref('skills', `library/${name}`)
          }
          className="rounded-full bg-muted px-2 py-0.5 transition-colors hover:text-foreground"
        >
          {kind === 'skill' ? t('chat.learned.skill', { name }) : t(`chat.learned.${kind}`)}
        </a>
      ))}
    </p>
  );
}

/** Zeit und Knöpfe unter einer Nachricht; am Desktop erst beim Darüberfahren sichtbar. */
function MessageActions({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        'flex items-center gap-0.5 text-xs text-muted-foreground transition-opacity md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function MessageView({
  message,
  repeats = [],
  creatureName,
  isLast,
  onChoice,
  onRetry,
}: {
  message: Message;
  /** Frühere Ereignisse, die genauso gescheitert sind wie dieses. */
  repeats?: readonly Message[];
  creatureName: string;
  isLast: boolean;
  onChoice: (text: string) => void;
  onRetry: () => void;
}) {
  const { t, locale } = useI18n();
  const { role, text, status, error, tools, attachments, choices, learned } = message.data;
  const time = formatTime(message.createdAt, locale);
  const reading = useSpeaking(message.id) !== null;

  if (role === 'event') return <EventCard message={message} repeats={repeats} />;

  if (role === 'user') {
    return (
      <li id={`message-${message.id}`} className="group flex flex-col items-end gap-1">
        <div className="max-w-[min(85%,620px)] rounded-[20px_20px_6px_20px] border bg-secondary px-4 py-2.5 break-words whitespace-pre-wrap">
          {text}
        </div>
        <MessageActions>
          <time dateTime={message.createdAt} className="mr-1.5">
            {time}
          </time>
          <CopyButton text={text} label={t('common.copy')} />
        </MessageActions>
      </li>
    );
  }

  const streaming = status === 'streaming';
  const segments = replySegments(text, attachments);
  const chips = toolChips(tools, t);
  const working = streaming && !text;

  return (
    <li
      id={`message-${message.id}`}
      className="group grid grid-cols-[minmax(0,1fr)] content-start gap-2.5"
    >
      {chips.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label={t('chat.tools')}>
          {chips.map(([label, count], index) => (
            <li
              key={label}
              className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground"
            >
              {streaming && index === chips.length - 1 && !text ? (
                <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
              ) : (
                <Wrench className="size-3" aria-hidden="true" />
              )}
              {label}
              {count > 1 && <span className="opacity-70">×{count}</span>}
            </li>
          ))}
        </ul>
      )}
      {working && chips.length === 0 && (
        <p className="flex items-baseline gap-1 text-muted-foreground" role="status">
          {t('chat.thinking', { name: creatureName })}
          <span className="inline-flex gap-0.5" aria-hidden="true">
            {[0, 150, 300].map((delay) => (
              <span
                key={delay}
                className="size-1 animate-pulse rounded-full bg-current"
                style={{ animationDelay: `${String(delay)}ms` }}
              />
            ))}
          </span>
        </p>
      )}
      {segments.map((segment, index) =>
        segment.kind === 'text' ? (
          <Markdown key={index} text={segment.text} streaming={streaming} />
        ) : (
          <Attachments key={index} ids={segment.ids} creatureName={creatureName} />
        ),
      )}
      {streaming && segments.at(-1)?.kind === 'text' && (
        <span
          className="-mt-1.5 inline-block h-[1.1em] w-2 animate-pulse rounded-sm bg-primary"
          aria-hidden="true"
        />
      )}
      {learned.length > 0 && <LearnedNote learned={learned} />}
      {status === 'stopped' && <p className="text-sm text-muted-foreground">{t('chat.stopped')}</p>}
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {t(errorKeys[error])}
          {error === 'not_connected' && (
            <>
              {' '}
              <a href={routeHref('settings', 'claude')} className="underline underline-offset-2">
                {t('chat.error.not_connected.help')}
              </a>
            </>
          )}
        </p>
      )}
      {choices.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('chat.choices')}>
          {choices.map((choice) => (
            <Button
              key={choice}
              variant="outline"
              className="h-auto rounded-full bg-secondary py-2 whitespace-normal hover:border-primary hover:bg-secondary hover:text-primary"
              disabled={!isLast || streaming}
              onClick={() => {
                onChoice(choice);
              }}
            >
              {choice}
            </Button>
          ))}
        </div>
      )}
      {!streaming && (
        <MessageActions className={cn((status !== 'done' || reading) && 'md:opacity-100')}>
          <time dateTime={message.createdAt} className="mr-1.5">
            {time}
          </time>
          {text && <CopyButton text={uiBlocksToText(text)} label={t('common.copy')} />}
          {text && <ReadAloudButton id={message.id} text={text} />}
          {(isLast || status !== 'done') && (
            <IconButton icon={RotateCcw} size="icon-sm" label={t('chat.retry')} onClick={onRetry} />
          )}
        </MessageActions>
      )}
    </li>
  );
}
