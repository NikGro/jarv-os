import { CreatureShape } from '@jarvos/schema';
import { describe, expect, it } from 'vitest';
import { path, silhouette, silhouettePath } from '@/creature/silhouette';

describe('silhouette', () => {
  it.each(CreatureShape.options)(
    '%s umschließt Mitte und Augen und passt auf die Bühne',
    (shape) => {
      const outline = silhouette(shape);
      expect(outline.inside(0, 0)).toBe(true);
      for (const side of [-1, 1]) {
        expect(outline.inside(side * outline.face.spread, outline.face.y)).toBe(true);
      }
      expect(outline.top).toBeGreaterThan(0.5);
      expect(outline.bottom).toBeLessThan(-0.5);
      expect(outline.width).toBeLessThan(1.35);
      for (let i = 0; i < 36; i++)
        expect(outline.radius((i / 36) * Math.PI * 2)).toBeLessThan(1.35);
    },
  );

  it('weichgezeichneter Abstand bleibt innen negativ und nah am genauen', () => {
    const { distance, softDistance } = silhouette('round');
    expect(softDistance(0, 0)).toBeLessThan(0);
    expect(Math.abs(softDistance(0, 0) - distance(0, 0))).toBeLessThan(0.2);
    expect(softDistance(1.4, 0)).toBeGreaterThan(0);
  });

  it('zeichnet einen geschlossenen Pfad und rundet Zahlen', () => {
    expect(silhouettePath('heart', 50, 50, 40)).toMatch(/^M[\d. ]+(L[\d. -]+)+Z$/);
    expect(path`M${1.23456} ${-2}Z`).toBe('M1.23 -2Z');
  });
});
