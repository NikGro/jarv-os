import type { Profile } from '@jarvos/schema';
import { Cake } from 'lucide-react';
import { Field } from '@/components/field';
import { Input } from '@/components/ui/input';
import { useI18n } from '@/i18n';
import { nextBirthday } from '@/profile/birthday';

/** Vorname, Nachname und Geburtstag; alles freiwillig. */
export function ProfileFields({
  value,
  onChange,
}: {
  value: Profile;
  onChange: (profile: Profile) => void;
}) {
  const { t } = useI18n();
  const upcoming = value.birthday ? nextBirthday(value.birthday) : null;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={t('profile.first_name')}>
        <Input
          value={value.firstName}
          maxLength={80}
          autoComplete="given-name"
          onChange={(e) => {
            onChange({ ...value, firstName: e.target.value });
          }}
        />
      </Field>
      <Field label={t('profile.last_name')}>
        <Input
          value={value.lastName}
          maxLength={80}
          autoComplete="family-name"
          onChange={(e) => {
            onChange({ ...value, lastName: e.target.value });
          }}
        />
      </Field>
      <Field label={t('profile.birthday')}>
        <Input
          type="date"
          value={value.birthday ?? ''}
          max={new Date().toISOString().slice(0, 10)}
          autoComplete="bday"
          onChange={(e) => {
            onChange({ ...value, birthday: e.target.value || null });
          }}
        />
      </Field>
      {upcoming && (
        <p className="flex items-center gap-2 self-end pb-2 text-sm text-muted-foreground">
          <Cake className="size-4 shrink-0 text-primary" />
          {upcoming.days === 0
            ? t('profile.birthday_today', { age: upcoming.age })
            : t('profile.birthday_in', { days: upcoming.days, age: upcoming.age })}
        </p>
      )}
    </div>
  );
}
