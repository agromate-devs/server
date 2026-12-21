import { FastifyInstance } from "fastify";
import type { PrismaClient } from '../../../generated/prisma/client';
import { isAdmin, isProtectedRole } from "../../app/permissions";
import { adminAuthorizationHeaderSchema } from "../permission/permission.schema";
import { messageResponseSchema } from "../common.schema";
import { roleNameSchema } from "./role.schema";

/**
 * Deletes a role that isn't assigned to any user (admin only, checked here and not in the RBAC hook).
 */
export function deleteRole(fastify: FastifyInstance, prisma: PrismaClient) {
    fastify.delete(
        '/role',
        {
            schema: {
                tags: ['Admin'],
                summary: 'Delete a role',
                description: 'Deletes a role and its permissions. Roles still assigned to some user ' +
                    'and protected roles (admin, default role) cannot be deleted.',
                headers: adminAuthorizationHeaderSchema,
                body: {
                    type: 'object',
                    properties: { name: roleNameSchema },
                    required: ['name'],
                    additionalProperties: false,
                },
                response: {
                    200: { description: 'Role deleted', ...messageResponseSchema },
                    400: { description: 'Invalid body', ...messageResponseSchema },
                    401: { description: 'Invalid or missing session token', ...messageResponseSchema },
                    403: { description: 'The logged user is not an admin', ...messageResponseSchema },
                    404: { description: 'Role not found', ...messageResponseSchema },
                    409: { description: 'Protected role, or role assigned to some user', ...messageResponseSchema },
                    500: { description: 'Internal server error', ...messageResponseSchema },
                },
            },
        },
        async function handler(request, reply) {
            const logger = request.server.log;
            const { name } = request.body as { name: string };

            try {
                if (!await isAdmin(prisma, request.user)) {
                    logger.info({ username: request.user }, 'Non-admin user tried to delete a role');
                    return reply.status(403).send({ success: false, message: 'Forbidden' });
                }

                const role = await prisma.role.findUnique({
                    where: { name },
                    select: { _count: { select: { users: true } } },
                });
                if (role === null) {
                    return reply.status(404).send({ success: false, message: 'Role not found' });
                }
                if (isProtectedRole(name)) {
                    return reply.status(409).send({ success: false, message: 'Protected role' });
                }
                if (role._count.users > 0) {
                    return reply.status(409).send({ success: false, message: 'The role is assigned to some users' });
                }

                // RolePermission rows are deleted by the cascade
                await prisma.role.delete({ where: { name } });
                logger.info({ admin: request.user, name }, 'Role deleted');

                return reply.send({ success: true, message: 'Role deleted' });
            } catch (error) {
                // P2003: assigned to a user between the check and the delete (UserRole is onDelete: Restrict)
                // @ts-ignore
                if (error.code === 'P2003') {
                    return reply.status(409).send({ success: false, message: 'The role is assigned to some users' });
                }
                logger.error({ error, name }, 'Error deleting role');
                return reply.status(500).send({ success: false, message: 'Error deleting role. Check log for further information' });
            }
        },
    );
}
