import {FastifyBaseLogger, FastifyInstance} from "fastify";
import type { PrismaClient } from "../../../generated/prisma/client";
import MqttService from "../../app/mqtt";
import { agrosmartTopic, BrokerUnavailableError, publishToAgrosmart } from "../../app/agrosmartUtils";
import { authorizationHeaderSchema, messageResponseSchema } from "../common.schema";

// Subset of commands that can be triggered from this route
const CONTROL_ACTIONS = ["update", "info", "reboot", "water_cycle"];
type ControlAction = typeof CONTROL_ACTIONS[number];

const INFO_TIMEOUT_MS = 15000;

interface AgrosmartControlPostBody {
    macAddress: string;
    action: string;
}

interface ControlResponse {
    success: boolean;
    message: string;
}

const mqttClient = MqttService.getClient();

const isControlAction = (action: string): boolean => CONTROL_ACTIONS.includes(action);

function waitForMessage(topic: string, timeoutMs: number): Promise<string> {
    return new Promise((resolve, reject) => {
        const onMessage = (receivedTopic: string, message: Buffer) => {
            if (receivedTopic !== topic) return;
            cleanup();
            resolve(message.toString());
        };
        const timeout = setTimeout(() => {
            cleanup();
            reject(new Error("Timeout waiting for Agrosmart info response"));
        }, timeoutMs);
        const cleanup = () => {
            clearTimeout(timeout);
            mqttClient.removeListener('message', onMessage);
        };

        mqttClient.on('message', onMessage);
    });
}

async function handleInfoAction(logger: FastifyBaseLogger, macAddress: string): Promise<ControlResponse> {
    const infoTopic = agrosmartTopic(macAddress, 'info');
    if (!mqttClient.connected) {  // The subscribe would wait for the reconnection
        throw new BrokerUnavailableError();
    }

    try {
        await mqttClient.subscribeAsync(infoTopic, { qos: 1 });
    } catch (err: any) {
        throw new Error(`Failed to subscribe to info topic: ${err.message}`);
    }

    try {
        const [info] = await Promise.all([
            waitForMessage(infoTopic, INFO_TIMEOUT_MS),
            publishToAgrosmart(mqttClient, macAddress, { type: "info" }, false),
        ]);
        return { success: true, message: info };
    } finally {
        await mqttClient.unsubscribeAsync(infoTopic).catch(() => {
            logger.error(`Can't unsubscribe infoTopic: ${infoTopic}`);
        });
    }
}

async function handleCommandAction(macAddress: string, action: ControlAction): Promise<ControlResponse> {
    await publishToAgrosmart(mqttClient, macAddress, { type: action }, false);
    return { success: true, message: `Agrosmart ${action} action sent successfully` };
}

export function agrosmartControlPost(fastify: FastifyInstance, prisma: PrismaClient) {
    fastify.post<{ Body: AgrosmartControlPostBody }>(
        '/agrosmart_control',
        {
            schema: {
                tags: ['Agrosmart'],
                summary: 'Control agrosmart',
                description: 'Send an action (update, info, reboot or water_cycle) to an Agrosmart. '
                    + 'water_cycle runs now an irrigation with the configured water quantity and reschedules the next one',
                headers: authorizationHeaderSchema,
                body: {
                    type: 'object',
                    properties: {
                        macAddress: { type: 'string' },
                        action: {
                            type: 'string',
                            enum: CONTROL_ACTIONS,
                            description: "Action to perform on the Agrosmart"
                        },
                    },
                    required: ['macAddress', 'action'],
                },
                response: {
                    200: {
                        description: 'Action executed successfully',
                        type: 'object',
                        properties: {
                            success: { type: 'boolean' },
                            message: { type: 'string' },
                            data: {
                                type: 'object',
                                description: 'Response data from Agrosmart (only for info action)',
                                additionalProperties: true,
                            },
                        },
                    },
                    400: { description: 'Invalid action', ...messageResponseSchema },
                    401: { description: 'Unauthorized request', ...messageResponseSchema },
                    403: { description: 'The Agrosmart does not belong to the logged user', ...messageResponseSchema },
                    500: { description: 'Error during agrosmart communication', ...messageResponseSchema },
                },
            },
        },
        async function handler(request, reply) {
            const { macAddress, action } = request.body;

            if (!isControlAction(action)) {
                return reply.status(400).send({
                    success: false,
                    message: `Invalid action '${action}'. Valid actions are: ${CONTROL_ACTIONS.join(", ")}`,
                });
            }

            try {
                const agrosmart = await prisma.agrosmart.findFirst({ where: { macAddress, username: request.user } });
                if (agrosmart == null) {
                    return reply.status(403).send({
                        success: false,
                        message: 'You don\'t have permission to control this Agrosmart',
                    });
                }

                const response = action === "info"
                    ? await handleInfoAction(fastify.log, macAddress)
                    : await handleCommandAction(macAddress, action);
                return reply.send(response);
            } catch (error: any) {
                fastify.log.error(error);
                const errorMessage = error?.message || 'Error during Agrosmart action. Check log for further information';
                return reply.status(500).send({
                    success: false,
                    message: errorMessage,
                });
            }
        },
    );
}
