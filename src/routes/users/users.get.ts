import { FastifyInstance } from "fastify";
import type { PrismaClient } from '../../../generated/prisma/client';
import { Permission } from "../../../generated/prisma/enums";
import { isAdmin } from "../../app/permissions";
import { adminAuthorizationHeaderSchema } from "../permission/permission.schema";
import { messageResponseSchema } from "../common.schema";

/**
 * Lists the users with their roles and direct permissions (admin only, checked here and not in the RBAC hook).
 */
export function getUsers(fastify: FastifyInstance, prisma: PrismaClient) {
    fastify.get<{ Querystring: { search?: string } }>(
        '/users',
        {
            schema: {
                tags: ['Admin'],
                summary: 'List the users',
                description: 'Returns the users, sorted by username, with their roles and the permissions granted ' +
                    'directly to them. The effective permissions are these plus those of the roles (see GET /role).',
                headers: adminAuthorizationHeaderSchema,
                querystring: {
                    type: 'object',
                    properties: {
                        search: { type: 'string', description: 'Only users whose username or email contains this text' },
                    },
                },
                response: {
                    200: {
                        description: 'Users retrieved',
                        type: 'object',
                        properties: {
                            success: { type: 'boolean' },
                            data: {
                                type: 'object',
                                properties: {
                                    users: {
                                        type: 'array',
                                        items: {
                                            type: 'object',
                                            properties: {
                                                username: { type: 'string' },
                                                email: { type: 'string' },
                                                roles: { type: 'array', items: { type: 'string' } },
                                                permissions: {
                                                    type: 'array',
                                                    description: 'Permissions granted directly to the user',
                                                    items: { type: 'string', enum: Object.values(Permission) },
                                                },
                                            },
                                        },
                                    },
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
            const search = request.query.search?.trim();

            try {
                if (!await isAdmin(prisma, request.user)) {
                    logger.info({ username: request.user }, 'Non-admin user tried to list the users');
                    return reply.status(403).send({ success: false, message: 'Forbidden' });
                }

                const users = await prisma.user.findMany({
                    where: search ? {
                        OR: [{ username: { contains: search } }, { email: { contains: search } }],
                    } : undefined,
                    orderBy: { username: 'asc' },
                    select: {
                        username: true,
                        email: true,
                        roles: { select: { roleName: true }, orderBy: { roleName: 'asc' } },
                        permissions: { select: { permission: true } },
                    },
                });

                return reply.send({
                    success: true,
                    data: {
                        users: users.map((user) => ({
                            username: user.username,
                            email: user.email,
                            roles: user.roles.map(({ roleName }) => roleName),
                            permissions: user.permissions.map(({ permission }) => permission),
                        })),
                    },
                });
            } catch (error) {
                logger.error({ error, search }, 'Error listing users');
                return reply.status(500).send({ success: false, message: 'Error listing users. Check log for further information' });
            }
        },
    );
}
