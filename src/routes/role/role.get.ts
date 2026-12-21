import { FastifyInstance } from "fastify";
import type { PrismaClient } from '../../../generated/prisma/client';
import { isAdmin, isProtectedRole } from "../../app/permissions";
import { adminAuthorizationHeaderSchema } from "../permission/permission.schema";
import { messageResponseSchema } from "../common.schema";
import { roleSchema } from "./role.schema";

/**
 * Lists every role with its permissions and number of users (admin only, checked here and not in the RBAC hook).
 */
export function getRoles(fastify: FastifyInstance, prisma: PrismaClient) {
    fastify.get(
        '/role',
        {
            schema: {
                tags: ['Admin'],
                summary: 'List the roles',
                description: 'Returns every role, sorted by name, with its permissions and number of users.',
                headers: adminAuthorizationHeaderSchema,
                response: {
                    200: {
                        description: 'Roles retrieved',
                        type: 'object',
                        properties: {
                            success: { type: 'boolean' },
                            data: {
                                type: 'object',
                                properties: {
                                    roles: { type: 'array', items: roleSchema },
                                },
                            },
                        },
                    },
                    401: { description: 'Invalid or missing session token', ...messageResponseSchema },
                    403: { description: 'The logged user is not an admin', ...messageResponseSchema },
                    500: { description: 'Internal server error', ...messageResponseSchema },
                },
            },
        },
        async function handler(request, reply) {
            const logger = request.server.log;

            try {
                if (!await isAdmin(prisma, request.user)) {
                    logger.info({ username: request.user }, 'Non-admin user tried to list the roles');
                    return reply.status(403).send({ success: false, message: 'Forbidden' });
                }

                const roles = await prisma.role.findMany({
                    orderBy: { name: 'asc' },
                    select: {
                        name: true,
                        description: true,
                        permissions: { select: { permission: true } },
                        _count: { select: { users: true } },
                    },
                });

                return reply.send({
                    success: true,
                    data: {
                        roles: roles.map((role) => ({
                            name: role.name,
                            description: role.description,
                            permissions: role.permissions.map(({ permission }) => permission),
                            userCount: role._count.users,
                            protected: isProtectedRole(role.name),
                        })),
                    },
                });
            } catch (error) {
                logger.error({ error }, 'Error listing roles');
                return reply.status(500).send({ success: false, message: 'Error listing roles. Check log for further information' });
            }
        },
    );
}
