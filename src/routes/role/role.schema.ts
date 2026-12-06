import { Permission } from "../../../generated/prisma/enums";

// Name of an existing role, used by the bodies of PATCH and DELETE /role
export const roleNameSchema = { type: 'string', minLength: 1, description: 'Name of the role' };

// A role as returned by GET /role
export const roleSchema = {
    type: 'object',
    properties: {
        name: { type: 'string' },
        description: { type: ['string', 'null'] },
        permissions: { type: 'array', items: { type: 'string', enum: Object.values(Permission) } },
        userCount: { type: 'integer', description: 'Number of users with this role' },
        protected: {
            type: 'boolean',
            description: 'Admin and default roles: they cannot be renamed or deleted, ' +
                'and the permissions of the admin role cannot be changed',
        },
    },
};
