import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '../../../generated/prisma/client';
import { addRole } from "./role.post";
import { getRoles } from "./role.get";
import { editRole } from "./role.patch";
import { deleteRole } from "./role.delete";

export function registerRoleRoutes(fastify: FastifyInstance, prisma: PrismaClient) {
    addRole(fastify, prisma);
    getRoles(fastify, prisma);
    editRole(fastify, prisma);
    deleteRole(fastify, prisma);
}
