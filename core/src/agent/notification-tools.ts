import { z } from 'zod';
import type { Notifications } from '../notifications.js';
import { defineTool, type AgentTool } from './provider.js';

/** Der Agent kann den Nutzer von sich aus benachrichtigen, auch ohne Ereignis. */
export function createNotificationTools(notifications: Notifications): AgentTool[] {
  return [
    defineTool({
      name: 'notify_user',
      description:
        "Send the user a notification on all their devices. Replies to heartbeat, schedule and webhook events already notify the user, so use this only for something that must reach the user outside of such a reply, e.g. when a long task finishes. Mark it urgent only if it cannot wait until the user's quiet hours end.",
      input: {
        title: z.string().min(1).max(200),
        body: z.string().max(1000),
        urgent: z.boolean().optional(),
      },
      run: ({ title, body, urgent }) => {
        notifications.notify({ title, body, source: 'agent', urgent: urgent ?? false });
        return 'Notification sent.';
      },
    }),
  ];
}
