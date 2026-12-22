import type { VaultField } from '@jarvos/schema';
import { Field } from '@/components/field';
import { Input } from '@/components/ui/input';
import { useI18n } from '@/i18n';
import { useFieldLabel } from '@/vault/labels';

/** Die Eingaben zu den Feldern eines Eintrags; Geheimnisse sind maskiert. */
export function VaultFields({
  fields,
  onChange,
  keep = false,
  autoFocus = false,
}: {
  fields: readonly VaultField[];
  onChange: (index: number, value: string) => void;
  /** Ein leeres Geheimnis behält seinen bisherigen Wert. */
  keep?: boolean;
  autoFocus?: boolean;
}) {
  const { t } = useI18n();
  const labelOf = useFieldLabel();
  const firstEmpty = fields.findIndex(({ value }) => !value);
  return fields.map(({ label, secret, value }, index) => (
    <Field
      key={label}
      label={labelOf(label)}
      hint={secret && keep ? t('vault.secret.keep') : undefined}
    >
      <Input
        type={secret ? 'password' : 'text'}
        value={value}
        required={!(secret && keep)}
        maxLength={secret ? 8000 : 200}
        autoComplete={secret ? 'new-password' : 'off'}
        autoCapitalize="none"
        spellCheck={false}
        autoFocus={autoFocus && index === firstEmpty}
        onChange={(e) => {
          onChange(index, e.target.value);
        }}
      />
    </Field>
  ));
}
