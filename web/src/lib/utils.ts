import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Verbindet Klassen und löst Tailwind-Konflikte auf (letzte gewinnt). */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
