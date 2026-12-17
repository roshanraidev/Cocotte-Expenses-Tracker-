import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const feedbackMigration = '20261213000100_recipe_feedback';
const plan = readFileSync('docs/recipe-only-cleanup.pending.sql', 'utf8');
const retained = [
  'Restaurant', 'User', 'Session', 'LoginThrottle', 'AuditLog',
  'RecipeType', 'Recipe', 'RecipeComponent', 'AccessRolePolicy',
  'PasswordReset', 'RestaurantRecipeLibrary', 'UserRecipeLibrary',
];

it('rehearses the pending cleanup against the complete historical schema', async () => {
  const pg = new PGlite();
  try {
    for (const migration of readdirSync('prisma/migrations', { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name).sort()) {
      if (migration !== feedbackMigration) await pg.exec(readFileSync(`prisma/migrations/${migration}/migration.sql`, 'utf8'));
    }

    await pg.exec(`
      INSERT INTO "Restaurant" (id, name) VALUES ('restaurant', 'Test Kitchen');
      INSERT INTO "User" (id, name, email, "passwordHash", "accessRole", "permissionOverrides", "updatedAt")
        VALUES ('chef', 'Test Chef', 'chef@example.test', 'fixture-hash', 'HEAD_CHEF',
          '{"recipes.edit":false,"users.view":true,"sales.view":true}', now());
      INSERT INTO "AccessRolePolicy" ("restaurantId",role,permissions,"updatedAt")
        VALUES ('restaurant','HEAD_CHEF','["recipes.view","recipes.edit","sales.view"]',now());
      INSERT INTO "Session" (id,"userId","tokenHash","expiresAt") VALUES ('session','chef','fixture-token',now());
      INSERT INTO "PasswordReset" (id,"userId","tokenHash","expiresAt") VALUES ('reset','chef','fixture-reset',now());
      INSERT INTO "LoginThrottle" (key,attempts) VALUES ('fixture-throttle',2);
      INSERT INTO "RecipeType" (id,"restaurantId",name,"updatedAt") VALUES ('type','restaurant','Sauces',now());
      INSERT INTO "Recipe" (id,"restaurantId","typeId",name,ingredients,"beforeService","onOrder",
        allergens,"mayContain",suitability,"imageMime","imageBytes","updatedAt","archivedAt")
        VALUES ('recipe','restaurant','type','Dressing','[{"name":"Vinegar","quantity":"0.25","unit":"Lt"}]',
          'Whisk','Dress to serve','Mustard','Celery','Vegan','image/png',decode('89504e47','hex'),now(),now()),
          ('component','restaurant','type','Base','[]','','','','','','image/png',decode('89504e47','hex'),now(),NULL);
      INSERT INTO "RecipeComponent" ("restaurantId","recipeId","componentId") VALUES ('restaurant','recipe','component');
      INSERT INTO "WeeklySpecial" (id,"restaurantId","recipeId","updatedAt") VALUES ('special','restaurant','recipe',now());
      INSERT INTO "RestaurantRecipeLibrary" ("restaurantId","recipeIds","revision","updatedAt")
        VALUES ('restaurant',ARRAY['component','recipe'],2,now());
      INSERT INTO "UserRecipeLibrary" ("userId","restaurantId","personalOrder",filters,"orderRevision","filtersRevision","updatedAt")
        VALUES ('chef','restaurant','["recipe","component"]','{"q":"dressing","type":"type"}',3,4,now());
      INSERT INTO "AuditLog" (id,"restaurantId","actorId",action,entity,"entityId")
        VALUES ('audit','restaurant','chef','USER_SIGNED_IN','User','chef');
    `);
    async function snapshot() {
      return Promise.all(retained.map(async table => {
        const fields = table === 'Restaurant' ? "to_jsonb(t) - 'currency'" :
          table === 'User' ? "to_jsonb(t) - 'permissionOverrides'" :
          table === 'AccessRolePolicy' ? "to_jsonb(t) - 'permissions'" : 'to_jsonb(t)';
        return (await pg.query(`SELECT ${fields} AS row FROM "${table}" t ORDER BY (${fields})::text`)).rows;
      }));
    }

    const before = await snapshot();
    await pg.exec(readFileSync(`prisma/migrations/${feedbackMigration}/migration.sql`, 'utf8'));
    expect(await snapshot()).toEqual(before);
    await pg.exec(plan);
    expect(await snapshot()).toEqual(before);
    expect((await pg.query('SELECT "permissionOverrides" FROM "User"')).rows).toEqual([
      { permissionOverrides: { 'recipes.edit': false, 'users.view': true } },
    ]);
    expect((await pg.query('SELECT permissions FROM "AccessRolePolicy"')).rows).toEqual([
      { permissions: ['recipes.view', 'recipes.edit'] },
    ]);

    const { rows } = await pg.query<{ tablename: string }>("SELECT tablename FROM pg_tables WHERE schemaname='public'");
    expect(rows.map(row => row.tablename).sort()).toEqual([...retained, 'RecipeFeedback', 'RecipeFeedbackEvent', 'AllergenChartVersion', 'AllergenChefSignature', 'AllergenChartCategory', 'AllergenChartDish', 'AllergenChartCell', 'AllergenChartChange', 'KitchenNotice', 'KitchenNoticeAttachment', 'KitchenNoticeReceipt'].sort());
    await pg.exec('UPDATE "Recipe" SET "archivedAt"=NULL WHERE id=\'recipe\'');
    await expect(pg.exec('DELETE FROM "AuditLog" WHERE id=\'audit\'')).rejects.toThrow(/append-only/);
  } finally {
    await pg.close();
  }
}, 30_000);
