import { localeNames, locales, type Locale } from '@jarvos/i18n';
import type { JarvObject } from '@jarvos/schema';
import type { ThemePreference } from '@jarvos/theme';
import { useState } from 'react';
import { Card, ErrorNote } from '../components.js';
import { useI18n } from '../i18n.js';
import { useThemePreference } from '../theme.js';
import { useAction } from '../useAction.js';

const swatches = ['#f2780c', '#e0457b', '#8b5cf6', '#2f80ed', '#14b8a6', '#65a30d', '#a16207'];
const themeOptions: { value: ThemePreference; key: `settings.appearance.${ThemePreference}` }[] = [
  { value: 'system', key: 'settings.appearance.system' },
  { value: 'dark', key: 'settings.appearance.dark' },
  { value: 'light', key: 'settings.appearance.light' },
];

function CreatureSettings({ creature }: { creature: JarvObject<'creature'> }) {
  const { t } = useI18n();
  const { run, error } = useAction();
  const [name, setName] = useState(creature.data.name);
  const update = (changes: Partial<JarvObject<'creature'>['data']>) =>
    void run({ type: 'object.update', id: creature.id, changes });

  return (
    <Card>
      <h2>{t('settings.creature.title')}</h2>
      <label className="field">
        <span>{t('settings.creature.name')}</span>
        <input
          value={name}
          onChange={(e) => {
            setName(e.target.value);
          }}
          onBlur={() => {
            if (name.trim() && name !== creature.data.name) update({ name });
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
              aria-pressed={creature.data.color === color}
              onClick={() => {
                update({ color });
              }}
            />
          ))}
          <input
            type="color"
            value={creature.data.color}
            aria-label={t('settings.creature.color')}
            onChange={(e) => {
              update({ color: e.target.value });
            }}
          />
        </div>
        <p className="muted">{t('settings.creature.hint')}</p>
      </div>
      <ErrorNote error={error} />
    </Card>
  );
}

export function Settings({ creature }: { creature: JarvObject<'creature'> | undefined }) {
  const { t, locale, setLocale } = useI18n();
  const { preference, setPreference } = useThemePreference();

  return (
    <div className="stack">
      {creature && <CreatureSettings creature={creature} />}
      <Card>
        <h2>{t('settings.appearance.title')}</h2>
        <div className="segmented" role="radiogroup">
          {themeOptions.map(({ value, key }) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={preference === value}
              onClick={() => {
                setPreference(value);
              }}
            >
              {t(key)}
            </button>
          ))}
        </div>
      </Card>
      <Card>
        <h2>{t('settings.language.title')}</h2>
        <div className="segmented" role="radiogroup">
          {(Object.keys(locales) as Locale[]).map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={locale === value}
              onClick={() => {
                setLocale(value);
              }}
            >
              {localeNames[value]}
            </button>
          ))}
        </div>
      </Card>
    </div>
  );
}
