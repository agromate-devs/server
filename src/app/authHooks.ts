import { FastifyInstance, HTTPMethods } from "fastify";
import { validateAndExtractUsername } from "./utils";
import { getUserPermissions, resolveRoutePermission } from "./permissions";
import type { PrismaClient } from "../../generated/prisma/client";
import type { Permission } from "../../generated/prisma/enums";

// Full paths of the routes, and of the files in public/, that need no authentication
const noAuthRoutes = ["/login", "/register", "/forgot_password", "/reset_password.html", "/reset_password", "/telemetry", "/version.txt", "/agrosmart.bin", "/turn", "/health"];

// Routes that only need a valid session, without a specific permission ("/*" = static files from public/)
// "/permission", "/role", "/users" and "/user_role" are admin-only: the admin role is checked in their handlers
const authOnlyRoutes = ["/logout", "/user/permissions", "/permission", "/role", "/users", "/user_role", "/*"];

function isPublicRoute(routeUrl: string, requestUrl: string = routeUrl): boolean {
    // Swagger UI registers many routes under /docs (/docs/json, /docs/static/*, ...): all of them are public.
    // Check the route and not the request, which the client controls: "/docs/../<file>" must not skip the authentication
    return routeUrl.startsWith('/docs') || noAuthRoutes.includes(requestUrl.split('?')[0]);
}

/**
 * Must be called before registering plugins and routes: the onRoute hook only sees routes registered after it.
 */
export function setAuthHooks(fastify: FastifyInstance, prisma: PrismaClient): void {
    fastify.decorateRequest('user', '');

    // Resolve once, at startup, the permission required by each route
    fastify.addHook('onRoute', (routeOptions) => {
        const url = routeOptions.url;
        // OPTIONS routes are the CORS preflight handlers of @fastify/cors, always public
        if (!url || isPublicRoute(url) || routeOptions.method === 'OPTIONS') {
            return;
        }
        if (authOnlyRoutes.includes(url)) {
            routeOptions.config = { ...routeOptions.config, authOnly: true };
            return;
        }

        const methods = (Array.isArray(routeOptions.method) ? routeOptions.method : [routeOptions.method]) as HTTPMethods[];
        const permissions: Partial<Record<HTTPMethods, Permission>> = { ...routeOptions.config?.permissions };
        for (const method of methods) {
            permissions[method] = resolveRoutePermission(url, method);
        }
        routeOptions.config = { ...routeOptions.config, permissions };
    });

    fastify.addHook('onRequest', async (req, reply) => {
        const url = req.routeOptions.url;
        // No matching route (404) or CORS preflight (answered by @fastify/cors)
        if (url === undefined || req.method === 'OPTIONS' || isPublicRoute(url, req.url)) {
            return;
        }

        const username = await validateAndExtractUsername(req, reply, prisma);
        if (username === null) {
            return;
        }
        req.user = username;

        const config = req.routeOptions.config;
        if (config.authOnly) {
            return;
        }
        const required = config.permissions?.[req.method as HTTPMethods];
        if (required === undefined) {
            // Should never happen: every non-public route gets a permission in onRoute
            req.log.error({ url, method: req.method }, 'Route without a resolved permission');
            return reply.status(403).send({ success: false, message: 'Forbidden' });
        }
        const permissions = await getUserPermissions(prisma, username);
        if (!permissions.has(required)) {
            req.log.info({ username, required }, 'Missing permission');
            return reply.status(403).send({ success: false, message: 'Forbidden: missing permission' });
        }
    });
}
