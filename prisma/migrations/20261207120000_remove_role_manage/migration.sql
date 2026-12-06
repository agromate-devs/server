-- ROLE_MANAGE was never checked: the admin endpoints check the "admin" role (isAdmin)
DELETE FROM "RolePermission" WHERE "permission" = 'ROLE_MANAGE';
DELETE FROM "UserPermission" WHERE "permission" = 'ROLE_MANAGE';
