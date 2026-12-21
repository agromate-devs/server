import 'dotenv/config';
import { createPrismaClient } from '../src/app/utils';
import { ADMIN_ROLE } from '../src/app/permissions';

// Grants the admin role to an existing user: npm run make-admin -- <username>
// The user's other roles and direct permissions are left untouched.

async function main(): Promise<number> {
    const username = process.argv[2];
    if (!username) {
        console.error('Usage: npm run make-admin -- <username>');
        return 1;
    }

    const prisma = createPrismaClient();
    try {
        const user = await prisma.user.findUnique({ where: { username } });
        if (!user) {
            console.error(`User "${username}" not found`);
            return 1;
        }

        // upsert: running it twice on the same user is a no-op
        await prisma.userRole.upsert({
            where: { username_roleName: { username, roleName: ADMIN_ROLE } },
            create: { username, roleName: ADMIN_ROLE },
            update: {},
        });
        console.log(`User "${username}" is now ${ADMIN_ROLE}`);
        return 0;
    } finally {
        await prisma.$disconnect();
    }
}

main().then(
    (code) => { process.exitCode = code; },
    (err) => { console.error(err); process.exitCode = 1; },
);
