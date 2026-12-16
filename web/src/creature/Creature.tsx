import { objectsOfKind } from '@jarvos/sdk';
import { defaultCreatureColor } from '@jarvos/theme';
import { useEffect, useRef, useState } from 'react';
import { useJarvState } from '../jarv.js';
import { Creature2D } from './Creature2D.js';
import type { GestureCue } from './gesture.js';
import type { Mood } from './mood.js';
import type { Stage } from './three/stage.js';

/** Ab dieser Größe folgen die Augen dem Zeiger. */
const FOLLOW_SIZE = 56;

// three.js wird erst geladen, wenn das erste Wesen erscheint; bis dahin und ohne WebGL gilt 2D.
let loading: Promise<Stage | null> | undefined;
let loaded: Stage | null | undefined;
function loadStage(): Promise<Stage | null> {
  loading ??= import('./three/stage.js')
    .then(({ getStage }) => getStage())
    .catch(() => null)
    .then((stage) => {
      loaded = stage;
      return stage;
    });
  return loading;
}

function useStage(): Stage | null | undefined {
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

/**
 * Das Wesen: in 3D mit Fell, wo WebGL verfügbar ist, sonst als 2D-Figur.
 * Die Stimmung bestimmt Haltung, Gesicht und Begleitzeichen; Gesten legen sich kurz darüber.
 */
export function Creature({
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
  const { objects } = useJarvState();
  const color = objectsOfKind(objects, 'creature')[0]?.data.color ?? defaultCreatureColor;
  const canvas = useRef<HTMLCanvasElement>(null);
  const follow = size >= FOLLOW_SIZE;

  useEffect(() => {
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

  useEffect(() => {
    stage?.setColor(color);
  }, [stage, color]);

  if (!stage)
    return (
      <Creature2D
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
