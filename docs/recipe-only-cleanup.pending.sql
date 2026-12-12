-- Pending explicit approval. Keep outside Prisma's deploy directory until approved.
-- RESTRICT is intentional. Unexpected dependencies abort the transaction.
BEGIN;
SET LOCAL lock_timeout = '5s';

DROP TRIGGER kitchen_recipe ON "Recipe";
DROP TRIGGER kitchen_category ON "RecipeType";
DROP TRIGGER kitchen_component ON "RecipeComponent";

DROP TABLE
  "DailySales",
  "FoodCostPeriod",
  "FoodCostPreview",
  "ForecastDay",
  "KitchenAnnouncement",
  "KitchenEvent",
  "KitchenPreference",
  "KitchenPushDelivery",
  "KitchenPushSubscription",
  "KitchenRead",
  "PackagingAlias",
  "PackagingDocument",
  "PackagingInvoice",
  "PackagingLine",
  "PackagingProduct",
  "Product",
  "PurchaseInvoice",
  "RecipeFeatureSettings",
  "RestaurantSettings",
  "StockAdjustment",
  "StockCount",
  "StockCountItem",
  "Supplier",
  "SupplierOrder",
  "SupplierOrderItem",
  "TargetDefault",
  "WeeklyForecast",
  "WeeklySpecial",
  "WeeklyTarget",
  "ZonalAgentOutbox",
  "ZonalAgentReceipt",
  "ZonalConnection",
  "ZonalDeliveryImport",
  "ZonalDeliveryPreview",
  "ZonalImport",
  "ZonalSalesJob",
  "ZonalSalesJobDay",
  "ZonalSalesWorker",
  "ZonalSyncBatch",
  "ZonalSyncDay"
  RESTRICT;

DROP TYPE "AdjustmentKind", "OrderStatus", "PackagingCategory", "PackagingInvoiceStatus", "StockStatus", "WeeklySpecialStatus" RESTRICT;
DROP FUNCTION cocotte_kitchen_event(), cocotte_kitchen_user_changed(),
  cocotte_kitchen_component_changed(), protect_original_target(), protect_original_forecast() RESTRICT;

ALTER TABLE "Restaurant" DROP COLUMN "currency" RESTRICT;

-- PostgreSQL's jsonb minus text[] removes exact keys from objects and matching strings from arrays.
CREATE TEMP TABLE retired_permissions ON COMMIT DROP AS
SELECT ARRAY[
  'dashboard.view', 'inventory.catalog', 'inventory.confirm', 'inventory.correct',
  'inventory.create', 'inventory.edit', 'inventory.view', 'purchasing.approve',
  'purchasing.correct', 'purchasing.create', 'purchasing.edit', 'purchasing.view',
  'reports.export', 'reports.view', 'sales.correct', 'sales.create',
  'sales.view', 'settings.edit', 'settings.view', 'suppliers.create',
  'suppliers.deactivate', 'suppliers.edit', 'suppliers.view'
]::text[] AS keys;

UPDATE "User" u
SET "permissionOverrides" = u."permissionOverrides" - retired.keys
FROM retired_permissions retired
WHERE jsonb_typeof(u."permissionOverrides") = 'object'
  AND u."permissionOverrides" ?| retired.keys;

UPDATE "AccessRolePolicy" p
SET permissions = p.permissions - retired.keys
FROM retired_permissions retired
WHERE jsonb_typeof(p.permissions) = 'array'
  AND p.permissions ?| retired.keys;

COMMIT;
