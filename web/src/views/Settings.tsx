import { localeNames, locales, type Locale, type MessageKey } from '@jarvos/i18n';
import type { JarvObject, ObjectMap } from '@jarvos/schema';
import { objectsOfKind } from '@jarvos/sdk';
import type { ThemePreference } from '@jarvos/theme';
import { useState } from 'react';
import { Card, ErrorNote, Segmented } from '../components.js';
import { useI18n } from '../i18n.js';
import { useJarvState } from '../jarv.js';
import { useThemePreference } from '../theme.js';
import { useAction } from '../useAction.js';

type AgentConnection = 'connected' | 'not_connected' | 'unknown';

/** Leitet den Zugang zu Claude aus der letzten abgeschlossenen Antwort ab. */
export function agentConnection(objects: ObjectMap): AgentConnection {
  const last = objectsOfKind(objects, 'message')
    .filter((m) => m.data.role === 'agent' && m.data.status !== 'streaming')
    .at(-1);
  if (!last) return 'unknown';
  if (last.data.error === 'not_connected') return 'not_connected';
  return last.data.status === 'done' ? 'connected' : 'unknown';
}

const connectionKeys: Record<AgentConnection, MessageKey> = {
  connected: 'settings.claude.connected',
  not_connected: 'settings.claude.not_connected',
  unknown: 'settings.claude.unknown',
};

function ClaudeSettings() {
  const { t } = useI18n();
  const { objects } = useJarvState();
  const connection = agentConnection(objects);
  return (
    <Card>
      <header className="card-header">
        <h2>{t('settings.claude.title')}</h2>
        <span className={`status-pill ${connection}`}>{t(connectionKeys[connection])}</span>
      </header>
      <p className="muted">{t('settings.claude.hint')}</p>
      <ol className="steps">
        <li>
          {t('settings.claude.step1')} <code>claude setup-token</code>
        </li>
        <li>
          {t('settings.claude.step2')} <code>CLAUDE_CODE_OAUTH_TOKEN</code>
        </li>
        <li>{t('settings.claude.step3')}</li>
      </ol>
    </Card>
  );
}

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
  const update = (changes: Partial<JarvObject<'creature'>['data']>) =>
    void run({ type: 'object.update', id: creature.id, changes });

  return (
    <Card>
      <h2>{t('settings.creature.title')}</h2>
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
        <ClaudeSettings />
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
