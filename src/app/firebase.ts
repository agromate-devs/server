import fs from 'fs';
import {cert, initializeApp} from 'firebase-admin/app';
import {getMessaging, Messaging} from 'firebase-admin/messaging';
import type {PrismaClient} from '../../generated/prisma/client';

export const FIREBASE_SERVICE_ACCOUNT_PATH = './firebase-service-account.json';

export type NotifyLogLevel = 'debug' | 'info' | 'warn' | 'error';
export type NotifyLogger = (level: NotifyLogLevel, msg: string) => void;

export interface PushNotification {
    title: string;
    body: string;
    data: Record<string, string>; // FCM data values must be strings
}

class FirebaseService {
    private static messaging: Messaging | null = null;

    /**
     * Returns the FCM client, or null if ALERT_DRY_RUN is enabled or the service account file is missing
     */
    public static getMessaging(): Messaging | null {
        if (!FirebaseService.messaging) {
            if (process.env.ALERT_DRY_RUN == "true" || !fs.existsSync(FIREBASE_SERVICE_ACCOUNT_PATH)) {
                return null;
            }
            const app = initializeApp({credential: cert(FIREBASE_SERVICE_ACCOUNT_PATH)});
            FirebaseService.messaging = getMessaging(app);
        }
        return FirebaseService.messaging;
    }
}

export default FirebaseService;

/**
 * Sends the notification to every FID and returns the FIDs that FCM reported as invalid.
 */
export async function sendPushNotification(messaging: Messaging, fids: string[], notification: PushNotification) {
    const response = await messaging.sendEachForMulticast({
        fids,
        notification: {
            title: notification.title,
            body: notification.body,
        },
        data: notification.data,
        android: {priority: 'high'},
        apns: {payload: {aps: {sound: 'default'}}},
    });

    const invalidFids: string[] = [];
    const errors: string[] = [];
    response.responses.forEach((r, i) => {
        if (r.success || !r.error) {
            return;
        }
        if (r.error.code == 'messaging/installation-id-not-registered') {
            invalidFids.push(fids[i]);
        } else {
            errors.push(`${r.error.code}: ${r.error.message}`);
        }
    });

    return {successCount: response.successCount, invalidFids, errors};
}

/**
 * Sends a notification to every FCM installation of the user and deletes the FIDs that FCM reports as invalid.
 * With messaging null (dry run) the notification is only logged.
 */
export async function notifyUser(
    prisma: PrismaClient,
    messaging: Messaging | null,
    username: string,
    notification: PushNotification,
    log: NotifyLogger,
) {
    const fids = (await prisma.fcmInstallation.findMany({where: {username}, select: {fid: true}}))
        .map((i) => i.fid);

    if (fids.length === 0) {
        log('debug', `Notification "${notification.title}" not sent: user ${username} has no FID`);
        return;
    }

    if (!messaging) {
        log('info', `[dry run] Notification to ${username} (${fids.length} FIDs): ${notification.body}`);
        return;
    }

    const result = await sendPushNotification(messaging, fids, notification);
    log('info', `Notification "${notification.title}" sent to ${username}: ${result.successCount}/${fids.length} delivered`);

    if (result.errors.length > 0) {
        log('warn', `FCM errors for ${username}: ${result.errors.join(', ')}`);
    }
    if (result.invalidFids.length > 0) {
        await prisma.fcmInstallation.deleteMany({where: {fid: {in: result.invalidFids}}});
        log('info', `Removed ${result.invalidFids.length} invalid FIDs of ${username}`);
    }
}
