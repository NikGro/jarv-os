import { useAccount } from '@/account/useAccount';
import { CLAUDE_MODELS, ClaudeModel, type ModelRole } from '@jarvos/schema';
import { ErrorNote } from '@/components/error-note';
import { Section } from '@/components/section';
import { SettingRow } from '@/components/setting-row';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useI18n } from '@/i18n';
import { useAdvancedMode, useSettings } from '@/settings';
import { useAction } from '@/useAction';

const ROLES: readonly ModelRole[] = ['main', 'worker', 'fast'];

/** Anzeigenamen der Modelle; die Kennungen bleiben technisch. */
const MODEL_NAMES: Record<ClaudeModel, string> = {
  'claude-opus-5-5': 'Claude Opus 5.5',
  'claude-sonnet-5-5': 'Claude Sonnet 5.5',
  'claude-haiku-5-5': 'Claude Haiku 5.5',
};

/** Welches Modell welche Rolle übernimmt; nur im erweiterten Modus wählbar. */
export function ModelSettings() {
  const { t } = useI18n();
  const settings = useSettings();
  const advanced = useAdvancedMode();
  const { run, error } = useAction();
  const account = useAccount();
  if (!settings || !advanced || !account) return null;
  if (account.provider)
    return (
      <Section title={t('settings.models.title')}>
        <p>
          {t('api.model')} · {account.model}
        </p>
        <p>
          {t('api.fast')} · {account.fast}
        </p>
        <a className="text-sm text-primary underline" href="#settings/claude">
          {t('settings.section.claude')}
        </a>
      </Section>
    );
  const { models } = settings.data;
  const choose = (role: ModelRole, model: ClaudeModel) => {
    void run({
      type: 'object.update',
      id: settings.id,
      changes: { models: { ...models, [role]: model } },
    });
  };
  return (
    <Section title={t('settings.models.title')} description={t('settings.models.hint')}>
      {ROLES.map((role) => (
        <SettingRow
          key={role}
          label={t(`settings.models.${role}`)}
          hint={t(`settings.models.${role}.hint`)}
        >
          <Select
            value={models[role]}
            onValueChange={(value) => {
              choose(role, ClaudeModel.parse(value));
            }}
          >
            <SelectTrigger aria-label={t(`settings.models.${role}`)} className="w-full sm:w-52">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CLAUDE_MODELS.map((model) => (
                <SelectItem key={model} value={model}>
                  {MODEL_NAMES[model]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingRow>
      ))}
      <ErrorNote error={error} />
    </Section>
  );
}
