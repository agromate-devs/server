import { Permission } from "../../../generated/prisma/enums";

// Response without data, used for success and error responses
export const messageResponseSchema = {
    type: 'object',
    properties: {
        success: { type: 'boolean' },
        message: { type: 'string' },
    },
};

export const authorizationHeaderSchema = {
    type: 'object',
    properties: {
        authorization: { type: 'string', description: 'Bearer session token of an admin' },
    },
    required: ['authorization'],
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
