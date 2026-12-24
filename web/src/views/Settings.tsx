import { useNarrow } from '@/useNarrow';
import { localeNames, locales, type Locale, type MessageKey } from '@jarvos/i18n';
import { recommendedSettings, type JarvObject, type SystemStatus } from '@jarvos/schema';
import type { ThemePreference } from '@jarvos/theme';
import {
  LoaderCircle,
  Brain,
  Bug,
  Bell,
  ChevronRight,
  Clock,
  Eraser,
  Gauge,
  KeyRound,
  Mic,
  PackageCheck,
  PawPrint,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  LockKeyhole,
  SunMoon,
  type LucideIcon,
  Truck,
  SlidersHorizontal,
  Workflow,
  RotateCcw,
} from 'lucide-react';
import { startTransition, useEffect, useState, type ReactNode } from 'react';
import { Providers } from '@/account/Providers';
import { ApprovalSettings } from '@/approvals/ApprovalSettings';
import { VaultSettings } from '@/vault/VaultSettings';
import { MigrationSettings } from '@/migration/MigrationSettings';
import { AccessSettings, FactoryResetSettings } from '@/auth';
import { Page, PageHeader } from '@/components/page';
import { BadgeDot } from '@/components/badge-dot';
import { ConfirmButton } from '@/components/confirm-button';
import { ErrorNote } from '@/components/error-note';
import { Section } from '@/components/section';
import { Segmented } from '@/components/segmented';
import { SettingRow } from '@/components/setting-row';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConsumptionSettings } from '@/consumption/ConsumptionSettings';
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
import { AppSettings } from '@/app/AppSettings';
import { nativeApp } from '@/app/native';
import { UpdateSettings } from '@/system/UpdateSettings';
import { ReportSettings } from '@/report/ReportSettings';
import { useThemePreference } from '@/theme';
import { TimeSettings } from '@/time';
import { useAction } from '@/useAction';
import { WatcherSettings } from '@/workspace/Watchers';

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
        className="grid place-items-center max-md:fixed max-md:inset-0 md:min-h-64"
        role="status"
        aria-label={t('common.loading')}
      >
        <LoaderCircle className="size-8 motion-safe:animate-spin" />
      </div>
    );
  return (
    <div className="grid grid-cols-1 gap-4">
      <CreatureEditor creature={creature} />
    </div>
  );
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

/** Verbirgt oder zeigt die erweiterten Einstellungen; eigene Werte gelten in beiden Fällen. */
export function ModeSettings({
  title,
  hint,
  action,
}: {
  title?: string;
  hint: string;
  action?: ReactNode;
}) {
  const { t } = useI18n();
  const settings = useSettings();
  const { run, error } = useAction();
  if (!settings) return null;
  return (
    <Section title={title}>
      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          label={t('settings.advanced.title')}
          value={settings.data.advanced ? 'show' : 'hide'}
          options={[
            { value: 'hide', label: t('settings.advanced.hide') },
            { value: 'show', label: t('settings.advanced.show') },
          ]}
          onChange={(value) =>
            void run({
              type: 'object.update',
              id: settings.id,
              changes: { advanced: value === 'show' },
            })
          }
        />
        {action}
      </div>
      <p className="text-sm text-muted-foreground">{hint}</p>
      <ErrorNote error={error} />
    </Section>
  );
}

const personalSections = ['creature', 'appearance', 'notifications', 'speech', 'time'] as const;
const systemSections = ['claude', 'access', 'vault', 'app', 'updates', 'report'] as const;
const advancedSections = [
  'approvals',
  'models',
  'consumption',
  'watchers',
  'engine',
  'migration',
  'reset',
] as const;
type SettingsSection =
  | (typeof personalSections)[number]
  | (typeof systemSections)[number]
  | (typeof advancedSections)[number]
  | 'advanced';

const sectionIcons: Record<SettingsSection, LucideIcon> = {
  creature: PawPrint,
  appearance: SunMoon,
  claude: KeyRound,
  approvals: ShieldAlert,
  access: ShieldCheck,
  vault: LockKeyhole,
  notifications: Bell,
  speech: Mic,
  time: Clock,
  app: Smartphone,
  updates: PackageCheck,
  report: Bug,
  migration: Truck,
  reset: Eraser,
  models: Workflow,
  consumption: Gauge,
  watchers: Clock,
  engine: Mic,
  advanced: SlidersHorizontal,
};

function sectionLabel(section: SettingsSection): MessageKey {
  return section === 'advanced' ? 'settings.advanced.title' : `settings.section.${section}`;
}

function MenuLink({
  href,
  label,
  icon: Icon,
  active = false,
  badge = false,
}: {
  href: string;
  label: MessageKey;
  icon: LucideIcon;
  active?: boolean;
  /** Ein Punkt, weil dahinter ein Update wartet. */
  badge?: boolean;
}) {
  const { t } = useI18n();
  return (
    <Button
      asChild
      variant={active ? 'secondary' : 'ghost'}
      className="h-auto min-h-11 w-full justify-start gap-3 px-2 py-1.5 text-left whitespace-normal"
    >
      <a href={href} aria-current={active ? 'page' : undefined}>
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
          <Icon aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">{t(label)}</span>
        {badge && <BadgeDot label={t('updates.badge')} />}
        <ChevronRight className="size-4 text-muted-foreground md:hidden" aria-hidden="true" />
      </a>
    </Button>
  );
}

/** Auf dem Handy über den Einstellungen: was am Desktop in der Seitenleiste steht. */
function MoreSections() {
  const { t } = useI18n();
  return (
    <nav aria-label={t('nav.more')} className="md:hidden">
      <Card className="gap-0.5 p-1.5">
        <MenuLink href={routeHref('memory')} icon={Brain} label="nav.memory" />
        <MenuLink
          href={routeHref('settings', 'vault')}
          icon={LockKeyhole}
          label="settings.section.vault"
        />
      </Card>
    </nav>
  );
}

function SectionNav({
  sections,
  active,
  update = false,
}: {
  sections: readonly SettingsSection[];
  active: SettingsSection | null;
  update?: boolean;
}) {
  return (
    <ul className="grid gap-0.5">
      {sections.map((section) => (
        <li key={section} className={section === 'vault' ? 'max-md:hidden' : undefined}>
          <MenuLink
            href={routeHref('settings', section)}
            label={sectionLabel(section)}
            icon={sectionIcons[section]}
            active={active === section}
            badge={update && section === 'updates'}
          />
        </li>
      ))}
    </ul>
  );
}

/** Stellt die technischen Werte auf die Empfehlungen zurück. */
function ResetAdvanced() {
  const { t } = useI18n();
  const settings = useSettings();
  const { run, error } = useAction();
  if (!settings) return null;
  return (
    <>
      <ConfirmButton
        icon={RotateCcw}
        variant="secondary"
        className="h-10 min-w-10 rounded-full"
        label={t('settings.advanced.reset')}
        confirmLabel={t('settings.advanced.resetConfirm')}
        onConfirm={() =>
          void run({
            type: 'object.update',
            id: settings.id,
            rev: settings.rev,
            changes: recommendedSettings(settings.data),
          })
        }
      />
      <ErrorNote error={error} />
    </>
  );
}

export function Settings({
  creature,
  param,
  system,
  update,
}: {
  creature: JarvObject<'creature'> | undefined;
  param: string | null;
  /** Fehlt, wenn Jarv-OS nur als Container läuft. */
  system: SystemStatus | null;
  /** Ob ein Update ansteht. */
  update: boolean;
}) {
  const { t } = useI18n();
  const advanced = useAdvancedMode();
  const [route, nested] = (param ?? '').split('/');
  const requested = route === 'advanced' && nested ? nested : route;
  const inAdvanced = route === 'advanced' || advancedSections.some((section) => section === route);
  const shownSystemSections = systemSections.filter(
    (name) => name !== 'updates' || system || nativeApp(),
  );
  const available: readonly SettingsSection[] = [
    ...personalSections,
    ...shownSystemSections,
    'advanced',
    ...(advanced ? advancedSections : []),
  ];
  const chosen = available.find((section) => section === requested) ?? null;
  const narrow = useNarrow();
  const active = chosen ?? 'creature';

  return (
    <Page
      wide
      className={cn(
        'md:grid-cols-[15rem_minmax(0,1fr)] md:items-start md:gap-8',
        chosen === 'creature' && 'max-md:min-h-full max-md:grid-rows-[minmax(0,1fr)]',
      )}
    >
      <div className={cn('grid gap-4 md:sticky md:top-0', chosen && 'max-md:hidden')}>
        <PageHeader title={t('nav.more')} className="md:hidden" />
        <MoreSections />
        <h2 className="flex min-h-10 items-center text-xl font-semibold tracking-tight md:text-2xl">
          {t('settings.title')}
        </h2>
        <nav className="grid gap-3" aria-label={t('settings.title')}>
          <Card className="p-1.5">
            <SectionNav sections={personalSections} active={chosen} />
          </Card>
          <Card className="p-1.5">
            <SectionNav sections={shownSystemSections} active={chosen} update={update} />
          </Card>
          <Card className="p-1.5">
            <SectionNav sections={['advanced']} active={chosen} />
            {inAdvanced && advanced && (
              <div className="hidden border-t pt-1 md:block">
                <SectionNav sections={advancedSections} active={chosen} />
              </div>
            )}
          </Card>
        </nav>
      </div>
      <div
        className={cn(
          'grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-4',
          !chosen && 'max-md:hidden',
          chosen === 'creature' && 'max-md:grid-rows-[auto_minmax(0,1fr)]',
        )}
      >
        <PageHeader
          title={t(sectionLabel(active))}
          back={routeHref('settings', inAdvanced && chosen !== 'advanced' ? 'advanced' : undefined)}
        />
        {active === 'advanced' && (
          <>
            <ModeSettings
              hint={t(advanced ? 'settings.advanced.hint.show' : 'settings.advanced.hint.hide')}
              action={advanced && <ResetAdvanced />}
            />
            {advanced && (
              <Card className="p-1.5 md:hidden">
                <nav aria-label={t('settings.advanced.title')}>
                  <SectionNav sections={advancedSections} active={null} />
                </nav>
              </Card>
            )}
          </>
        )}
        {active === 'creature' && (!narrow || chosen) && <CreatureSettings creature={creature} />}
        {active === 'appearance' && <AppearanceSettings />}
        {active === 'claude' && <Providers />}
        {active === 'models' && <ModelSettings />}
        {active === 'consumption' && <ConsumptionSettings />}
        {active === 'watchers' && <WatcherSettings />}
        {active === 'engine' && <SpeechSettings engineOnly />}
        {active === 'approvals' && (
          <ApprovalSettings creatureName={creature?.data.name ?? t('app.name')} />
        )}
        {active === 'access' && <AccessSettings />}
        {active === 'vault' && (
          <VaultSettings creatureName={creature?.data.name ?? t('app.name')} />
        )}
        {active === 'notifications' && (
          <NotificationSettings creatureName={creature?.data.name ?? t('app.name')} />
        )}
        {active === 'speech' && <SpeechSettings />}
        {active === 'time' && <TimeSettings />}
        {active === 'app' && <AppSettings />}
        {active === 'updates' && <UpdateSettings system={system} />}
        {active === 'report' && <ReportSettings system={system} />}
        {active === 'reset' && <FactoryResetSettings />}
        {active === 'migration' && (
          <MigrationSettings creatureName={creature?.data.name ?? t('app.name')} />
        )}
      </div>
    </Page>
  );
}
