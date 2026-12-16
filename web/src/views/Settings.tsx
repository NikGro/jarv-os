import { localeNames, locales, type Locale, type MessageKey } from '@jarvos/i18n';
import type { JarvObject } from '@jarvos/schema';
import type { ThemePreference } from '@jarvos/theme';
import { useState } from 'react';
import { AccountSettings } from '../account.js';
import { Card, ErrorNote, Segmented } from '../components.js';
import { Creature } from '../creature/Creature.js';
import { useMood } from '../creature/useMood.js';
import { useI18n } from '../i18n.js';
import { useThemePreference } from '../theme.js';
import { useAction } from '../useAction.js';

const swatches = ['#f2780c', '#e0457b', '#8b5cf6', '#2f80ed', '#14b8a6', '#65a30d', '#a16207'];
const themeKeys: Record<ThemePreference, MessageKey> = {
  system: 'settings.appearance.system',
  dark: 'settings.appearance.dark',
  light: 'settings.appearance.light',
};

function CreatureSettings({ creature }: { creature: JarvObject<'creature'> }) {
  const { t } = useI18n();
  const { run, error } = useAction();
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const mood = useMood();
  const update = (changes: Partial<JarvObject<'creature'>['data']>) =>
    void run({ type: 'object.update', id: creature.id, changes });

  return (
    <Card>
      <header className="creature-preview">
        <Creature size={104} mood={mood} label={creature.data.name} />
        <div>
          <h2>{t('settings.creature.title')}</h2>
          <p className="muted">{t(`creature.mood.${mood}`)}</p>
        </div>
      </header>
      <label className="field">
        <span>{t('settings.creature.name')}</span>
        <input
          value={nameDraft ?? creature.data.name}
          onChange={(e) => {
            setNameDraft(e.target.value);
          }}
          onBlur={() => {
            const next = nameDraft?.trim();
            if (next && next !== creature.data.name) update({ name: next });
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
