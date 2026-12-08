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
 * Revokes permissions granted directly to a user (admin only, checked here and not in the RBAC hook).
 */
export function deleteUserPermissions(fastify: FastifyInstance, prisma: PrismaClient) {
    fastify.delete(
        '/permission',
        {
            schema: {
                tags: ['Admin'],
                summary: 'Revoke permissions from a user',
                description: 'Removes permissions granted directly to a user. Permissions coming from the ' +
                    'user\'s roles are not affected, so the user may still have them. ',
                headers: adminAuthorizationHeaderSchema,
                body: userPermissionsBodySchema,
                response: {
                    200: { description: 'Permissions revoked', ...messageResponseSchema },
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
                    logger.info({ username: request.user }, 'Non-admin user tried to revoke permissions');
                    return reply.status(403).send({ success: false, message: 'Forbidden' });
                }

                const user = await prisma.user.findUnique({ where: { username }, select: { username: true } });
                if (user === null) {
                    return reply.status(404).send({ success: false, message: 'User not found' });
                }

                const { count } = await prisma.userPermission.deleteMany({
                    where: { username, permission: { in: permissions } },
                });
                logger.info({ admin: request.user, username, permissions, count }, 'Permissions revoked');

                return reply.send({
                    success: true,
                    message: `${count} permission(s) revoked`
                });
            } catch (error) {
                logger.error({ error, username, permissions }, 'Error revoking permissions');
                return reply.status(500).send({ success: false, message: 'Error revoking permissions. Check log for further information' });
            }
        },
    );
}
