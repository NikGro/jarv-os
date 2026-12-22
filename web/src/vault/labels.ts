import { useI18n } from '@/i18n';

/** `username` und `password` stehen übersetzt da, jede andere Beschriftung wörtlich. */
export function useFieldLabel(): (label: string) => string {
  const { t } = useI18n();
  return (label) =>
    label === 'username' || label === 'password' ? t(`vault.label.${label}`) : label;
}
