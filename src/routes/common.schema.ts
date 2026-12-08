// Schemas shared by the routes of several resources

// Response without data, used for success and error responses: spread it next to the description of the status code
export const messageResponseSchema = {
    type: 'object',
    properties: {
        success: { type: 'boolean' },
        message: { type: 'string' },
    },
};

// Header of the routes that require a session (see authHooks.ts)
export const authorizationHeaderSchema = {
    type: 'object',
    properties: {
        authorization: { type: 'string', description: 'Bearer session token' },
    },
    required: ['authorization'],
};
