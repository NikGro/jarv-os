import { Profile, type Person } from '@jarvos/schema';
import { Check, MapPin, UserRound } from 'lucide-react';
import { useState } from 'react';
import { ErrorNote } from '@/components/error-note';
import { Section } from '@/components/section';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';
import { useClient, useRemote } from '@/jarv';
import { HomePicker } from '@/profile/HomePicker';
import { ProfileFields } from '@/profile/ProfileFields';

/** Die angemeldete Person, sobald die Liste der Konten geladen ist. */
export function useCurrentPerson(): Person | undefined {
  const { data } = useRemote('people.list', {}, 'access');
  return data?.find((person) => person.current);
}

function ProfileEditor({ person }: { person: Person }) {
  const { t } = useI18n();
  const jarv = useClient();
  const [draft, setDraft] = useState<Profile>(person.profile);
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(person.profile);

  const update = (profile: Profile) => {
    setDraft(profile);
    setSaved(false);
  };

  const save = () => {
    setPending(true);
    setError(null);
    jarv
      .request('profile.write', draft)
      .then(() => {
        setSaved(true);
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        setPending(false);
      });
  };

  return (
    <>
      <Section icon={UserRound} title={`@${person.username}`} description={t('profile.hint')}>
        <ProfileFields value={draft} onChange={update} />
      </Section>
      <Section icon={MapPin} title={t('profile.home')} description={t('profile.home.hint')}>
        <HomePicker
          value={draft.home}
          onChange={(home) => {
            update({ ...draft, home });
          }}
        />
      </Section>
      <div className="flex items-center gap-3">
        <Button onClick={save} disabled={pending || !dirty}>
          {t('profile.save')}
        </Button>
        {saved && !dirty && (
          <span className="flex items-center gap-1 text-sm text-success" role="status">
            <Check className="size-4" />
            {t('profile.saved')}
          </span>
        )}
      </div>
      <ErrorNote error={error} />
    </>
  );
}

/** Bereich „Über dich“ in den Einstellungen. */
export function ProfileSettings() {
  const person = useCurrentPerson();
  // Neu aufbauen, wenn das Profil anderswo gespeichert wurde
  return person ? <ProfileEditor key={JSON.stringify(person.profile)} person={person} /> : null;
}
