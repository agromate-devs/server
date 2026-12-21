import { Permission } from "../../../generated/prisma/enums";
import { authorizationHeaderSchema } from "../common.schema";

// Header of the admin routes: the session must belong to a user with the admin role
export const adminAuthorizationHeaderSchema = {
    ...authorizationHeaderSchema,
    properties: {
        authorization: { type: 'string', description: 'Bearer session token of an admin' },
    },
};

export const permissionListSchema = {
    type: 'array',
    minItems: 1,
    uniqueItems: true,
    items: { type: 'string', enum: Object.values(Permission) },
};

// Body shared by PATCH and DELETE /permission
export const userPermissionsBodySchema = {
    type: 'object',
    properties: {
        username: { type: 'string', description: 'User whose direct permissions are changed' },
        permissions: permissionListSchema,
    },
    required: ['username', 'permissions'],
    additionalProperties: false,
};

export type UserPermissionsBody = {
    username: string;
    permissions: Permission[];
};
