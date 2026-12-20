import { FastifyInstance } from "fastify";
import { PrismaClient } from "../../../generated/prisma/client";
import { preparePlantConfiguration } from "../../app/utils";
import MqttService from "../../app/mqtt";
import { publishToAgrosmart } from "../../app/agrosmartUtils";
import { authorizationHeaderSchema, messageResponseSchema } from "../common.schema";
import { plantConfigBodyProperties } from "./agrosmart.schema";

const mqttClient = MqttService.getClient();

const configFields = Object.keys(plantConfigBodyProperties).filter((field) => field !== 'macAddress');
const hasPlantConfig = (body: AgrosmartBody): boolean => configFields.some((field) => body[field] !== undefined);

export function modifyAgrosmart(fastify: FastifyInstance, prisma: PrismaClient) {
    fastify.patch<{ Body: AgrosmartBody }>(
        '/agrosmart',
        {
            schema: {
                tags: ['Agrosmart'],
                summary: 'Modify a specific Agrosmart',
                description: 'Update the alias and/or the plant config of an Agrosmart. Fields not specified keep their value',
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
                            description: 'New alias. If null, the current one is kept.'
                        },
                    },
                    required: [
                        'macAddress',
                    ],
                },
                response: {
                    200: { description: 'Agrosmart modified successfully', ...messageResponseSchema },
                    401: { description: 'Unauthorized request', ...messageResponseSchema },
                    403: { description: 'The Agrosmart does not belong to the logged user', ...messageResponseSchema },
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

                const agrosmart = await prisma.agrosmart.findFirst({ where: { macAddress, username } });
                if (agrosmart == null) {
                    return reply.status(403).send({
                        success: false,
                        message: 'You don\'t have permission to modify this Agrosmart',
                    });
                }

                const data: { alias?: string; plantConfig?: PlantConfig } = {};

                if (alias != null) {
                    data.alias = alias;
                }

                if (hasPlantConfig(request.body)) {
                    // Fields that are not in the request keep the saved value
                    const payload = await preparePlantConfiguration(
                        { ...(agrosmart.plantConfig as PlantConfig), ...request.body },
                        logger,
                        reply
                    );
                    if (payload == null) {
                        return;
                    }

                    payload.type = "config";    // Add field for MQTT

                    // Send the settings here so we are sure that when agrosmart connect to broker receive
                    // this message first(not delete one in case of previously elimination)
                    await publishToAgrosmart(mqttClient, macAddress, payload, true);
                    data.plantConfig = payload;
                }

                await prisma.agrosmart.update({ where: { macAddress }, data });
            } catch (error) {
                console.log(error);
                return reply.status(500).send({
                    success: false,
                    message: 'Error during Agrosmart creation. Check log for further information',
                });
            }

            return reply.send({ success: true, message: 'Agrosmart edited!' });
        },
    );
}
