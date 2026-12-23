import { objectsOfKind } from '@jarvos/sdk';
import { defaultCreatureColor } from '@jarvos/theme';
import { LoaderCircle } from 'lucide-react';
import { Component, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useJarvState } from '@/jarv';
import { Creature2D } from '@/creature/Creature2D';
import type { GestureCue } from '@/creature/gesture';
import type { Mood } from '@/creature/mood';
import { defaultLook, type RigLook } from '@/creature/three/look';
import type { Stage } from '@/creature/three/stage';

import { FOLLOW_SIZE } from '@/creature/gaze';

// three.js wird erst geladen, wenn das erste Wesen erscheint; nur bei fehlendem WebGL gilt 2D.
let loading: Promise<Stage | null> | undefined;
let loaded: Stage | null | undefined;
function loadStage(): Promise<Stage | null> {
  loading ??= import('@/creature/three/stage')
    .then(({ getStage }) => getStage())
    .catch(() => null)
    .then((stage) => {
      loaded = stage;
      return stage;
    });
  return loading;
}

export function useStage(): Stage | null | undefined {
  const [stage, setStage] = useState(loaded);
  useEffect(() => {
    if (stage !== undefined) return;
    let current = true;
    void loadStage().then((result) => {
      if (current) setStage(result);
    });
    return () => {
      current = false;
    };
  }, [stage]);
  return stage;
}

/** Fällt der 3D-Teil aus, zeigt die Oberfläche die 2D-Figur, statt mit ihm unterzugehen. */
class Fallback extends Component<
  { children: ReactNode; fallback: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    console.warn('Das Wesen wird in 2D gezeigt', error);
  }

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** Farbe und Aussehen aus dem Baukasten; das Aussehen als Text, damit ein neuer Sync-Stand
 * mit gleichem Aussehen nichts neu baut. */
export function useLook(): { color: string; look: string } {
  const { objects } = useJarvState();
  const data = objectsOfKind(objects, 'creature')[0]?.data;
  if (!data) return { color: defaultCreatureColor, look: JSON.stringify(defaultLook) };
  const { shape, eyes, glasses, texture, accessories, glassesColor, accessoryColor } = data;
  return {
    color: data.color,
    look: JSON.stringify({
      shape,
      eyes,
      glasses,
      texture,
      accessories,
      glassesColor,
      accessoryColor,
    } satisfies RigLook),
  };
}

/** Form und Augen für die 2D-Figur. */
function useFlatLook(): Pick<RigLook, 'shape' | 'eyes'> {
  const { look } = useLook();
  const { shape, eyes } = JSON.parse(look) as RigLook;
  return { shape, eyes };
}

/**
 * Das Wesen: in 3D mit Fell, wo WebGL verfügbar ist, sonst als 2D-Figur.
 * Die Stimmung bestimmt Haltung, Gesicht und Begleitzeichen; Gesten legen sich kurz darüber.
 */
function Creature3D({
  mood = 'awake',
  size = 36,
  label,
  still = false,
  cue = null,
}: {
  mood?: Mood;
  /** Eine Geste, die sich kurz über die Stimmung legt. */
  cue?: GestureCue | null;
  size?: number;
  /** Beschriftung für Screenreader; ohne gilt das Wesen als Schmuck. */
  label?: string;
  /** Ohne Bewegung, z. B. bei älteren Nachrichten im Verlauf. */
  still?: boolean;
}) {
  const stage = useStage();
  const { color, look } = useLook();
  const canvas = useRef<HTMLCanvasElement>(null);
  const follow = size >= FOLLOW_SIZE;
  const flat = useFlatLook();

  // Aussehen zuerst, damit schon das erste Bild stimmt (Effekte laufen in dieser Reihenfolge).
  useLayoutEffect(() => {
    stage?.setLook(JSON.parse(look) as RigLook);
    stage?.setColor(color);
  }, [stage, look, color]);

  // Vor dem ersten Bild anmelden, damit eine neue Leinwand nicht kurz leer bleibt.
  useLayoutEffect(() => {
    const element = canvas.current;
    if (!stage || !element) return;
    stage.add({ canvas: element, mood, still, follow, cue });
    return () => {
      stage.remove(element);
    };
    // Stimmung und Ruhe werden unten nachgereicht, ohne neu anzumelden.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  useEffect(() => {
    const element = canvas.current;
    if (stage && element) stage.update({ canvas: element, mood, still, follow, cue });
  }, [stage, mood, still, follow, cue]);

  if (stage === undefined)
    return (
      <span
        className="grid shrink-0 place-items-center text-primary"
        style={{ width: size, height: size }}
        {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
      >
        <LoaderCircle className="size-2/5 motion-safe:animate-spin" aria-hidden="true" />
      </span>
    );
  if (!stage)
    return (
      <Creature2D
        look={flat}
        mood={mood}
        size={size}
        still={still}
        gesture={cue?.gesture ?? null}
        {...(label ? { label } : {})}
      />
    );

  return (
    <canvas
      ref={canvas}
      className="creature-3d"
      style={{ width: size, height: size }}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    />
  );
}

/** Das Wesen, wo immer es in der Oberfläche auftaucht. */
export function Creature(props: Parameters<typeof Creature3D>[0]) {
  const { mood, size, still, cue, label } = props;
  const flat = useFlatLook();
  return (
    <Fallback
      fallback={
        <Creature2D
          look={flat}
          mood={mood ?? 'awake'}
          size={size ?? 36}
          still={still ?? false}
          gesture={cue?.gesture ?? null}
          {...(label ? { label } : {})}
        />
      }
    >
      <Creature3D {...props} />
    </Fallback>
  );
}
