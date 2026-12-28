import type { MessageKey } from '@jarvos/i18n';
import {
  BACKGROUND_EVENT_SOURCES,
  uiBlocksToText,
  type EventSource,
  type JarvObject,
  type Learned,
  type MessageError,
} from '@jarvos/schema';
import { isOpenRequest, type Message } from '@jarvos/sdk';
import {
  Activity,
  ChevronRight,
  Eye,
  Clock,
  Egg,
  Link,
  HeartPulse,
  LockKeyhole,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  SquareTerminal,
  type LucideIcon,
} from 'lucide-react';
import { Reply, FileUp } from 'lucide-react';
import { useAction } from '@/useAction';
import { ErrorNote } from '@/components/error-note';
import { Card, CardTitle, CardDescription } from '@/components/ui/card';
import { ContextPreview } from './ChatContext';
import { memo } from 'react';
import { CopyButton } from '@/components/copy-button';
import { IconButton } from '@/components/icon-button';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { formatTime } from '@/format';
import { SecretRequestCard } from '@/vault/SecretRequestCard';
import { useI18n } from '@/i18n';
import { useJarvSelect, useJarvState } from '@/jarv';
import { cn } from '@/lib/utils';
import { Markdown } from '@/markdown';
import { routeHref } from '@/router';
import { skillsHref } from '@/skills/links';
import { ReadAloudButton, useSpeaking } from '@/speech/ReadAloud';
import { ApprovalCard } from '@/widgets/ApprovalCard';
import { ProjectCard } from '@/widgets/ProjectCard';
import { Steps } from '@/chat/Steps';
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
  vault: LockKeyhole,
  approval: ShieldAlert,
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
      <Collapsible className="w-full max-w-md rounded-2xl border bg-card text-sm data-[state=open]:bg-secondary">
        <CollapsibleTrigger
          title={t('chat.event.details')}
          className="group/event flex w-full cursor-pointer items-center gap-2 rounded-2xl px-3.5 py-2 text-left text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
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
          <ChevronRight className="size-3.5 transition-transform group-data-[state=open]/event:rotate-90" />
        </CollapsibleTrigger>
        <CollapsibleContent>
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
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}

function FileRequest({ message, pick }: { message: Message; pick: () => void }) {
  const { t } = useI18n();
  const { run, error } = useAction();
  return (
    <Card className="max-w-md gap-3 p-4">
      <CardTitle className="text-sm [overflow-wrap:anywhere]">{message.data.fileRequest}</CardTitle>
      {message.data.fileRequestIgnored ? (
        <CardDescription>{t('chat.fileIgnored')}</CardDescription>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={pick}>
            <FileUp />
            {t('chat.addFile')}
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              void run({
                type: 'object.update',
                id: message.id,
                changes: { fileRequestIgnored: true },
              });
            }}
          >
            {t('chat.ignoreFile')}
          </Button>
        </div>
      )}
      <ErrorNote error={error} />
    </Card>
  );
}
function Attachment({ id, creatureName }: { id: string; creatureName: string }) {
  const { t } = useI18n();
  const object = useJarvSelect(({ objects }) => objects[id]);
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

/**
 * Was der Agent an einer Stelle anhängt: Aufgaben als Liste aufklappbarer Karten, dann den Rest.
 * Offene Formulare und Freigaben zeigt `OpenRequests` am Ende des Verlaufs.
 */
function Attachments({ ids, creatureName }: { ids: readonly string[]; creatureName: string }) {
  const { objects } = useJarvState();
  const tasks = ids
    .map((id) => objects[id])
    .filter((o): o is JarvObject<'task'> => o?.kind === 'task');
  const rest = ids.filter((id) => objects[id]?.kind !== 'task' && !isOpenRequest(objects[id]));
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
          href={kind === 'user' ? routeHref('memory', 'user') : skillsHref(`library/${name}`)}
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

/** Eine Nachricht; `memo`, weil beim Schreiben einer Antwort alle übrigen gleich bleiben. */
export const MessageView = memo(function MessageView({
  message,
  repeats = [],
  creatureName,
  isLast,
  onChoice,
  onRetry,
  onReply,
}: {
  message: Message;
  /** Frühere Ereignisse, die genauso gescheitert sind wie dieses. */
  repeats?: readonly Message[];
  creatureName: string;
  isLast: boolean;
  onChoice: (text: string) => void;
  onReply: (message: Message, pick?: boolean) => void;
  onRetry: (messageId: string) => void;
}) {
  const { t, locale } = useI18n();
  const { role, text, status, error, tools, phase, attachments, choices, learned } = message.data;
  const time = formatTime(message.createdAt, locale);
  const reading = useSpeaking(message.id) !== null;

  if (role === 'event') return <EventCard message={message} repeats={repeats} />;

  const respond = (
    <IconButton
      icon={Reply}
      size="icon-sm"
      label={t('chat.reply')}
      onClick={() => {
        onReply(message);
      }}
    />
  );
  if (role === 'user') {
    return (
      <li id={`message-${message.id}`} className="group flex flex-col items-end gap-1">
        {message.data.context && (
          <ContextPreview creatureName={creatureName} context={message.data.context} />
        )}
        <div className="max-w-[min(85%,620px)] rounded-[20px_20px_6px_20px] border bg-secondary px-4 py-2.5 break-words whitespace-pre-wrap">
          {text}
        </div>
        <MessageActions>
          <time dateTime={message.createdAt} className="mr-1.5">
            {time}
          </time>
          {respond}
          <CopyButton text={text} label={t('common.copy')} />
        </MessageActions>
      </li>
    );
  }

  const streaming = status === 'streaming';
  const segments = replySegments(text, attachments);

  return (
    <li
      id={`message-${message.id}`}
      className="group grid grid-cols-[minmax(0,1fr)] content-start gap-2.5"
    >
      <Steps tools={tools} working={streaming && phase === 'working'} />
      {streaming && !text && tools.length === 0 && (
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
      {streaming && phase !== 'working' && segments.at(-1)?.kind === 'text' && (
        <span
          className="-mt-1.5 inline-block h-[1.1em] w-2 animate-pulse rounded-sm bg-primary"
          aria-hidden="true"
        />
      )}
      {message.data.fileRequest && (
        <FileRequest
          message={message}
          pick={() => {
            onReply(message, true);
          }}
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
          {respond}
          {text && <CopyButton text={uiBlocksToText(text)} label={t('common.copy')} />}
          {text && <ReadAloudButton id={message.id} text={text} />}
          {(isLast || status !== 'done') && (
            <IconButton
              icon={RotateCcw}
              size="icon-sm"
              label={t('chat.retry')}
              onClick={() => {
                onRetry(message.id);
              }}
            />
          )}
        </MessageActions>
      )}
    </li>
  );
});
