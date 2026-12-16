import type { CreatureLook } from '@jarvos/schema';

// Bewusst ohne three.js, damit die Oberfläche das Aussehen kennt, ohne den 3D-Teil zu laden.

/** Was vom Aussehen das Modell bestimmt; die Farbe kommt getrennt über `setColor`. */
export type RigLook = Omit<CreatureLook, 'color'>;

export const defaultLook: RigLook = {
  shape: 'round',
  ears: 'pointed',
  eyes: 'shiny',
  glasses: 'none',
  texture: 'fluffy',
  accessories: [],
};
