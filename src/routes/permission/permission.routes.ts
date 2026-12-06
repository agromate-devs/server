import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '../../../generated/prisma/client';
import { addUserPermissions } from "./permission.patch";
import { deleteUserPermissions } from "./permission.delete";

export function registerPermissionRoutes(fastify: FastifyInstance, prisma: PrismaClient) {
    addUserPermissions(fastify, prisma);
    deleteUserPermissions(fastify, prisma);
}
