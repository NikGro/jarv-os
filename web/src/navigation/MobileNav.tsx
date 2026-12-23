import type { MessageKey } from '@jarvos/i18n';
import {
  createLucideIcon,
  Ellipsis,
  MessageCircle,
  SquareTerminal,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { haptic } from '@/app/native';
import { BadgeDot } from '@/components/badge-dot';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import { navigate, routeHref, type View } from '@/router';

/** Gefüllt bleibt beim Terminal die Eingabezeile frei, sonst wäre es nur eine Fläche. */
const FilledTerminal = createLucideIcon('square-terminal-filled', [
  ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', fill: 'currentColor', key: 'b' }],
  ['path', { d: 'm7 11 2-2-2-2', stroke: 'var(--background)', key: 'p' }],
  ['path', { d: 'M11 13h4', stroke: 'var(--background)', key: 'l' }],
]);

/** Auf dem Handy: vier Orte. Hinter „Mehr“ liegen Gedächtnis, Skills & Tools und Einstellungen. */
const places: {
  views: readonly [View, ...View[]];
  key: MessageKey;
  icon: LucideIcon;
  /** Eigenes Symbol für den gewählten Ort; sonst füllt sich das normale. */
  filled?: LucideIcon;
}[] = [
  { views: ['chat'], key: 'nav.chat', icon: MessageCircle },
  { views: ['triggers'], key: 'nav.triggers', icon: Zap },
  {
    views: ['workspace'],
    key: 'nav.workspace',
    icon: SquareTerminal,
    filled: FilledTerminal,
  },
  { views: ['settings', 'memory', 'skills'], key: 'nav.more', icon: Ellipsis },
];

const placeOf = (view: View) => places.findIndex(({ views }) => views.includes(view));

/** Ab so vielen Pixeln wird aus einem Tippen ein Ziehen. */
const DRAG_FROM = 8;

/**
 * Navigation unten: nur Symbole, damit dem Inhalt möglichst viel Höhe bleibt. Eine Fläche
 * markiert den Ort und gleitet zum nächsten; ihre vordere Kante eilt voraus, so streckt sie
 * sich unterwegs. Zieht man auf der Leiste, folgt sie dem Finger und rastet beim Loslassen ein.
 */
export function MobileNav({
  current,
  update,
}: {
  current: View;
  /** Ob ein Update ansteht: Dann weist ein Punkt an „Mehr“ den Weg. */
  update: boolean;
}) {
  const { t } = useI18n();
  const list = useRef<HTMLDivElement>(null);
  const start = useRef<number | null>(null);
  /** Ein Ziehen endet auf einem Link; dessen Klick zählt dann nicht. */
  const dragged = useRef(false);
  /** Wo die Fläche beim Ziehen steht, in Plätzen; sonst `null`. */
  const [drag, setDrag] = useState<number | null>(null);
  const [shown, setShown] = useState({ place: placeOf(current), forward: true });
  const place = placeOf(current);
  if (shown.place !== place) setShown({ place, forward: place > shown.place });

  const at = drag ?? place;
  const nearest = Math.round(at);
  const end = (event: PointerEvent, cancelled = false) => {
    start.current = null;
    if (drag === null) return;
    event.currentTarget.releasePointerCapture(event.pointerId);
    setDrag(null);
    const target = places[nearest];
    if (cancelled || !target || nearest === place) return;
    haptic();
    navigate(target.views[0]);
  };

  return (
    <nav
      className="absolute inset-x-0 bottom-0 z-10 flex h-(--nav-height) items-start justify-center bg-linear-to-t from-background/90 to-transparent px-3 pt-0.5 md:hidden"
      aria-label={t('nav.label')}
    >
      <div
        ref={list}
        className="relative flex touch-none select-none [-webkit-touch-callout:none]"
        style={{ '--place': '4.75rem' } as CSSProperties}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          start.current = event.clientX;
          dragged.current = false;
        }}
        onPointerMove={(event) => {
          const box = list.current?.getBoundingClientRect();
          if (start.current === null || !box) return;
          if (drag === null) {
            if (Math.abs(event.clientX - start.current) < DRAG_FROM) return;
            dragged.current = true;
            event.currentTarget.setPointerCapture(event.pointerId);
          }
          const position = ((event.clientX - box.left) / box.width) * places.length - 0.5;
          setDrag(Math.min(places.length - 1, Math.max(0, position)));
        }}
        onPointerUp={end}
        onPointerCancel={(event) => {
          end(event, true);
        }}
        onClickCapture={(event) => {
          if (!dragged.current) return;
          dragged.current = false;
          event.preventDefault();
        }}
      >
        <div
          aria-hidden="true"
          className={cn(
            'absolute inset-y-0 rounded-full bg-primary/15',
            drag !== null
              ? 'transition-none'
              : shown.forward
                ? '[transition:right_200ms_ease-out,left_340ms_ease-out]'
                : '[transition:left_200ms_ease-out,right_340ms_ease-out]',
          )}
          style={{
            left: `calc(var(--place) * ${String(at)} + 0.125rem)`,
            right: `calc(var(--place) * ${String(places.length - 1 - at)} + 0.125rem)`,
          }}
        />
        {drag !== null && (
          <span
            aria-hidden="true"
            className="absolute bottom-full mb-2 grid w-(--place) justify-items-center animate-in fade-in-0 zoom-in-95"
            style={{ left: `calc(var(--place) * ${String(at)})` }}
          >
            <span className="rounded-full bg-foreground px-3 py-1 text-xs font-medium whitespace-nowrap text-background">
              {t(places[nearest]?.key ?? 'nav.chat')}
            </span>
          </span>
        )}
        {places.map(({ views: [first], key, icon, filled }, index) => {
          const chosen = index === nearest;
          const Icon = chosen ? (filled ?? icon) : icon;
          return (
            <a
              key={first}
              href={routeHref(first)}
              draggable={false}
              aria-label={t(key)}
              title={t(key)}
              aria-current={index === place ? 'page' : undefined}
              className={cn(
                'relative grid h-11 w-(--place) place-items-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
                // Der Chat trägt die Farbe des Wesens immer, damit er als Hauptort auffällt.
                chosen || first === 'chat' ? 'text-primary' : 'text-foreground/65',
              )}
              onClick={() => {
                if (index !== place) haptic();
              }}
            >
              <Icon className={cn('size-6', chosen && !filled && 'fill-current')} />
              {update && first === 'settings' && (
                <BadgeDot label={t('updates.badge')} className="absolute top-2 right-5" />
              )}
            </a>
          );
        })}
      </div>
    </nav>
  );
}
