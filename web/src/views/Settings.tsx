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
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { AccessSettings } from '../auth.js';
import { SpeechSettings } from '../speech/SpeechSettings.js';
import { TimeSettings } from '../time.js';
import { AccountSettings } from '../account.js';
import { Card, ErrorNote, Segmented } from '../components.js';
import { Creature } from '../creature/Creature.js';
import { OptionIcon, type OptionKind } from '../creature/OptionIcon.js';
import { useMood } from '../creature/useMood.js';
import { useI18n } from '../i18n.js';
import { Icon } from '../icons.js';
import { useThemePreference } from '../theme.js';
import { useAction } from '../useAction.js';
import { NotificationSettings } from '../notifications/NotificationSettings.js';
import { PairingSettings } from '../pairing/PairingSettings.js';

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
  '#a3c435',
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
      className="look-tile"
      aria-label={label}
      title={label}
      onClick={onSelect}
      {...state}
    >
      {children}
    </button>
  );
}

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
    <div className="look-tiles" role="radiogroup" aria-label={label}>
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

function CreatureSettings({ creature }: { creature: JarvObject<'creature'> }) {
  const { t } = useI18n();
  const { run, error } = useAction();
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('shape');
  const tabRefs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});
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

  // Pfeiltasten wechseln zwischen den Reitern
  const onTabKey = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length] ?? 'shape';
    setTab(next);
    tabRefs.current[next]?.focus();
  };

  let panel: ReactNode;
  switch (tab) {
    case 'shape':
      panel = (
        <>
          <div className="swatches" role="group" aria-label={t('settings.creature.color')}>
            {swatches.map((color) => (
              <button
                key={color}
                type="button"
                className="swatch"
                style={{ background: color }}
                aria-label={color}
                aria-pressed={look.color === color}
                onClick={() => {
                  update({ color });
                }}
              />
            ))}
            <input
              type="color"
              value={look.color}
              title={t('settings.creature.custom_color')}
              aria-label={t('settings.creature.custom_color')}
              onChange={(e) => {
                update({ color: e.target.value });
              }}
            />
          </div>
          <p className="muted">{t('settings.creature.hint')}</p>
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
        </>
      );
      break;
    case 'eyes':
      panel = (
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
      );
      break;
    case 'glasses':
      panel = (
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
      );
      break;
    case 'accessories':
      panel = (
        <>
          <div className="look-tiles" role="group" aria-label={t('settings.creature.accessories')}>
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
          <p className="muted">{t('settings.creature.accessories_hint')}</p>
        </>
      );
      break;
    case 'texture':
      panel = (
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
      );
      break;
  }

  return (
    <Card>
      <h2>{t('settings.creature.title')}</h2>
      <div className="creature-stage">
        <Creature size={200} mood={mood} label={look.name} />
        <p className="muted">{t(`creature.mood.${mood}`)}</p>
      </div>
      <div className="field-row creature-name">
        <label className="field">
          <span>{t('settings.creature.name')}</span>
          <input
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
        </label>
        <button
          type="button"
          className="button secondary with-icon"
          onClick={() => {
            update(surprise());
          }}
        >
          <Icon name="sparkle" size={16} />
          {t('settings.creature.surprise')}
        </button>
      </div>
      <div className="look-tabs" role="tablist" aria-label={t('settings.creature.title')}>
        {tabs.map((value) => (
          <button
            key={value}
            ref={(element) => {
              tabRefs.current[value] = element;
            }}
            type="button"
            role="tab"
            id={`look-tab-${value}`}
            aria-selected={tab === value}
            aria-controls="look-panel"
            tabIndex={tab === value ? 0 : -1}
            className="look-tab"
            onClick={() => {
              setTab(value);
            }}
            onKeyDown={onTabKey}
          >
            {t(tabLabels[value])}
          </button>
        ))}
      </div>
      <div
        id="look-panel"
        role="tabpanel"
        aria-labelledby={`look-tab-${tab}`}
        className="look-panel"
      >
        {panel}
      </div>
      <ErrorNote error={error} />
    </Card>
  );
}

export function Settings({ creature }: { creature: JarvObject<'creature'> | undefined }) {
  const { t, locale, setLocale } = useI18n();
  const { preference, setPreference } = useThemePreference();

  return (
    <div className="page">
      <header className="view-header">
        <h1>{t('settings.title')}</h1>
      </header>
      <div className="stack">
        {creature && <CreatureSettings creature={creature} />}
        <AccountSettings />
        <AccessSettings />
        <PairingSettings />
        <TimeSettings />
        <SpeechSettings />
        <NotificationSettings />
        <Card>
          <h2>{t('settings.appearance.title')}</h2>
          <Segmented
            label={t('settings.appearance.title')}
            value={preference}
            options={(Object.keys(themeKeys) as ThemePreference[]).map((value) => ({
              value,
              label: t(themeKeys[value]),
            }))}
            onChange={setPreference}
          />
        </Card>
        <Card>
          <h2>{t('settings.language.title')}</h2>
          <Segmented
            label={t('settings.language.title')}
            value={locale}
            options={(Object.keys(locales) as Locale[]).map((value) => ({
              value,
              label: localeNames[value],
            }))}
            onChange={setLocale}
          />
        </Card>
      </div>
    </div>
  );
}
