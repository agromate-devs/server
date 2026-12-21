import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '../../../generated/prisma/client';
import { getUsers } from "./users.get";

export function registerUsersRoutes(fastify: FastifyInstance, prisma: PrismaClient) {
    getUsers(fastify, prisma);
}
