import { FastifyInstance } from "fastify";
import type { PrismaClient } from '../../../generated/prisma/client';
import MqttService from "../../app/mqtt";
import InfluxDBConnector from "../../app/influxdb";
import FirebaseService, { notifyUser } from "../../app/firebase";
import { removeAgrosmart, removeAgrosmartLeftovers } from "../../app/agrosmartUtils";
import { authorizationHeaderSchema, messageResponseSchema } from "../common.schema";

const mqttClient = MqttService.getClient();
const influxClient = InfluxDBConnector.getClient();

const DAY_MS = 24 * 60 * 60 * 1000;

const inactiveAgrosmartSchema = {
    type: 'object',
    properties: {
        macAddress: { type: 'string' },
        username: { type: 'string' },
        lastSeen: { type: 'string', format: 'date-time' },
    },
};

const orphanAgrosmartSchema = {
    type: 'object',
    properties: {
        macAddress: { type: 'string' },
        lastSeen: { type: 'string', format: 'date-time' },
    },
};

/**
 * Time of the last message of every device that wrote on InfluxDB (within the bucket retention), by MAC address.
 */
async function getLastSeen(): Promise<Map<string, Date>> {
    const bucket = process.env.INFLUX_BUCKET;
    if (bucket == null) {
        throw new Error("Missing bucket in env");
    }

    // last() per series first (cheap), then the most recent one of each device
    const query = `from(bucket: "${bucket}")
                    |> range(start: 0)
                    |> filter(fn: (r) => r._measurement == "mqtt_consumer" and exists r.id)
                    |> last()
                    |> group(columns: ["id"])
                    |> sort(columns: ["_time"])
                    |> last(column: "_time")
                    |> keep(columns: ["id", "_time"])`;

    const rows = await InfluxDBConnector.getQueryClient().collectRows<{ id: string, _time: string }>(query);
    return new Map(rows.map((row) => [row.id, new Date(row._time)]));
}

/**
 * Cleans up the inactive agrosmarts of every user (permission DELETE_INACTIVE). Meant to be called by a cron job
 * with a user that has only this permission:
 * - agrosmarts silent for at least `days` days are deleted (database, broker, InfluxDB);
 * - agrosmarts silent for at least `warnDays` days get a push notification to the owner;
 * - devices with metrics on InfluxDB but without a database row (orphans) are always cleaned up;
 * - agrosmarts that never wrote on InfluxDB are left alone.
 */
export function deleteInactiveAgrosmarts(fastify: FastifyInstance, prisma: PrismaClient) {
    fastify.delete(
        '/delete_inactive',
        {
            schema: {
                tags: ['Agrosmart'],
                summary: 'Clean up inactive Agrosmarts',
                description: 'Deletes the Agrosmarts that sent no message for `days` days and warns the owners of those ' +
                    'silent for `warnDays` days with a push notification. Metrics on InfluxDB of devices that are not in ' +
                    'the database are always deleted. Agrosmarts that never sent a message are ignored. With `dryRun` ' +
                    '(default: env INACTIVE_CLEANUP_DRY_RUN) nothing is deleted or notified, the response only lists the devices.',
                headers: authorizationHeaderSchema,
                querystring: {
                    type: 'object',
                    properties: {
                        days: { type: 'integer', minimum: 0, default: 7, description: 'Days without messages before deletion' },
                        warnDays: { type: 'integer', minimum: 0, default: 5, description: 'Days without messages before the warning' },
                        dryRun: { type: 'boolean', description: 'Only list what would be done' },
                    },
                },
                response: {
                    200: {
                        description: 'Cleanup done (or simulated with dryRun)',
                        type: 'object',
                        properties: {
                            success: { type: 'boolean' },
                            message: { type: 'string' },
                            data: {
                                type: 'object',
                                properties: {
                                    dryRun: { type: 'boolean' },
                                    deleted: { type: 'array', items: inactiveAgrosmartSchema },
                                    warned: { type: 'array', items: inactiveAgrosmartSchema },
                                    orphans: { type: 'array', items: orphanAgrosmartSchema },
                                    failed: { type: 'array', items: { type: 'string' }, description: 'MAC addresses whose cleanup failed' },
                                },
                            },
                        },
                    },
                    400: { description: 'Invalid query', ...messageResponseSchema },
                    401: { description: 'Invalid or missing session token', ...messageResponseSchema },
                    403: { description: 'The logged user has no DELETE_INACTIVE permission', ...messageResponseSchema },
                    500: { description: 'Internal server error', ...messageResponseSchema },
                },
            },
        },
        async function handler(request, reply) {
            const logger = request.server.log;
            const query = request.query as { days: number, warnDays: number, dryRun?: boolean };
            const { days, warnDays } = query;
            const dryRun = query.dryRun ?? process.env.INACTIVE_CLEANUP_DRY_RUN == "true";

            try {
                if (warnDays > days) {
                    return reply.status(400).send({ success: false, message: 'warnDays must not be greater than days' });
                }

                const lastSeen = await getLastSeen();
                const agrosmarts = await prisma.agrosmart.findMany({ select: { macAddress: true, alias: true, username: true } });
                const now = Date.now();

                const deleted: { macAddress: string, username: string, lastSeen: Date }[] = [];
                const warned: { macAddress: string, username: string, lastSeen: Date }[] = [];
                const failed: string[] = [];

                for (const agrosmart of agrosmarts) {
                    const seen = lastSeen.get(agrosmart.macAddress);
                    lastSeen.delete(agrosmart.macAddress);
                    if (seen === undefined) {
                        // Never wrote on InfluxDB (or not within the retention): ignored
                        continue;
                    }

                    const silentDays = Math.floor((now - seen.getTime()) / DAY_MS);
                    const entry = { macAddress: agrosmart.macAddress, username: agrosmart.username, lastSeen: seen };

                    if (silentDays >= days) {
                        deleted.push(entry);
                        if (dryRun) {
                            continue;
                        }
                        try {
                            await removeAgrosmart(prisma, mqttClient, influxClient, agrosmart.macAddress);
                            logger.info(entry, 'Inactive agrosmart deleted');
                        } catch (error) {
                            failed.push(agrosmart.macAddress);
                            logger.error({ error, ...entry }, 'Error deleting inactive agrosmart');
                        }
                    } else if (silentDays >= warnDays) {
                        warned.push(entry);
                        if (dryRun) {
                            continue;
                        }
                        const name = agrosmart.alias || agrosmart.macAddress;
                        const daysLeft = days - silentDays;
                        try {
                            await notifyUser(prisma, FirebaseService.getMessaging(), agrosmart.username, {
                                title: `${name} is offline`,
                                body: `${name} has not sent data for ${silentDays} days: it will be removed in ${daysLeft} ${daysLeft == 1 ? 'day' : 'days'}`,
                                data: { type: 'agrosmart_offline', id: agrosmart.macAddress, days: String(daysLeft) },
                            }, (level, msg) => logger[level](msg));
                        } catch (error) {
                            logger.error({ error, ...entry }, 'Error warning the owner of an inactive agrosmart');
                        }
                    }
                }

                // What is left in lastSeen has metrics on InfluxDB but no database row
                const orphans = Array.from(lastSeen).map(([macAddress, seen]) => ({ macAddress, lastSeen: seen }));
                if (!dryRun) {
                    for (const orphan of orphans) {
                        try {
                            await removeAgrosmartLeftovers(mqttClient, influxClient, orphan.macAddress);
                            logger.info(orphan, 'Orphan agrosmart data deleted');
                        } catch (error) {
                            failed.push(orphan.macAddress);
                            logger.error({ error, ...orphan }, 'Error deleting orphan agrosmart data');
                        }
                    }
                }

                logger.info({ username: request.user, dryRun, deleted: deleted.length, warned: warned.length, orphans: orphans.length, failed: failed.length },
                    'Inactive agrosmart cleanup done');

                return reply.send({
                    success: failed.length === 0,
                    message: dryRun ? 'Dry run: nothing was changed' : 'Cleanup done',
                    data: { dryRun, deleted, warned, orphans, failed },
                });
            } catch (error) {
                logger.error({ error }, 'Error during inactive agrosmart cleanup');
                return reply.status(500).send({ success: false, message: 'Error during cleanup. Check log for further information' });
            }
        },
    );
}
