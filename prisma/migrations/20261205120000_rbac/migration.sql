-- CreateTable
CREATE TABLE "Role" (
    "name" TEXT NOT NULL PRIMARY KEY,
    "description" TEXT
);

-- CreateTable
CREATE TABLE "RolePermission" (
    "roleName" TEXT NOT NULL,
    "permission" TEXT NOT NULL,

    PRIMARY KEY ("roleName", "permission"),
    CONSTRAINT "RolePermission_roleName_fkey" FOREIGN KEY ("roleName") REFERENCES "Role" ("name") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "UserRole" (
    "username" TEXT NOT NULL,
    "roleName" TEXT NOT NULL,

    PRIMARY KEY ("username", "roleName"),
    CONSTRAINT "UserRole_username_fkey" FOREIGN KEY ("username") REFERENCES "User" ("username") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "UserRole_roleName_fkey" FOREIGN KEY ("roleName") REFERENCES "Role" ("name") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "UserPermission" (
    "username" TEXT NOT NULL,
    "permission" TEXT NOT NULL,

    PRIMARY KEY ("username", "permission"),
    CONSTRAINT "UserPermission_username_fkey" FOREIGN KEY ("username") REFERENCES "User" ("username") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "UserRole_roleName_idx" ON "UserRole"("roleName");


-- Default roles
INSERT INTO "Role" ("name", "description") VALUES
    ('admin', 'Full access, including plant catalog management and role assignment'),
    ('user', 'Standard user: manages own devices, webcams, wishlist and profile');

-- admin: every permission
INSERT INTO "RolePermission" ("roleName", "permission") VALUES
    ('admin', 'PLANT_CREATE'),
    ('admin', 'PLANT_READ'),
    ('admin', 'PLANT_UPDATE'),
    ('admin', 'PLANT_DELETE'),
    ('admin', 'AGROSMART_CREATE'),
    ('admin', 'AGROSMART_READ'),
    ('admin', 'AGROSMART_UPDATE'),
    ('admin', 'AGROSMART_DELETE'),
    ('admin', 'AGROSMART_CONTROL'),
    ('admin', 'AGROSMART_METRICS_READ'),
    ('admin', 'WEBCAM_CREATE'),
    ('admin', 'WEBCAM_READ'),
    ('admin', 'WEBCAM_UPDATE'),
    ('admin', 'WEBCAM_DELETE'),
    ('admin', 'WEBCAM_STREAM'),
    ('admin', 'WISHLIST_CREATE'),
    ('admin', 'WISHLIST_READ'),
    ('admin', 'WISHLIST_DELETE'),
    ('admin', 'USER_READ'),
    ('admin', 'USER_UPDATE'),
    ('admin', 'USER_DELETE'),
    ('admin', 'FCM_INSTALLATION_CREATE'),
    ('admin', 'FCM_INSTALLATION_DELETE'),
    ('admin', 'TELEMETRY_CREATE'),
    ('admin', 'ROLE_MANAGE');

-- user: everything except plant catalog writes and role management
INSERT INTO "RolePermission" ("roleName", "permission")
SELECT 'user', "permission" FROM "RolePermission"
WHERE "roleName" = 'admin'
  AND "permission" NOT IN ('PLANT_CREATE', 'PLANT_UPDATE', 'PLANT_DELETE', 'ROLE_MANAGE');

-- Existing users get the "user" role
INSERT INTO "UserRole" ("username", "roleName")
SELECT "username", 'user' FROM "User";
