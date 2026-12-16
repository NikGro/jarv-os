import { localeNames, locales, type Locale, type MessageKey } from '@jarvos/i18n';
import {
  Accessory,
  CreatureEars,
  CreatureEyes,
  CreatureGlasses,
  CreatureShape,
  CreatureTexture,
  toggleAccessory,
  type JarvObject,
} from '@jarvos/schema';
import type { ThemePreference } from '@jarvos/theme';
import { useState } from 'react';
import { AccountSettings } from '../account.js';
import { Card, ErrorNote, Segmented } from '../components.js';
import { Creature } from '../creature/Creature.js';
import { useMood } from '../creature/useMood.js';
import { useI18n } from '../i18n.js';
import { Icon } from '../icons.js';
import { useThemePreference } from '../theme.js';
import { useAction } from '../useAction.js';

const swatches = ['#f2780c', '#e0457b', '#8b5cf6', '#2f80ed', '#14b8a6', '#65a30d', '#a16207'];
const themeKeys: Record<ThemePreference, MessageKey> = {
  system: 'settings.appearance.system',
  dark: 'settings.appearance.dark',
  light: 'settings.appearance.light',
};

type CreatureData = JarvObject<'creature'>['data'];

/** Eine Auswahl aus festen Möglichkeiten als Chips, die umbrechen dürfen. */
function ChipChoice<T extends string>({
  label,
  value,
  options,
  text,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly T[];
  text: (option: T) => string;
  onChange: (value: T) => void;
}) {
  return (
    <div className="field">
      <span>{label}</span>
      <div className="chip-options" role="radiogroup" aria-label={label}>
        {options.map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            className="chip-option"
            aria-checked={value === option}
            onClick={() => {
              onChange(option);
            }}
          >
            {text(option)}
          </button>
        ))}
      </div>
    </div>
  );
}

const pick = <T,>(options: readonly T[]): T =>
  options[Math.floor(Math.random() * options.length)] as T;

/** Ein zufälliges, aber stimmiges Aussehen: höchstens zwei Accessoires, selten eine Brille. */
function surprise(): Partial<CreatureData> {
  let accessories: Accessory[] = [];
  for (const item of Accessory.options) {
    if (Math.random() < 0.22) accessories = toggleAccessory(accessories, item);
  }
  return {
    color: pick(swatches),
    shape: pick(CreatureShape.options),
    ears: pick(CreatureEars.options),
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
  const mood = useMood();
  const look = creature.data;
  const update = (changes: Partial<CreatureData>) =>
    void run({ type: 'object.update', id: creature.id, changes });

  return (
    <Card>
      <header className="creature-preview">
        <Creature size={168} mood={mood} label={look.name} />
        <div>
          <h2>{t('settings.creature.title')}</h2>
          <p className="muted">{t(`creature.mood.${mood}`)}</p>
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
      </header>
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
      <div className="field">
        <span>{t('settings.creature.color')}</span>
        <div className="swatches">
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
            aria-label={t('settings.creature.color')}
            onChange={(e) => {
              update({ color: e.target.value });
            }}
          />
        </div>
        <p className="muted">{t('settings.creature.hint')}</p>
      </div>
      <ChipChoice
        label={t('settings.creature.shape')}
        value={look.shape}
        options={CreatureShape.options}
        text={(option) => t(`creature.shape.${option}`)}
        onChange={(shape) => {
          update({ shape });
        }}
      />
      <ChipChoice
        label={t('settings.creature.ears')}
        value={look.ears}
        options={CreatureEars.options}
        text={(option) => t(`creature.ears.${option}`)}
        onChange={(ears) => {
          update({ ears });
        }}
      />
      <ChipChoice
        label={t('settings.creature.eyes')}
        value={look.eyes}
        options={CreatureEyes.options}
        text={(option) => t(`creature.eyes.${option}`)}
        onChange={(eyes) => {
          update({ eyes });
        }}
      />
      <ChipChoice
        label={t('settings.creature.glasses')}
        value={look.glasses}
        options={CreatureGlasses.options}
        text={(option) => t(`creature.glasses.${option}`)}
        onChange={(glasses) => {
          update({ glasses });
        }}
      />
      <ChipChoice
        label={t('settings.creature.texture')}
        value={look.texture}
        options={CreatureTexture.options}
        text={(option) => t(`creature.texture.${option}`)}
        onChange={(texture) => {
          update({ texture });
        }}
      />
      <div className="field">
        <span>{t('settings.creature.accessories')}</span>
        <div className="chip-options" role="group" aria-label={t('settings.creature.accessories')}>
          {Accessory.options.map((item) => (
            <button
              key={item}
              type="button"
              className="chip-option"
              aria-pressed={look.accessories.includes(item)}
              onClick={() => {
                update({ accessories: toggleAccessory(look.accessories, item) });
              }}
            >
              {t(`creature.accessory.${item}`)}
            </button>
          ))}
        </div>
        <p className="muted">{t('settings.creature.accessories_hint')}</p>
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
