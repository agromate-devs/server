import { FastifyInstance } from "fastify";
import type { PrismaClient } from '../../../generated/prisma/client';
import type { Permission } from "../../../generated/prisma/enums";
import { isAdmin } from "../../app/permissions";
import { adminAuthorizationHeaderSchema, permissionListSchema } from "../permission/permission.schema";
import { messageResponseSchema } from "../common.schema";

/**
 * Creates a new role with the given permissions (admin only, checked here and not in the RBAC hook).
 */
export function addRole(fastify: FastifyInstance, prisma: PrismaClient) {
    fastify.post(
        '/role',
        {
            schema: {
                tags: ['Admin'],
                summary: 'Create a role',
                description: 'Creates a new role with the given permissions.',
                headers: adminAuthorizationHeaderSchema,
                body: {
                    type: 'object',
                    properties: {
                        name: { type: 'string', minLength: 1, description: 'Unique name of the role' },
                        description: { type: 'string', description: 'Optional description of the role' },
                        permissions: permissionListSchema,
                    },
                    required: ['name', 'permissions'],
                    additionalProperties: false,
                },
                response: {
                    200: { description: 'Role created', ...messageResponseSchema },
                    400: { description: 'Invalid body', ...messageResponseSchema },
                    401: { description: 'Invalid or missing session token', ...messageResponseSchema },
                    403: { description: 'The logged user is not an admin', ...messageResponseSchema },
                    409: { description: 'Role already exists', ...messageResponseSchema },
                    500: { description: 'Internal server error', ...messageResponseSchema },
                },
            },
        },
        async function handler(request, reply) {
            const logger = request.server.log;
            const { name, description, permissions } = request.body as {
                name: string;
                description?: string;
                permissions: Permission[];
            };

            try {
                if (!await isAdmin(prisma, request.user)) {
                    logger.info({ username: request.user }, 'Non-admin user tried to create a role');
                    return reply.status(403).send({ success: false, message: 'Forbidden' });
                }

                await prisma.role.create({
                    data: {
                        name,
                        description,
                        permissions: { create: permissions.map((permission) => ({ permission })) },
                    },
                });
                logger.info({ admin: request.user, name, permissions }, 'Role created');

                return reply.send({ success: true, message: 'Role created' });
            } catch (error) {
                // @ts-ignore
                if (error.code === 'P2002') {
                    return reply.status(409).send({ success: false, message: 'Role already exists' });
                }
                logger.error({ error, name, permissions }, 'Error creating role');
                return reply.status(500).send({ success: false, message: 'Error creating role. Check log for further information' });
            }
        },
    );
}
