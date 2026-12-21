import { useNarrow } from '@/useNarrow';
import { localeNames, locales, type Locale, type MessageKey } from '@jarvos/i18n';
import { recommendedSettings, type ClientObject } from '@jarvos/schema';
import type { ThemePreference } from '@jarvos/theme';
import {
  LoaderCircle,
  ArrowLeft,
  Blocks,
  Brain,
  ListChecks,
  Wrench,
  Bell,
  ChevronRight,
  Clock,
  KeyRound,
  Mic,
  PawPrint,
  ShieldAlert,
  ShieldCheck,
  LockKeyhole,
  SunMoon,
  type LucideIcon,
  Truck,
  SlidersHorizontal,
  Workflow,
  RotateCcw,
} from 'lucide-react';
import { startTransition, useEffect, useState } from 'react';
import { AccountSettings } from '@/account';
import { ApprovalSettings } from '@/approvals/ApprovalSettings';
import { VaultSettings } from '@/vault/VaultSettings';
import { MigrationSettings } from '@/migration/MigrationSettings';
import { AccessSettings } from '@/auth';
import { Page } from '@/components/page';
import { ConfirmButton } from '@/components/confirm-button';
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
import { WatcherSettings } from '@/workspace/Watchers';

const themeKeys: Record<ThemePreference, MessageKey> = {
  system: 'settings.appearance.system',
  dark: 'settings.appearance.dark',
  light: 'settings.appearance.light',
};

function CreatureSettings({ creature }: { creature: ClientObject<'creature'> | undefined }) {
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
  return (
    <div className="grid grid-cols-1 gap-4">
      <CreatureEditor creature={creature} />
    </div>
  );
}

function CreatureEditor({ creature }: { creature: ClientObject<'creature'> }) {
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
 * Empfohlene oder erweiterte Bedienung für den ganzen Haushalt.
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
    <Section title={t('settings.mode.title')}>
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

const personalSections = ['creature', 'appearance', 'notifications', 'speech', 'time'] as const;
const systemSections = ['claude', 'access', 'vault'] as const;
const sections = [...personalSections, ...systemSections] as const;
const advancedSections = ['approvals', 'models', 'watchers', 'engine', 'migration'] as const;
type SettingsSection = (typeof sections)[number] | (typeof advancedSections)[number] | 'advanced';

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
  migration: Truck,
  models: Workflow,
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
}: {
  href: string;
  label: MessageKey;
  icon: LucideIcon;
  active?: boolean;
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
        <ChevronRight className="size-4 text-muted-foreground md:hidden" aria-hidden="true" />
      </a>
    </Button>
  );
}

function MoreSections() {
  const { t } = useI18n();
  return (
    <nav aria-label={t('nav.more')} className="grid gap-5 md:hidden">
      <section className="grid gap-3">
        <h2 className="text-xl font-semibold tracking-tight">{t('nav.memory')}</h2>
        <Card className="gap-0.5 p-1.5">
          <MenuLink href={routeHref('memory', 'memory')} icon={Brain} label="memory.tab.memory" />
          <MenuLink
            href={routeHref('memory', 'decisions')}
            icon={ListChecks}
            label="memory.tab.decisions"
          />
          <MenuLink
            href={routeHref('settings', 'vault')}
            icon={LockKeyhole}
            label="settings.section.vault"
          />
        </Card>
      </section>
      <section className="grid gap-3">
        <h2 className="text-xl font-semibold tracking-tight">{t('nav.skills')}</h2>
        <Card className="gap-0.5 p-1.5">
          <MenuLink href={routeHref('skills')} icon={Blocks} label="skills.tab.skills" />
          <MenuLink href={routeHref('skills', 'tools')} icon={Wrench} label="skills.tab.tools" />
        </Card>
      </section>
    </nav>
  );
}

function SectionNav({
  sections,
  active,
}: {
  sections: readonly SettingsSection[];
  active: SettingsSection | null;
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
          />
        </li>
      ))}
    </ul>
  );
}

function AdvancedControls() {
  const { t } = useI18n();
  const settings = useSettings();
  const { run, error } = useAction();
  if (!settings) return null;
  return (
    <>
      <ModeSettings />
      <ConfirmButton
        icon={RotateCcw}
        showLabel
        className="justify-self-start"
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
}: {
  creature: ClientObject<'creature'> | undefined;
  param: string | null;
}) {
  const { t } = useI18n();
  const advanced = useAdvancedMode();
  const [route, nested] = (param ?? '').split('/');
  const requested = route === 'advanced' && nested ? nested : route;
  const inAdvanced = route === 'advanced' || advancedSections.some((section) => section === route);
  const available: readonly SettingsSection[] = advanced
    ? [...sections, 'advanced', ...advancedSections]
    : [...sections, 'advanced'];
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
        <h1 className="sr-only md:hidden">{t('nav.more')}</h1>
        <MoreSections />
        <h2 className="text-xl font-semibold tracking-tight md:text-2xl">{t('settings.title')}</h2>
        <nav className="grid gap-3" aria-label={t('settings.title')}>
          <Card className="p-1.5">
            <SectionNav sections={personalSections} active={chosen} />
          </Card>
          <Card className="p-1.5">
            <SectionNav sections={systemSections} active={chosen} />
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
        <header className="flex items-center gap-2">
          <Button variant="ghost" size="icon" className="-ml-2 rounded-full md:hidden" asChild>
            <a
              href={routeHref(
                'settings',
                inAdvanced && chosen !== 'advanced' ? 'advanced' : undefined,
              )}
              aria-label={t('common.back')}
            >
              <ArrowLeft />
            </a>
          </Button>
          <h2 className="text-xl font-semibold tracking-tight">{t(sectionLabel(active))}</h2>
        </header>
        {active === 'advanced' && (
          <>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {t('settings.advanced.warning')}
            </p>
            <AdvancedControls />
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
        {active === 'claude' && <AccountSettings />}
        {active === 'models' && <ModelSettings />}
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
        {active === 'migration' && (
          <MigrationSettings creatureName={creature?.data.name ?? t('app.name')} />
        )}
      </div>
    </Page>
  );
}
