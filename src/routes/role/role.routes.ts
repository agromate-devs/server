import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '../../../generated/prisma/client';
import { addRole } from "./role.post";

export function registerRoleRoutes(fastify: FastifyInstance, prisma: PrismaClient) {
    addRole(fastify, prisma);
}
