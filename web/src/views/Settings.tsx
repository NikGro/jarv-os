import { localeNames, locales, type Locale, type MessageKey } from '@jarvos/i18n';
import {
  Accessory,
  CreatureEyes,
  CreatureGlasses,
  CreatureShape,
  CreatureTexture,
  toggleAccessory,
  type JarvObject,
} from '@jarvos/schema';
import type { ThemePreference } from '@jarvos/theme';
import {
  ArrowLeft,
  Bell,
  ChevronRight,
  Clock,
  KeyRound,
  Mic,
  PawPrint,
  ShieldCheck,
  UserRound,
  UsersRound,
  Smartphone,
  Sparkles,
  SunMoon,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { AccountSettings } from '@/account';
import { AccessSettings } from '@/auth';
import { PeopleSettings } from '@/profile/PeopleSettings';
import { ProfileSettings } from '@/profile/ProfileSettings';
import { ErrorNote } from '@/components/error-note';
import { Field } from '@/components/field';
import { Page } from '@/components/page';
import { Section } from '@/components/section';
import { Segmented } from '@/components/segmented';
import { SettingRow } from '@/components/setting-row';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Creature } from '@/creature/Creature';
import { OptionIcon, type OptionKind } from '@/creature/OptionIcon';
import { useMood } from '@/creature/useMood';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import { NotificationSettings } from '@/notifications/NotificationSettings';
import { PairingSettings } from '@/pairing/PairingSettings';
import { routeHref } from '@/router';
import { SpeechSettings } from '@/speech/SpeechSettings';
import { useThemePreference } from '@/theme';
import { TimeSettings } from '@/time';
import { useAction } from '@/useAction';

const swatches = [
  '#f2780c',
  '#e8604c',
  '#e0457b',
  '#f08bb4',
  '#c06ad8',
  '#8b5cf6',
  '#2f80ed',
  '#38bdf8',
  '#14b8a6',
  '#65a30d',
  '#eab308',
  '#a16207',
  '#f4efe8',
  '#7c7f88',
  '#2b2b30',
];
const themeKeys: Record<ThemePreference, MessageKey> = {
  system: 'settings.appearance.system',
  dark: 'settings.appearance.dark',
  light: 'settings.appearance.light',
};

type CreatureData = JarvObject<'creature'>['data'];

const tabs = ['shape', 'eyes', 'glasses', 'accessories', 'texture'] as const;
type Tab = (typeof tabs)[number];

/** Eine Kachel mit Bild; der Name steht für Screenreader und als Tooltip daneben. */
function Tile({
  label,
  selected,
  role,
  onSelect,
  children,
}: {
  label: string;
  selected: boolean;
  /** Einzelauswahl (`radio`) oder an/aus (`toggle`). */
  role: 'radio' | 'toggle';
  onSelect: () => void;
  children: ReactNode;
}) {
  const state =
    role === 'radio' ? { role: 'radio', 'aria-checked': selected } : { 'aria-pressed': selected };
  return (
    <button
      type="button"
      className={cn(
        'grid aspect-square cursor-pointer place-items-center rounded-2xl border-2 border-transparent bg-muted transition-[border-color,transform] outline-none hover:-translate-y-px focus-visible:ring-[3px] focus-visible:ring-ring/50',
        selected && 'border-primary',
      )}
      aria-label={label}
      title={label}
      onClick={onSelect}
      {...state}
    >
      {children}
    </button>
  );
}

const tileGrid = 'grid grid-cols-[repeat(auto-fill,minmax(5rem,1fr))] gap-2.5';

/** Eine Auswahl aus festen Möglichkeiten als Kacheln mit Bild. */
function TileChoice<T extends string>({
  label,
  value,
  options,
  text,
  icon,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly T[];
  text: (option: T) => string;
  icon: (option: T) => OptionKind;
  onChange: (value: T) => void;
}) {
  return (
    <div className={tileGrid} role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <Tile
          key={option}
          role="radio"
          label={text(option)}
          selected={value === option}
          onSelect={() => {
            onChange(option);
          }}
        >
          <OptionIcon {...icon(option)} />
        </Tile>
      ))}
    </div>
  );
}

const pick = <T,>(options: readonly T[]): T =>
  options[Math.floor(Math.random() * options.length)] as T;

/** Ein zufälliges, aber stimmiges Aussehen: höchstens zwei Extras, selten eine Brille. */
function surprise(): Partial<CreatureData> {
  let accessories: Accessory[] = [];
  for (const item of Accessory.options) {
    if (Math.random() < 0.16) accessories = toggleAccessory(accessories, item);
  }
  return {
    color: pick(swatches),
    shape: pick(CreatureShape.options),
    eyes: pick(CreatureEyes.options),
    glasses: Math.random() < 0.3 ? pick(CreatureGlasses.options) : 'none',
    texture: pick(CreatureTexture.options),
    accessories: accessories.slice(0, 2),
  };
}

function ColorPicker({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  const { t } = useI18n();
  return (
    <div
      className="grid max-w-md grid-cols-8 gap-2.5"
      role="group"
      aria-label={t('settings.creature.color')}
    >
      {swatches.map((color) => (
        <button
          key={color}
          type="button"
          className={cn(
            'aspect-square w-full cursor-pointer rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.08)] ring-offset-2 ring-offset-card outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
            value === color && 'ring-2 ring-foreground',
          )}
          style={{ background: color }}
          aria-label={color}
          aria-pressed={value === color}
          onClick={() => {
            onChange(color);
          }}
        />
      ))}
      <input
        type="color"
        className="aspect-square h-auto w-full cursor-pointer rounded-full border-2 border-dashed bg-transparent p-0.5 [&::-moz-color-swatch]:rounded-full [&::-moz-color-swatch]:border-0 [&::-webkit-color-swatch]:rounded-full [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0"
        value={value}
        title={t('settings.creature.custom_color')}
        aria-label={t('settings.creature.custom_color')}
        onChange={(e) => {
          onChange(e.target.value);
        }}
      />
    </div>
  );
}

function CreatureSettings({ creature }: { creature: JarvObject<'creature'> }) {
  const { t } = useI18n();
  const { run, error } = useAction();
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const mood = useMood();
  const look = creature.data;
  const update = (changes: Partial<CreatureData>) =>
    void run({ type: 'object.update', id: creature.id, changes });
  const tabLabels: Record<Tab, MessageKey> = {
    shape: 'settings.creature.shape',
    eyes: 'settings.creature.eyes',
    glasses: 'settings.creature.glasses',
    accessories: 'settings.creature.accessories',
    texture: 'settings.creature.texture',
  };

  return (
    <>
      <Card className="items-center gap-2 overflow-hidden bg-[radial-gradient(circle_at_50%_60%,var(--glow),transparent_70%)]">
        <Creature size={200} mood={mood} label={look.name} />
        <p className="text-sm text-muted-foreground">{t(`creature.mood.${mood}`)}</p>
        <div className="flex w-full max-w-md items-end gap-2">
          <Field label={t('settings.creature.name')} className="flex-1">
            <Input
              value={nameDraft ?? look.name}
              onChange={(e) => {
                setNameDraft(e.target.value);
              }}
              onBlur={() => {
                const next = nameDraft?.trim();
                if (next && next !== look.name) update({ name: next });
                setNameDraft(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
            />
          </Field>
          <Button
            variant="secondary"
            onClick={() => {
              update(surprise());
            }}
          >
            <Sparkles />
            {t('settings.creature.surprise')}
          </Button>
        </div>
      </Card>

      <Section title={t('settings.creature.color')} description={t('settings.creature.hint')}>
        <ColorPicker
          value={look.color}
          onChange={(color) => {
            update({ color });
          }}
        />
      </Section>

      <Card>
        <Tabs defaultValue="shape" className="gap-4">
          <TabsList
            aria-label={t('settings.creature.title')}
            className="max-w-full overflow-x-auto"
          >
            {tabs.map((value) => (
              <TabsTrigger key={value} value={value}>
                {t(tabLabels[value])}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="shape">
            <TileChoice
              label={t('settings.creature.shape')}
              value={look.shape}
              options={CreatureShape.options}
              text={(option) => t(`creature.shape.${option}`)}
              icon={(option) => ({ kind: 'shape', option })}
              onChange={(shape) => {
                update({ shape });
              }}
            />
          </TabsContent>
          <TabsContent value="eyes">
            <TileChoice
              label={t('settings.creature.eyes')}
              value={look.eyes}
              options={CreatureEyes.options}
              text={(option) => t(`creature.eyes.${option}`)}
              icon={(option) => ({ kind: 'eyes', option })}
              onChange={(eyes) => {
                update({ eyes });
              }}
            />
          </TabsContent>
          <TabsContent value="glasses">
            <TileChoice
              label={t('settings.creature.glasses')}
              value={look.glasses}
              options={CreatureGlasses.options}
              text={(option) => t(`creature.glasses.${option}`)}
              icon={(option) => ({ kind: 'glasses', option })}
              onChange={(glasses) => {
                update({ glasses });
              }}
            />
          </TabsContent>
          <TabsContent value="accessories" className="grid gap-3">
            <div className={tileGrid} role="group" aria-label={t('settings.creature.accessories')}>
              <Tile
                role="toggle"
                label={t('settings.creature.no_accessories')}
                selected={look.accessories.length === 0}
                onSelect={() => {
                  update({ accessories: [] });
                }}
              >
                <OptionIcon kind="accessory" option={null} />
              </Tile>
              {Accessory.options.map((item) => (
                <Tile
                  key={item}
                  role="toggle"
                  label={t(`creature.accessory.${item}`)}
                  selected={look.accessories.includes(item)}
                  onSelect={() => {
                    update({ accessories: toggleAccessory(look.accessories, item) });
                  }}
                >
                  <OptionIcon kind="accessory" option={item} />
                </Tile>
              ))}
            </div>
            <p className="text-sm text-muted-foreground">
              {t('settings.creature.accessories_hint')}
            </p>
          </TabsContent>
          <TabsContent value="texture">
            <TileChoice
              label={t('settings.creature.texture')}
              value={look.texture}
              options={CreatureTexture.options}
              text={(option) => t(`creature.texture.${option}`)}
              icon={(option) => ({ kind: 'texture', option })}
              onChange={(texture) => {
                update({ texture });
              }}
            />
          </TabsContent>
        </Tabs>
        <ErrorNote error={error} />
      </Card>
    </>
  );
}

function AppearanceSettings() {
  const { t, locale, setLocale } = useI18n();
  const { preference, setPreference } = useThemePreference();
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
    </Section>
  );
}

const sections = [
  'profile',
  'creature',
  'appearance',
  'claude',
  'people',
  'access',
  'pairing',
  'notifications',
  'speech',
  'time',
] as const;
type SettingsSection = (typeof sections)[number];

const sectionIcons: Record<SettingsSection, LucideIcon> = {
  profile: UserRound,
  creature: PawPrint,
  appearance: SunMoon,
  claude: KeyRound,
  people: UsersRound,
  access: ShieldCheck,
  pairing: Smartphone,
  notifications: Bell,
  speech: Mic,
  time: Clock,
};

/** Untermenü der Einstellungen: am Desktop links daneben, am Handy als eigene Liste. */
function SectionNav({ active }: { active: SettingsSection | null }) {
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
  const chosen = sections.find((section) => section === param) ?? null;
  // Am Desktop ist immer ein Bereich offen; am Handy zeigt `#settings` die Liste.
  const active = chosen ?? 'profile';

  return (
    <Page wide className="md:grid-cols-[15rem_minmax(0,1fr)] md:items-start md:gap-8">
      <div className={cn('grid gap-4 md:sticky md:top-0', chosen && 'max-md:hidden')}>
        <h1 className="text-2xl font-semibold tracking-tight">{t('settings.title')}</h1>
        <SectionNav active={active} />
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
        {active === 'creature' && creature && <CreatureSettings creature={creature} />}
        {active === 'appearance' && <AppearanceSettings />}
        {active === 'claude' && <AccountSettings />}
        {active === 'people' && <PeopleSettings />}
        {active === 'access' && <AccessSettings />}
        {active === 'pairing' && <PairingSettings />}
        {active === 'notifications' && <NotificationSettings />}
        {active === 'speech' && <SpeechSettings />}
        {active === 'time' && <TimeSettings />}
      </div>
    </Page>
  );
}
