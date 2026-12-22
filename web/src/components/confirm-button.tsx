import { Trash2, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';

/** Löschen in zwei Schritten: Der erste Klick fragt nach, der zweite führt aus. */
export function ConfirmButton({
  label,
  confirmLabel,
  onConfirm,
  icon: Icon = Trash2,
  showLabel = false,
  variant = 'ghost',
  className,
}: {
  label: string;
  confirmLabel?: string;
  onConfirm: () => void;
  /** `null`: nur Text. */
  icon?: LucideIcon | null;
  showLabel?: boolean;
  variant?: 'ghost' | 'secondary';
  className?: string;
}) {
  const { t } = useI18n();
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => {
      setArmed(false);
    }, 3000);
    return () => {
      clearTimeout(timer);
    };
  }, [armed]);
  const text = armed ? (confirmLabel ?? t('common.confirm_delete')) : label;
  const labeled = showLabel || armed;
  return (
    <Button
      type="button"
      variant={armed ? 'destructive' : variant}
      size={labeled ? 'sm' : 'icon-sm'}
      aria-label={text}
      title={text}
      className={cn(!armed && 'text-muted-foreground hover:text-destructive', className)}
      onClick={() => {
        if (armed) {
          setArmed(false);
          onConfirm();
        } else {
          setArmed(true);
        }
      }}
      onBlur={() => {
        setArmed(false);
      }}
    >
      {Icon && <Icon />}
      {labeled && <span>{text}</span>}
    </Button>
  );
}
