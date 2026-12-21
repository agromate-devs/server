import { FastifyInstance } from "fastify";
import type { PrismaClient } from '../../../generated/prisma/client';
import type { Permission } from "../../../generated/prisma/enums";
import { ADMIN_ROLE, isAdmin, isProtectedRole } from "../../app/permissions";
import { adminAuthorizationHeaderSchema, permissionListSchema } from "../permission/permission.schema";
import { messageResponseSchema } from "../common.schema";
import { roleNameSchema } from "./role.schema";

type EditRoleBody = {
    name: string;
    newName?: string;
    description?: string | null;
    permissions?: Permission[];
};

/**
 * Edits a role: name, description and permissions (admin only, checked here and not in the RBAC hook).
 */
export function editRole(fastify: FastifyInstance, prisma: PrismaClient) {
    fastify.patch(
        '/role',
        {
            schema: {
                tags: ['Admin'],
                summary: 'Edit a role',
                description: 'Changes the name, the description and/or the permissions of a role. ' +
                    'The given permissions replace the current ones; omitted fields are unchanged. ' +
                    'Protected roles (admin, default role) cannot be renamed, and the permissions of the admin role cannot be changed.',
                headers: adminAuthorizationHeaderSchema,
                body: {
                    type: 'object',
                    properties: {
                        name: roleNameSchema,
                        newName: { type: 'string', minLength: 1, description: 'New unique name of the role' },
                        description: { type: ['string', 'null'], description: 'New description, null to remove it' },
                        permissions: permissionListSchema,
                    },
                    required: ['name'],
                    additionalProperties: false,
                },
                response: {
                    200: { description: 'Role updated', ...messageResponseSchema },
                    400: { description: 'Invalid body', ...messageResponseSchema },
                    401: { description: 'Invalid or missing session token', ...messageResponseSchema },
                    403: { description: 'The logged user is not an admin', ...messageResponseSchema },
                    404: { description: 'Role not found', ...messageResponseSchema },
                    409: { description: 'Protected role, or a role with the new name already exists', ...messageResponseSchema },
                    500: { description: 'Internal server error', ...messageResponseSchema },
                },
            },
        },
        async function handler(request, reply) {
            const logger = request.server.log;
            const { name, newName, description, permissions } = request.body as EditRoleBody;

            try {
                if (!await isAdmin(prisma, request.user)) {
                    logger.info({ username: request.user }, 'Non-admin user tried to edit a role');
                    return reply.status(403).send({ success: false, message: 'Forbidden' });
                }

                const role = await prisma.role.findUnique({
                    where: { name },
                    select: { permissions: { select: { permission: true } } },
                });
                if (role === null) {
                    return reply.status(404).send({ success: false, message: 'Role not found' });
                }
                if (newName !== undefined && newName !== name && isProtectedRole(name)) {
                    return reply.status(409).send({ success: false, message: 'Protected role' });
                }
                if (permissions !== undefined && name === ADMIN_ROLE) {
                    return reply.status(409).send({ success: false, message: 'The permissions of the admin role cannot be changed' });
                }

                // Only the differences: the permissions not in the list are removed, the missing ones added.
                // A single update with nested writes runs in one transaction, and the rename cascades to
                // RolePermission and UserRole (onUpdate: Cascade). Undefined fields are left unchanged
                const current = new Set(role.permissions.map(({ permission }) => permission));
                await prisma.role.update({
                    where: { name },
                    data: {
                        name: newName,
                        description,
                        permissions: permissions === undefined ? undefined : {
                            deleteMany: { permission: { notIn: permissions } },
                            create: permissions
                                .filter((permission) => !current.has(permission))
                                .map((permission) => ({ permission })),
                        },
                    },
                });
                logger.info({ admin: request.user, name, newName, description, permissions }, 'Role updated');

                return reply.send({ success: true, message: 'Role updated' });
            } catch (error) {
                // @ts-ignore
                if (error.code === 'P2002') {
                    return reply.status(409).send({ success: false, message: 'Role already exists' });
                }
                logger.error({ error, name, newName, permissions }, 'Error editing role');
                return reply.status(500).send({ success: false, message: 'Error editing role. Check log for further information' });
            }
        },
    );
}
