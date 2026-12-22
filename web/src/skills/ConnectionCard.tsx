import { Zap } from 'lucide-react';
import type { ReactNode } from 'react';
import { useI18n } from '@/i18n';

/** Eine Verbindung: Logo, Name, was dahintersteht und rechts die Knöpfe. Nur Fehler fallen auf. */
export function ConnectionCard({
  logo,
  title,
  details,
  instant,
  problem,
  children,
}: {
  logo: ReactNode;
  title: string;
  details: string[];
  /** Meldet Neues innerhalb einer Minute. */
  instant: boolean;
  problem?: string | null | undefined;
  /** Knöpfe am rechten Rand. */
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <li className="flex min-w-0 items-center gap-3.5 rounded-2xl border bg-card p-4">
      {logo}
      <div className="grid min-w-0 flex-1 grid-cols-1 gap-0.5 text-sm text-muted-foreground">
        <div className="flex min-w-0 items-center gap-1.5">
          <strong className="truncate text-base font-medium text-foreground">{title}</strong>
          {instant && (
            <span role="img" aria-label={t('connectors.instant')} title={t('connectors.instant')}>
              <Zap className="size-3.5 text-primary" aria-hidden="true" />
            </span>
          )}
        </div>
        {details.map((detail) => (
          <span key={detail} className="truncate">
            {detail}
          </span>
        ))}
        {problem && <p className="break-words text-destructive">{problem}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-1">{children}</div>
    </li>
  );
}
