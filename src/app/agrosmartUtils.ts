import type {MqttClient} from 'mqtt';
import type {InfluxDB} from '@influxdata/influxdb-client';
import type {PrismaClient} from '../../generated/prisma/client';
import {deleteAgrosmartFromMQTT} from './mqtt';
import {deleteAgrosmartFromInfluxDB} from './influxdb';

/**
 * Get topic of an agrosmart based on the channel that you wanna reach.
 */
export function agrosmartTopic(macAddress: string, channel: 'settings' | 'info') {
    return `agrosmart/agrosmart_${macAddress}/${channel}`;
}

/** The server is not connected to the MQTT broker: routes send this message to the user. */
export class BrokerUnavailableError extends Error {
    constructor() {
        super('MQTT broker not reachable, try again later');
    }
}

/**
 * Sends a message to an agrosmart on its settings topic. Resolves when the broker has received it, which doesn't
 * mean that the device did: it may be offline.
 * Retain only the configuration: a retained command would run again at every reconnection.
 */
export async function publishToAgrosmart(mqttClient: MqttClient, macAddress: string, payload: object, retain: boolean) {
    if (!mqttClient.connected) {  // Avoid sending request to MQTT.js queue since server isn't available
        throw new BrokerUnavailableError();
    }
    await mqttClient.publishAsync(agrosmartTopic(macAddress, 'settings'), JSON.stringify(payload), {retain, qos: 1});
}

/**
 * Removes an agrosmart everywhere: database row, delete command to the device,
 * broker client agrosmart_<mac> and its metrics on InfluxDB.
 * With username set, only an agrosmart of that user is deleted (Prisma error P2025 otherwise).
 */
export async function removeAgrosmart(
    prisma: PrismaClient,
    mqttClient: MqttClient,
    influxClient: InfluxDB,
    macAddress: string,
    username?: string,
) {
    await prisma.agrosmart.delete({
        where: username === undefined ? {macAddress} : {macAddress, username},
    });

    // The row is already deleted: a broker error must not stop the cleanup
    try {
        await publishToAgrosmart(mqttClient, macAddress, {type: "delete", delete: true}, false);
    } catch (error) {
        console.error(`Can't send the delete command to agrosmart ${macAddress}`, error);
    }

    await removeAgrosmartLeftovers(mqttClient, influxClient, macAddress);
}

/**
 * Removes what is left of an agrosmart that has no database row: broker client and InfluxDB metrics.
 * Deleting a broker client that does not exist is harmless.
 */
export async function removeAgrosmartLeftovers(mqttClient: MqttClient, influxClient: InfluxDB, macAddress: string) {
    await deleteAgrosmartFromMQTT(macAddress, mqttClient);
    await deleteAgrosmartFromInfluxDB(macAddress, influxClient);
}
