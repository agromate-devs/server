import type {MqttClient} from 'mqtt';
import type {InfluxDB} from '@influxdata/influxdb-client';
import type {PrismaClient} from '../../generated/prisma/client';
import {deleteAgrosmartFromMQTT} from './mqtt';
import {deleteAgrosmartFromInfluxDB} from './influxdb';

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

    mqttClient.publish(
        `agrosmart/${macAddress}/settings`,
        JSON.stringify({type: "delete", delete: true}),
        {retain: false},
    );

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
