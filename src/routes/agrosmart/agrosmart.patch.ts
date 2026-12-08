import { FastifyInstance } from "fastify";
import { PrismaClient } from "../../../generated/prisma/client";
import { preparePlantConfiguration } from "../../app/utils";
import MqttService from "../../app/mqtt";
import { authorizationHeaderSchema, messageResponseSchema } from "../common.schema";
import { plantConfigBodyProperties } from "./agrosmart.schema";

const mqttClient = MqttService.getClient();

export function modifyAgrosmart(fastify: FastifyInstance, prisma: PrismaClient) {
    fastify.patch<{ Body: AgrosmartBody }>(
        '/agrosmart',
        {
            schema: {
                tags: ['Agrosmart'],
                summary: 'Modify a specific Agrosmart',
                description: 'Modify a specific Agrosmart to a update plant config or set an alias',
                headers: authorizationHeaderSchema,
                body: {
                    type: 'object',
                    properties: {
                        ...plantConfigBodyProperties,
                        // Unlike POST, these fields can also be null
                        targetHumidity: { type: ['number', 'null'] },
                        lightIntensity: { type: ['number', 'null'] },
                        temperatureMin: { type: ['number', 'null'] },
                        temperatureMax: { type: ['number', 'null'] },
                        lightColor: { type: 'string', nullable: true },
                        alias: {
                            type: 'string',
                            nullable: true,
                            description: 'If alias is specified, configuration attributes will be ignored.'
                        },
                    },
                    required: [
                        'macAddress',
                    ],
                },
                response: {
                    200: { description: 'Agrosmart modified successfully', ...messageResponseSchema },
                    401: { description: 'Unauthorized request', ...messageResponseSchema },
                    500: { description: 'Error during agrosmart modification', ...messageResponseSchema },
                },
            },
        },
        async function handler(request, reply) {
            try {
                const username = request.user;

                const logger = request.server.log;
                const {
                    macAddress,
                    alias
                } = request.body;

                let agrosmart;
                if (alias != null) {
                    agrosmart = await prisma.agrosmart.update({
                        where: {
                            macAddress
                        },
                        data: {
                            alias
                        }
                    });
                } else {
                    const payload = await preparePlantConfiguration(request.body, logger, reply);
                    if (payload == null) {
                        return;
                    }

                    payload.type = "config";    // Add field for MQTT

                    // Send the settings here so we are sure that when agrosmart connect to broker receive
                    // this message first(not delete one in case of previously elimination)
                    mqttClient.publish(
                        `agrosmart/${macAddress}/settings`,
                        JSON.stringify(payload),
                        { retain: true }
                    );

                    agrosmart = await prisma.agrosmart.update({
                        where: {
                            macAddress,
                            username
                        },
                        data: {
                            plantConfig: payload
                        }
                    });
                }

                if (agrosmart == null) {
                    return reply.status(403).send({
                        success: false,
                        message: 'You don\'t have permission to modify this Agrosmart',
                    });
                }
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