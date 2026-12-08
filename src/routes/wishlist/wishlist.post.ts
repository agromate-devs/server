import {FastifyInstance} from "fastify";
import type {PrismaClient} from '../../../generated/prisma/client';
import { authorizationHeaderSchema, messageResponseSchema } from "../common.schema";

export function addPlantToWishlist(fastify: FastifyInstance, prisma: PrismaClient) {
    fastify.post(
        '/wishlist',
        {
            schema: {
                tags: ['Wishlist'],
                summary: 'Add plant to the user Wishlist',
                description: 'Add plant to the user Wishlist',
                headers: authorizationHeaderSchema,
                body: {
                    type: 'object',
                    properties: {
                        plantId: {
                            type: 'string',
                            description: 'ID of the plant that will be added to the user wishlist'
                        },
                    },
                    required: ['plantId'],
                },
                response: {
                    200: { description: 'Plant successfully added', ...messageResponseSchema },
                    401: { description: 'Unauthorized request', ...messageResponseSchema },
                    409: { description: 'Plant already exists in the user Wishlist', ...messageResponseSchema },
                    500: { description: 'Internal server error', ...messageResponseSchema },
                },
            },
        },
        async function handler(request, reply) {
            const username = request.user;

            const logger = request.server.log;
            const {plantId} = request.body as {
                plantId: number;
            };


            try {
                logger.info({username, plantId}, 'Adding plant to wishlist');
                await prisma.wishlist.create({
                    data: {
                        username,
                        id: +plantId
                    },
                });
                logger.info({username, plantId}, 'Plant successfully added to wishlist');
            } catch (error) {
                // @ts-ignore
                if (error.code === 'P2002') {
                    logger.info({username, plantId}, 'Plant already exists in wishlist');
                    return reply.status(409).send({
                        success: false,
                        message: 'Plant already exists in the user Wishlist'
                    });
                }
                logger.error({error, username, plantId}, 'Error during wishlist modification');
                return reply.status(500).send({
                    success: false,
                    message: 'Error during wishlist modification. Check log for further information',
                });
            }

            return reply.send({success: true, message: 'Plant added to the user Wishlist!'});
        },
    );
}