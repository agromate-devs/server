import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '../../../generated/prisma/client';
import { setUserRoles } from "./user_role.put";

export function registerUserRoleRoutes(fastify: FastifyInstance, prisma: PrismaClient) {
    setUserRoles(fastify, prisma);
}
