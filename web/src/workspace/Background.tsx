import { objectsOfKind } from '@jarvos/sdk';
import { Layers } from 'lucide-react';
import { Section } from '@/components/section';
import { useI18n } from '@/i18n';
import { useJarvState } from '@/jarv';
import { JobItem } from '@/jobs/Jobs';
import { allJobs } from '@/jobs/jobs';
import { routeHref } from '@/router';

/**
 * Was im Hintergrund läuft, über alle Gespräche: Helfer, Prozesse und die Wächter, die
 * nach einer Antwort Gelerntes ablegen und auf die Wege von Jarv-OS achten.
 */
export function Background({ creatureName }: { creatureName: string }) {
  const { t } = useI18n();
  const { objects } = useJarvState();
  const jobs = allJobs(objects);
  const conversations = new Map(
    objectsOfKind(objects, 'conversation').map((conversation) => [conversation.id, conversation]),
  );

  if (jobs.length === 0) {
    return (
      <Section
        icon={Layers}
        title={t('workspace.background.empty.title')}
        description={t('workspace.background.empty.text', { name: creatureName })}
      />
    );
  }
  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted-foreground">
        {t('workspace.background.hint', { name: creatureName })}
      </p>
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
    </div>
  );
}
