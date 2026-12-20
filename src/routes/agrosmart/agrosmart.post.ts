import { FastifyInstance } from "fastify";
import { PrismaClient } from "@prisma/client/extension";
import { preparePlantConfiguration } from "../../app/utils";
import MqttService from "../../app/mqtt";
import { publishToAgrosmart } from "../../app/agrosmartUtils";
import { authorizationHeaderSchema, messageResponseSchema } from "../common.schema";
import { plantConfigBodyProperties } from "./agrosmart.schema";

const mqttClient = MqttService.getClient();

export function addAgrosmart(fastify: FastifyInstance, prisma: PrismaClient) {
    fastify.post<{ Body: AgrosmartBody }>(
        '/agrosmart',
        {
            schema: {
                tags: ['Agrosmart'],
                summary: 'Register a new Agrosmart to a specific user',
                description: 'Create a new agrosmart entry in the database and associate it with a user',
                headers: authorizationHeaderSchema,
                body: {
                    type: 'object',
                    properties: {
                        ...plantConfigBodyProperties,
                        espPassword: { type: 'string' },
                        plantID: { type: 'string' },
                    },
                    required: [
                        'macAddress',
                        'espPassword',
                        'plantID',
                        'targetHumidity',
                        'lightIntensity',
                        'temperatureMin',
                        'temperatureMax',
                        'lightDuration',
                        'lightColor',
                        'isTimeBasedIrrigationEnabled',
                        'isTimeBasedHumidificationEnabled'
                    ],
                },
                response: {
                    200: { description: 'Agrosmart created successfully', ...messageResponseSchema },
                    401: { description: 'Unauthorized request', ...messageResponseSchema },
                    500: { description: 'Error during agrosmart creation', ...messageResponseSchema },
                },
            },
        },
        async function handler(request, reply) {
            try {
                const logger = request.server.log;
                const {
                    macAddress,
                    espPassword,
                    plantID
                } = request.body;

                const payload = await preparePlantConfiguration(request.body, logger, reply);
                if (payload == null) {
                    return;
                }


                if (plantID == null || espPassword == null) {
                    return reply.status(500).send({
                        success: false,
                        message: 'Missing plant ID or espPassword',
                    });
                }

                await prisma.agrosmart.create({
                    data: {
                        username: request.user,
                        macAddress,
                        plantID: +plantID,
                        plantConfig: payload
                    },
                });

                payload.type = "config";    // Add field for MQTT

                // Send the settings here so we are sure that when agrosmart connect to broker receive
                // this message first(not delete one in case of previously elimination)
                try {
                    await publishToAgrosmart(mqttClient, macAddress, payload, true);
                } catch (error) {
                    // Don't leave an agrosmart without configuration: the user can pair it again
                    await prisma.agrosmart.delete({ where: { macAddress } });
                    throw error;
                }

                const mqttUsername = "agrosmart_" + macAddress;
                const mqttACL = {
                    "commands": [
                        {
                            "command": "createClient",
                            "username": mqttUsername,
                            "password": espPassword,
                            "roles": [
                                { "rolename": "agrosmart", "priority": 1 }
                            ]
                        }
                    ]
                }

                mqttClient.publish('$CONTROL/dynamic-security/v1', JSON.stringify(mqttACL));
            } catch (error) {
                console.log(error);
                return reply.status(500).send({
                    success: false,
                    message: 'Error during Agrosmart creation. Check log for further information',
                });
            }

            return reply.send({ success: true, message: 'Agrosmart created!' });
        },
    );
}
