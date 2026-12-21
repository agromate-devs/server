import type {FastifyInstance} from 'fastify';
import {PrismaClient} from "@prisma/client/extension";
import { authorizationHeaderSchema, messageResponseSchema } from "../common.schema";
import { plantSchema } from "./plant.schema";

export function getPlants(fastify: FastifyInstance, prisma: PrismaClient) {
    fastify.get(
        '/plants',
        {
            schema: {
                tags: ['Plants'],
                summary: 'Get all plants',
                description: 'Retrieve a list of all available plants',
                headers: authorizationHeaderSchema,
                response: {
                    200: {
                        description: 'Successfully retrieved plants',
                        type: 'object',
                        properties: {
                            success: {type: 'boolean'},
                            data: {type: 'array', items: plantSchema},
                        },
                    },
                    401: { description: 'Unauthorized request', ...messageResponseSchema },
                    500: { description: 'Error fetching plants', ...messageResponseSchema },
                },
            },
        },
        async function handler(request, reply) {
            try {
                const plants = await prisma.plant.findMany();
                return reply.send({success: true, data: plants});
            } catch (error) {
                return reply.status(500).send({
                    success: false,
                    message: 'Error fetching plants. Check log for further information',
                });
            }
        },
    );
}