import { FastifyInstance } from "fastify";
import type { PrismaClient } from '../../../generated/prisma/client';
import { Permission } from "../../../generated/prisma/enums";
import { getUserPermissions } from "../../app/permissions";

const errorSchema = {
    type: 'object',
    properties: {
        success: { type: 'boolean' },
        message: { type: 'string' },
    },
};

/**
 * Effective permissions of the logged user, used by the clients to hide what the user cannot do,
 * and their roles: clients read only the admin role from them, to show the administration section.
 * It is an auth-only route (see authHooks.ts): it must work even without USER_READ.
 */
export function getUserPermissionsRoute(fastify: FastifyInstance, prisma: PrismaClient) {
    fastify.get(
        '/user/permissions',
        {
            schema: {
                tags: ['User'],
                summary: 'Get the permissions of the logged user',
                description: 'Effective permissions (union of role permissions and direct grants) and roles of the logged user',
                headers: {
                    type: 'object',
                    properties: {
                        authorization: { type: 'string', description: 'Bearer session token' },
                    },
                    required: ['authorization'],
                },
                response: {
                    200: {
                        description: 'Permissions retrieved successfully',
                        type: 'object',
                        properties: {
                            success: { type: 'boolean' },
                            data: {
                                type: 'object',
                                properties: {
                                    permissions: {
                                        type: 'array',
                                        items: { type: 'string', enum: Object.values(Permission) },
                                    },
                                    roles: { type: 'array', items: { type: 'string' } },
                                },
                            },
                        },
                    },
                    401: { description: 'Invalid or missing session token', ...errorSchema },
                    500: { description: 'Internal server error', ...errorSchema },
                },
            },
        },
        async function handler(request, reply) {
            try {
                const [permissions, roles] = await Promise.all([
                    getUserPermissions(prisma, request.user),
                    prisma.userRole.findMany({ where: { username: request.user }, select: { roleName: true } }),
                ]);
                return reply.send({
                    success: true,
                    data: { permissions: Array.from(permissions), roles: roles.map(({ roleName }) => roleName) },
                });
            } catch (error) {
                fastify.log.error(error, 'Error retrieving user permissions');
                return reply.status(500).send({ success: false, message: 'Error retrieving user permissions' });
            }
        },
    );
}
