import { useEffect } from 'react';
import { nativeApp, shareCreature } from '@/app/native';
import { useLook, useStage } from '@/creature/Creature';
import type { RigLook } from '@/creature/three/look';
import { useSingle } from '@/jarv';

/** Kantenlänge in Pixeln: In der Ladeansicht ist es 132 Punkte groß, bei dreifacher Auflösung. */
const PIXELS = 396;

/** Hält das Wesen in der Ladeansicht der iPhone-App auf dem Stand des eigenen. */
export function useCreaturePicture(): void {
  const known = useSingle('creature') !== undefined;
  const { color, look } = useLook();
  const stage = useStage();
  useEffect(() => {
    if (!nativeApp() || !stage || !known) return;
    stage.setLook(JSON.parse(look) as RigLook);
    stage.setColor(color);
    void stage.picture(PIXELS).then(shareCreature);
  }, [stage, known, color, look]);
}
