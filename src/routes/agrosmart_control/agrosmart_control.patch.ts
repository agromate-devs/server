import { FastifyInstance } from "fastify";
import type { PrismaClient } from "../../../generated/prisma/client";
import MqttService from "../../app/mqtt";
import { publishToAgrosmart } from "../../app/agrosmartUtils";
import { authorizationHeaderSchema, messageResponseSchema } from "../common.schema";

interface AgrosmartControlBody { // Private interface of this endpoint, not exported to app.d.ts
    macAddress: string;
    hydrate: number | null;
    humidify: number | null;
}

const mqttClient = MqttService.getClient();

export function agrosmartControl(fastify: FastifyInstance, prisma: PrismaClient) {
    fastify.patch<{ Body: AgrosmartControlBody }>(
        '/agrosmart_control',
        {
            schema: {
                tags: ['Agrosmart'],
                summary: 'Control Agrosmart',
                description: 'Control Agrosmart irrigation and humidification. Default values to false',
                headers: authorizationHeaderSchema,
                body: {
                    type: 'object',
                    properties: {
                        macAddress: { type: 'string' },
                        hydrate: {
                            type: ['number', 'null'],
                            description: "Duration in minutes of hydration. Set to null or 0 make Agrosmart ignore this field"
                        },
                        humidify: {
                            type: ['number', 'null'],
                            description: "Duration in minutes of humidification. Set to null or 0 make Agrosmart ignore this field",
                        },
                    },
                    required: [
                        'macAddress'
                    ],
                },
                response: {
                    200: { description: 'Agrosmart controlled successfully', ...messageResponseSchema },
                    401: { description: 'Unauthorized request', ...messageResponseSchema },
                    403: { description: 'The Agrosmart does not belong to the logged user', ...messageResponseSchema },
                    500: { description: 'Error during agrosmart communication', ...messageResponseSchema },
                },
            },
        },
        async function handler(request, reply) {
            try {
                let {
                    macAddress,
                    hydrate,
                    humidify,
                } = request.body;

                const agrosmart = await prisma.agrosmart.findFirst({ where: { macAddress, username: request.user } });
                if (agrosmart == null) {
                    return reply.status(403).send({
                        success: false,
                        message: 'You don\'t have permission to control this Agrosmart',
                    });
                }

                if (humidify == null) {
                    humidify = 0;
                }

                if (hydrate == null) {
                    hydrate = 0;
                }

                // Avoid to send a useless MQTT message if both are false
                if (!humidify && !hydrate) {
                    return reply.send({ success: true, message: 'Agrosmart controlled successfully' });
                }

                await publishToAgrosmart(mqttClient, macAddress, { type: "control", hydrate, humidify }, false);

            } catch (error) {
                console.log(error);
                return reply.status(500).send({
                    success: false,
                    message: 'Error during Agrosmart control. Check log for further information',
                });
            }

            return reply.send({ success: true, message: 'Agrosmart controlled successfully!' });
        },
    );
}
