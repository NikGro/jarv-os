import { announcementsOf, objectsOfKind, previewText } from '@jarvos/sdk';
import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { chooseRoute, createClient, whenOnline } from './connection';
import { t } from './i18n';
import { isNewer } from './routes';
import { announcedUntil, loadPairing, markAnnounced } from './storage';

/**
 * Ohne Apple-Pushes (die App kommt über SideStore) fragt die App selbst nach: iOS weckt
 * sie im Hintergrund, sie verbindet sich kurz, zeigt neue Nachrichten, mit denen Jarv
 * sich von selbst meldet, als Mitteilung des Handys und trennt sich wieder.
 */
const TASK = 'jarvos-notifications';

/** Meldet die Nachrichten, mit denen Jarv sich seit dem letzten Mal gemeldet hat. */
export async function announceNew(): Promise<void> {
  const pairing = await loadPairing();
  if (!pairing) return;
  const route = await chooseRoute(pairing);
  if (!route) return;
  const client = createClient(pairing, route);
  try {
    await whenOnline(client);
    const since = await announcedUntil();
    const { objects } = client.state;
    const name = objectsOfKind(objects, 'creature')[0]?.data.name ?? t('app.name');
    const all = announcementsOf(objects);
    for (const message of all.filter((m) => isNewer(m.updatedAt, since)).reverse()) {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: name,
          body: previewText(message.data.text),
          data: { conversationId: message.data.conversationId },
        },
        trigger: null,
      });
    }
    const newest = all[0];
    if (newest) await markAnnounced(newest.updatedAt);
  } finally {
    client.close();
  }
}

TaskManager.defineTask(TASK, async () => {
  try {
    await announceNew();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

/** Meldet die Hintergrundabfrage bei iOS an (etwa alle 15 Minuten, iOS entscheidet). */
export async function registerBackgroundCheck(): Promise<void> {
  const status = await BackgroundTask.getStatusAsync();
  if (status !== BackgroundTask.BackgroundTaskStatus.Available) return;
  if (await TaskManager.isTaskRegisteredAsync(TASK)) return;
  await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: 15 });
}

// Ist die App offen, sieht man Neues dort; Mitteilungen braucht es dann nicht.
Notifications.setNotificationHandler({
  handleNotification: () =>
    Promise.resolve({
      shouldShowBanner: false,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
});
