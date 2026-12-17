import { z } from 'zod';
import type { Access } from '../access.js';
import { defineTool, type AgentTool } from './provider.js';

/** Werkzeuge für das Profil der Person, mit der der Agent spricht. */
export function createProfileTools(access: Access): AgentTool[] {
  return [
    defineTool({
      name: 'set_name',
      description:
        'Save the real name of the person you are talking to in their profile: only the name itself, e.g. firstName "Niklas". How they like to be addressed (a nickname, "Sir") belongs in the user memory, not here. Leave lastName out if you do not know it.',
      input: {
        firstName: z.string().trim().min(1).max(80),
        lastName: z.string().trim().max(80).optional(),
      },
      run: ({ firstName, lastName }, context) => {
        const person = context.person ? access.person(context.person) : undefined;
        if (!person) throw new Error('This conversation belongs to nobody in particular.');
        access.updateProfile(person.id, {
          ...person.profile,
          firstName,
          ...(lastName === undefined ? {} : { lastName }),
        });
        return `Saved the name ${[firstName, lastName].filter(Boolean).join(' ')}.`;
      },
    }),
  ];
}
