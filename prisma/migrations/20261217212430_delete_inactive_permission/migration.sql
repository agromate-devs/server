-- DELETE_INACTIVE: DELETE /delete_inactive, cleanup of the inactive agrosmarts of every user.
-- The admin role has every permission; the default "user" role must not get it.
INSERT INTO "RolePermission" ("roleName", "permission")
SELECT 'admin', 'DELETE_INACTIVE' WHERE EXISTS (SELECT 1 FROM "Role" WHERE "name" = 'admin');
