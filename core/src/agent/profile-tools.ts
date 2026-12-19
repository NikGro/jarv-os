import { z } from 'zod';
import type { Place } from '@jarvos/schema';
import type { Access } from '../access.js';
import { geocode } from '../geocode.js';
import { defineTool, type AgentTool } from './provider.js';

/** Werkzeuge für das Profil der Person, mit der der Agent spricht. */
export function createProfileTools(
  access: Access,
  findPlace: (query: string, signal: AbortSignal) => Promise<Place | null> = geocode,
): AgentTool[] {
  return [
    defineTool({
      name: 'update_profile',
      description:
        'Save details of the person you are talking to in their profile, shown under "About you". Pass only what they told you: firstName and lastName (the real name; a nickname or a wish like "Sir" belongs in the user memory), birthday as YYYY-MM-DD, home as the address or town they gave you (it is looked up on OpenStreetMap; tell them so before you save it).',
      input: {
        firstName: z.string().trim().min(1).max(80).optional(),
        lastName: z.string().trim().max(80).optional(),
        birthday: z.iso.date().optional(),
        home: z.string().trim().min(2).max(300).optional(),
      },
      run: async ({ firstName, lastName, birthday, home }, context) => {
        const person = context.person ? access.person(context.person) : undefined;
        if (!person) throw new Error('This conversation belongs to nobody in particular.');
        const place = home ? await findPlace(home, context.signal) : undefined;
        if (place === null) {
          throw new Error(`No place found for "${String(home)}". Ask for a more precise address.`);
        }
        access.updateProfile(person.id, {
          ...person.profile,
          ...(firstName === undefined ? {} : { firstName }),
          ...(lastName === undefined ? {} : { lastName }),
          ...(birthday === undefined ? {} : { birthday }),
          ...(place === undefined ? {} : { home: place }),
        });
        const saved = [
          firstName || lastName ? `name ${[firstName, lastName].filter(Boolean).join(' ')}` : '',
          birthday ? `birthday ${birthday}` : '',
          place ? `home ${place.label}` : '',
        ].filter(Boolean);
        return saved.length > 0 ? `Saved ${saved.join(', ')}.` : 'Nothing to save.';
      },
    }),
  ];
}
