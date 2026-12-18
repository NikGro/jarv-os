import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';

export function ErrorNote({ error, className }: { error: string | null; className?: string }) {
  const { t } = useI18n();
  if (!error) return null;
  return (
    <p className={cn('text-sm text-destructive', className)} role="alert">
      {t('error.action', { message: error })}
    </p>
  );
}
