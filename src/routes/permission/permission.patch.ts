import { FastifyInstance } from "fastify";
import type { PrismaClient } from '../../../generated/prisma/client';
import { isAdmin } from "../../app/permissions";
import {
    adminAuthorizationHeaderSchema,
    userPermissionsBodySchema,
    type UserPermissionsBody,
} from "./permission.schema";
import { messageResponseSchema } from "../common.schema";

/**
 * Grants extra permissions directly to a user (admin only, checked here and not in the RBAC hook).
 */
export function addUserPermissions(fastify: FastifyInstance, prisma: PrismaClient) {
    fastify.patch(
        '/permission',
        {
            schema: {
                tags: ['Admin'],
                summary: 'Grant permissions to a user',
                description: 'Adds permissions granted directly to a user, on top of those of their roles. ' +
                    'Already granted permissions are ignored.',
                headers: adminAuthorizationHeaderSchema,
                body: userPermissionsBodySchema,
                response: {
                    200: { description: 'Permissions granted', ...messageResponseSchema },
                    400: { description: 'Invalid body', ...messageResponseSchema },
                    401: { description: 'Invalid or missing session token', ...messageResponseSchema },
                    403: { description: 'The logged user is not an admin', ...messageResponseSchema },
                    404: { description: 'User not found', ...messageResponseSchema },
                    500: { description: 'Internal server error', ...messageResponseSchema },
                },
            },
        },
        async function handler(request, reply) {
            const logger = request.server.log;
            const { username, permissions } = request.body as UserPermissionsBody;

            try {
                if (!await isAdmin(prisma, request.user)) {
                    logger.info({ username: request.user }, 'Non-admin user tried to grant permissions');
                    return reply.status(403).send({ success: false, message: 'Forbidden' });
                }

                const user = await prisma.user.findUnique({ where: { username }, select: { username: true } });
                if (user === null) {
                    return reply.status(404).send({ success: false, message: 'User not found' });
                }

                await prisma.$transaction(permissions.map((permission) => prisma.userPermission.upsert({
                    where: { username_permission: { username, permission } },
                    create: { username, permission },
                    update: {}, // Skip duplicates
                })));
                logger.info({ admin: request.user, username, permissions }, 'Permissions granted');

                return reply.send({
                    success: true,
                    message: 'Permissions granted'
                });
            } catch (error) {
                logger.error({ error, username, permissions }, 'Error granting permissions');
                return reply.status(500).send({ success: false, message: 'Error granting permissions. Check log for further information' });
            }
        },
    );
}
