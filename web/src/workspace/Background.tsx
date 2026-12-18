import type { JarvObject } from '@jarvos/schema';
import { objectsOfKind } from '@jarvos/sdk';
import { Bot, ShieldCheck, type LucideIcon } from 'lucide-react';
import { Section } from '@/components/section';
import { useI18n } from '@/i18n';
import { useJarvState } from '@/jarv';
import { JobItem } from '@/jobs/Jobs';
import { allJobs, type Job } from '@/jobs/jobs';
import { routeHref } from '@/router';

type Conversation = JarvObject<'conversation'>;

/** Eine Gruppe von Jobs mit eigener Überschrift; ohne Jobs nur ein kurzer Hinweis. */
function JobGroup({
  icon,
  title,
  description,
  empty,
  jobs,
  conversations,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  empty: string;
  jobs: Job[];
  conversations: Map<string, Conversation>;
}) {
  const { t } = useI18n();
  return (
    <Section icon={icon} title={title} description={description}>
      {jobs.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="grid gap-2">
          {jobs.map((job) => {
            const conversation = conversations.get(job.data.conversationId);
            return (
              <JobItem
                key={job.id}
                job={job}
                context={
                  conversation && (
                    <>
                      {' · '}
                      <a
                        href={routeHref('chat', conversation.id)}
                        className="underline-offset-2 hover:underline"
                        onClick={(e) => {
                          e.stopPropagation();
                        }}
                      >
                        {conversation.data.kind === 'main'
                          ? t('chat.main')
                          : conversation.data.title || t('chat.untitled')}
                      </a>
                    </>
                  )
                }
              />
            );
          })}
        </ul>
      )}
    </Section>
  );
}

/**
 * Was im Hintergrund läuft, über alle Gespräche: oben die Helfer und Prozesse, die der
 * Agent selbst beauftragt, darunter getrennt die Wächter von Jarv-OS.
 */
export function Background({ creatureName }: { creatureName: string }) {
  const { t } = useI18n();
  const { objects } = useJarvState();
  const jobs = allJobs(objects);
  const conversations = new Map(
    objectsOfKind(objects, 'conversation').map((conversation) => [conversation.id, conversation]),
  );
  const name = creatureName;

  return (
    <div className="grid gap-4">
      <JobGroup
        icon={Bot}
        title={t('workspace.background.helpers.title', { name })}
        description={t('workspace.background.helpers.hint', { name })}
        empty={t('workspace.background.helpers.empty', { name })}
        jobs={jobs.filter((job) => job.data.type !== 'watcher')}
        conversations={conversations}
      />
      <JobGroup
        icon={ShieldCheck}
        title={t('workspace.background.watchers.title')}
        description={t('workspace.background.watchers.hint', { name })}
        empty={t('workspace.background.watchers.empty')}
        jobs={jobs.filter((job) => job.data.type === 'watcher')}
        conversations={conversations}
      />
    </div>
  );
}
