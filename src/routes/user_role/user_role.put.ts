import { FastifyInstance } from "fastify";
import type { PrismaClient } from '../../../generated/prisma/client';
import { ADMIN_ROLE, isAdmin } from "../../app/permissions";
import { adminAuthorizationHeaderSchema } from "../permission/permission.schema";
import { messageResponseSchema } from "../common.schema";

type SetUserRolesBody = {
    username: string;
    roles: string[];
};

/**
 * Replaces the roles of a user (admin only, checked here and not in the RBAC hook).
 */
export function setUserRoles(fastify: FastifyInstance, prisma: PrismaClient) {
    fastify.put(
        '/user_role',
        {
            schema: {
                tags: ['Admin'],
                summary: 'Set the roles of a user',
                description: 'The given roles replace the current roles of the user (an empty list removes them all). ' +
                    'Direct permissions are not affected. An admin cannot remove the admin role from themselves, ' +
                    'so there is always at least one admin.',
                headers: adminAuthorizationHeaderSchema,
                body: {
                    type: 'object',
                    properties: {
                        username: { type: 'string', description: 'User whose roles are changed' },
                        roles: {
                            type: 'array',
                            uniqueItems: true,
                            items: { type: 'string', minLength: 1 },
                            description: 'Names of the roles',
                        },
                    },
                    required: ['username', 'roles'],
                    additionalProperties: false,
                },
                response: {
                    200: { description: 'Roles updated', ...messageResponseSchema },
                    400: { description: 'Invalid body or unknown role', ...messageResponseSchema },
                    401: { description: 'Invalid or missing session token', ...messageResponseSchema },
                    403: { description: 'The logged user is not an admin', ...messageResponseSchema },
                    404: { description: 'User not found', ...messageResponseSchema },
                    409: { description: 'The admin tried to remove the admin role from themselves', ...messageResponseSchema },
                    500: { description: 'Internal server error', ...messageResponseSchema },
                },
            },
        },
        async function handler(request, reply) {
            const logger = request.server.log;
            const { username, roles } = request.body as SetUserRolesBody;

            try {
                if (!await isAdmin(prisma, request.user)) {
                    logger.info({ username: request.user }, 'Non-admin user tried to set the roles of a user');
                    return reply.status(403).send({ success: false, message: 'Forbidden' });
                }

                const user = await prisma.user.findUnique({
                    where: { username },
                    select: { roles: { select: { roleName: true } } },
                });
                if (user === null) {
                    return reply.status(404).send({ success: false, message: 'User not found' });
                }
                if (username === request.user && !roles.includes(ADMIN_ROLE)) {
                    return reply.status(409).send({ success: false, message: 'You cannot remove the admin role from yourself' });
                }

                // Only the roles to add must be checked: the current ones exist (UserRole is onDelete: Restrict)
                const current = new Set(user.roles.map(({ roleName }) => roleName));
                const added = roles.filter((role) => !current.has(role));
                if (added.length > 0) {
                    const existing = await prisma.role.findMany({ where: { name: { in: added } }, select: { name: true } });
                    if (existing.length !== added.length) {
                        const found = new Set(existing.map(({ name }) => name));
                        const unknown = added.filter((role) => !found.has(role));
                        return reply.status(400).send({ success: false, message: `Unknown roles: ${unknown.join(', ')}` });
                    }
                }

                // Only the differences: the roles not in the list are removed, the missing ones added.
                // A single update with nested writes runs in one transaction
                const removed = user.roles.some(({ roleName }) => !roles.includes(roleName));
                if (added.length > 0 || removed) {
                    await prisma.user.update({
                        where: { username },
                        data: {
                            roles: {
                                deleteMany: { roleName: { notIn: roles } },
                                create: added.map((roleName) => ({ roleName })),
                            },
                        },
                    });
                }
                logger.info({ admin: request.user, username, roles }, 'User roles updated');

                return reply.send({ success: true, message: 'Roles updated' });
            } catch (error) {
                // P2003: a role was deleted between the check and the insert
                // @ts-ignore
                if (error.code === 'P2003') {
                    return reply.status(400).send({ success: false, message: 'Unknown role' });
                }
                logger.error({ error, username, roles }, 'Error setting user roles');
                return reply.status(500).send({ success: false, message: 'Error setting user roles. Check log for further information' });
            }
        },
    );
}
