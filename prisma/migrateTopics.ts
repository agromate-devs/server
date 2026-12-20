import 'dotenv/config';
import { publishToAgrosmart } from '../src/app/agrosmartUtils';
import MqttService from '../src/app/mqtt';
import { createPrismaClient } from '../src/app/utils';

// One-time migration to the topics that contain the MQTT username: npm run migrate-topics
// Publishes the saved configuration of every agrosmart on agrosmart/agrosmart_<mac>/settings
// and clears the retained one on the old agrosmart/<mac>/settings.

async function main() {
    const prisma = createPrismaClient();
    try {
        const agrosmarts = await prisma.agrosmart.findMany({ select: { macAddress: true, plantConfig: true } });
        const mqttClient = MqttService.getClient();
        await new Promise<void>((resolve, reject) => {
            mqttClient.once('connect', () => resolve());
            mqttClient.once('error', reject);
        });

      for (const { macAddress, plantConfig } of agrosmarts) {
            // Send config to new topic
            await publishToAgrosmart(mqttClient, macAddress, { ...(plantConfig as object), type: 'config' }, true);
            // Remove config from old topic
            await mqttClient.publishAsync(`agrosmart/${macAddress}/settings`, '', { retain: true, qos: 1 });
            console.log(`Migrated ${macAddress}`);
        }

        await mqttClient.endAsync();
        console.log(`${agrosmarts.length} agrosmarts migrated`);
    } finally {
        await prisma.$disconnect();
    }
}

main().catch((err) => {
    console.error(err);
    process.exit(1); // mqtt.js keeps trying to reconnect, so the process would never end
});
