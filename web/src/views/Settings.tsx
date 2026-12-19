import { localeNames, locales, type Locale, type MessageKey } from '@jarvos/i18n';
import type { JarvObject } from '@jarvos/schema';
import type { ThemePreference } from '@jarvos/theme';
import {
  LoaderCircle,
  ArrowLeft,
  Bell,
  ChevronRight,
  Clock,
  KeyRound,
  Mic,
  PawPrint,
  ShieldAlert,
  ShieldCheck,
  LockKeyhole,
  UserRound,
  UsersRound,
  SunMoon,
  type LucideIcon,
  Truck,
} from 'lucide-react';
import { startTransition, useEffect, useState } from 'react';
import { AccountSettings } from '@/account';
import { ApprovalSettings } from '@/approvals/ApprovalSettings';
import { VaultSettings } from '@/vault/VaultSettings';
import { MigrationSettings } from '@/migration/MigrationSettings';
import { AccessSettings } from '@/auth';
import { PeopleSettings } from '@/profile/PeopleSettings';
import { ProfileSettings } from '@/profile/ProfileSettings';
import { Page } from '@/components/page';
import { ErrorNote } from '@/components/error-note';
import { Section } from '@/components/section';
import { Segmented } from '@/components/segmented';
import { SettingRow } from '@/components/setting-row';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useCreaturePlace } from '@/creature/place';
import { Creature } from '@/creature/Creature';
import { CreatureLookEditor, CreatureNameRow } from '@/creature/CreatureBuilder';
import { useMood } from '@/creature/useMood';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import { ModelSettings } from '@/models/ModelSettings';
import { NotificationSettings } from '@/notifications/NotificationSettings';
import { CREATURE_PLACES, saveCreaturePlace } from '@/preferences';
import { routeHref } from '@/router';
import { useAdvancedMode, useSettings } from '@/settings';
import { SpeechSettings } from '@/speech/SpeechSettings';
import { VoiceSettings } from '@/speech/VoiceSettings';
import { useThemePreference } from '@/theme';
import { TimeSettings } from '@/time';
import { useAction } from '@/useAction';

const themeKeys: Record<ThemePreference, MessageKey> = {
  system: 'settings.appearance.system',
  dark: 'settings.appearance.dark',
  light: 'settings.appearance.light',
};

function CreatureSettings({ creature }: { creature: JarvObject<'creature'> | undefined }) {
  const { t } = useI18n();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // Zuerst die neue Seite zeichnen, dann die aufwendigen Vorschauen aufbauen.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        startTransition(() => {
          setReady(true);
        });
      });
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, []);
  if (!ready || !creature)
    return (
      <div
        className="grid min-h-64 place-items-center"
        role="status"
        aria-label={t('common.loading')}
      >
        <LoaderCircle className="size-8 motion-safe:animate-spin" />
      </div>
    );
  return <CreatureEditor creature={creature} />;
}

function CreatureEditor({ creature }: { creature: JarvObject<'creature'> }) {
  const mood = useMood();
  const look = creature.data;

  return (
    <>
      <Card className="items-center gap-2 overflow-hidden bg-[radial-gradient(circle_at_50%_60%,var(--glow),transparent_70%)]">
        <Creature size={200} mood={mood} label={look.name} />
        <CreatureNameRow creature={creature} />
      </Card>

      <CreatureLookEditor creature={creature} />
      <VoiceSettings creature={creature} />
    </>
  );
}

export function AppearanceSettings() {
  const { t, locale, setLocale } = useI18n();
  const { preference, setPreference } = useThemePreference();
  const place = useCreaturePlace();
  return (
    <Section>
      <SettingRow label={t('settings.appearance.title')}>
        <Segmented
          label={t('settings.appearance.title')}
          value={preference}
          options={(Object.keys(themeKeys) as ThemePreference[]).map((value) => ({
            value,
            label: t(themeKeys[value]),
          }))}
          onChange={setPreference}
        />
      </SettingRow>
      <SettingRow label={t('settings.language.title')}>
        <Segmented
          label={t('settings.language.title')}
          value={locale}
          options={(Object.keys(locales) as Locale[]).map((value) => ({
            value,
            label: localeNames[value],
          }))}
          onChange={setLocale}
        />
      </SettingRow>
      <SettingRow
        label={t('settings.creature_place.title')}
        hint={t('settings.creature_place.hint')}
      >
        <Segmented
          label={t('settings.creature_place.title')}
          value={place}
          options={CREATURE_PLACES.map((value) => ({
            value,
            label: t(`settings.creature_place.${value}`),
          }))}
          onChange={saveCreaturePlace}
        />
      </SettingRow>
    </Section>
  );
}

/**
 * Empfohlener oder erweiterter Modus für den ganzen Haushalt (siehe `effectiveSettings`).
 * Den erweiterten Modus bestätigt man erst nach einem Hinweis.
 */
export function ModeSettings() {
  const { t } = useI18n();
  const settings = useSettings();
  const { run, error } = useAction();
  const [confirming, setConfirming] = useState(false);
  if (!settings) return null;
  const mode = settings.data.advanced ? 'advanced' : 'recommended';
  const choose = (advanced: boolean) => {
    void run({ type: 'object.update', id: settings.id, changes: { advanced } });
  };
  return (
    <Section title={t('settings.mode.title')} description={t('settings.mode.hint')}>
      <Segmented<typeof mode>
        label={t('settings.mode.title')}
        value={mode}
        options={[
          { value: 'recommended', label: t('settings.mode.recommended') },
          { value: 'advanced', label: t('settings.mode.advanced') },
        ]}
        onChange={(value) => {
          if (value === 'advanced') setConfirming(true);
          else choose(false);
        }}
      />
      <p className="text-sm text-muted-foreground">{t(`settings.mode.${mode}.hint`)}</p>
      <ErrorNote error={error} />
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogTitle>{t('settings.mode.confirm.title')}</AlertDialogTitle>
          <AlertDialogDescription>{t('settings.mode.confirm.text')}</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                choose(true);
              }}
            >
              {t('settings.mode.confirm.action')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Section>
  );
}

const sections = [
  'profile',
  'creature',
  'appearance',
  'claude',
  'approvals',
  'people',
  'access',
  'vault',
  'notifications',
  'speech',
  'time',
  'migration',
] as const;
type SettingsSection = (typeof sections)[number];

const sectionIcons: Record<SettingsSection, LucideIcon> = {
  profile: UserRound,
  creature: PawPrint,
  appearance: SunMoon,
  claude: KeyRound,
  approvals: ShieldAlert,
  people: UsersRound,
  access: ShieldCheck,
  vault: LockKeyhole,
  notifications: Bell,
  speech: Mic,
  time: Clock,
  migration: Truck,
};

/** Untermenü der Einstellungen: am Desktop links daneben, am Handy als eigene Liste. */
function SectionNav({
  sections,
  active,
}: {
  sections: readonly SettingsSection[];
  active: SettingsSection | null;
}) {
  const { t } = useI18n();
  return (
    <nav aria-label={t('settings.title')}>
      <ul className="grid gap-0.5 max-md:overflow-hidden max-md:rounded-2xl max-md:border max-md:bg-card">
        {sections.map((section) => {
          const Icon = sectionIcons[section];
          return (
            <li key={section} className="max-md:border-t max-md:first:border-t-0">
              <a
                href={routeHref('settings', section)}
                aria-current={active === section ? 'page' : undefined}
                className="flex items-center gap-3 px-3 py-2 text-sm outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 max-md:py-3 md:rounded-xl md:aria-[current=page]:bg-accent md:aria-[current=page]:font-medium"
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/12 text-primary">
                  <Icon className="size-4" />
                </span>
                <span className="grid min-w-0 flex-1">
                  <span className="truncate">{t(`settings.section.${section}`)}</span>
                  <span className="truncate text-xs font-normal text-muted-foreground md:hidden">
                    {t(`settings.section.${section}.hint`)}
                  </span>
                </span>
                <ChevronRight className="size-4 text-muted-foreground md:hidden" />
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function Settings({
  creature,
  param,
}: {
  creature: JarvObject<'creature'> | undefined;
  param: string | null;
}) {
  const { t } = useI18n();
  // Freigaben stehen im empfohlenen Modus fest auf „bei Gefährlichem fragen“.
  const advanced = useAdvancedMode();
  const shown = advanced
    ? sections
    : sections.filter((section) => section !== 'approvals' && section !== 'migration');
  const chosen = shown.find((section) => section === param) ?? null;
  // Am Desktop ist immer ein Bereich offen; am Handy zeigt `#settings` die Liste.
  const active = chosen ?? 'profile';

  return (
    <Page wide className="md:grid-cols-[15rem_minmax(0,1fr)] md:items-start md:gap-8">
      <div className={cn('grid gap-4 md:sticky md:top-0', chosen && 'max-md:hidden')}>
        <h1 className="text-2xl font-semibold tracking-tight">{t('settings.title')}</h1>
        <SectionNav sections={shown} active={active} />
      </div>
      <div
        className={cn('grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-4', !chosen && 'max-md:hidden')}
      >
        <header className="flex items-center gap-2">
          <Button variant="ghost" size="icon" className="-ml-2 rounded-full md:hidden" asChild>
            <a href={routeHref('settings')} aria-label={t('common.back')}>
              <ArrowLeft />
            </a>
          </Button>
          <h2 className="text-xl font-semibold tracking-tight">
            {t(`settings.section.${active}`)}
          </h2>
        </header>
        {active === 'profile' && <ProfileSettings />}
        {active === 'creature' && <CreatureSettings creature={creature} />}
        {active === 'appearance' && (
          <>
            <AppearanceSettings />
            <ModeSettings />
          </>
        )}
        {active === 'claude' && (
          <>
            <AccountSettings />
            <ModelSettings />
          </>
        )}
        {active === 'approvals' && (
          <ApprovalSettings creatureName={creature?.data.name ?? t('app.name')} />
        )}
        {active === 'people' && <PeopleSettings />}
        {active === 'access' && <AccessSettings />}
        {active === 'vault' && (
          <VaultSettings creatureName={creature?.data.name ?? t('app.name')} />
        )}
        {active === 'notifications' && (
          <NotificationSettings creatureName={creature?.data.name ?? t('app.name')} />
        )}
        {active === 'speech' && <SpeechSettings />}
        {active === 'time' && <TimeSettings />}
        {active === 'migration' && (
          <MigrationSettings creatureName={creature?.data.name ?? t('app.name')} />
        )}
      </div>
    </Page>
  );
}
