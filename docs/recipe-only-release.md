# Cocotte recipe-only review and release

## Local review

The isolated checkout is based on the locally available resolved `origin/main` revision `159c146`. The original checkout had five unmerged paths plus a changed generated Next.js types file. Those files and the index were left in place. The original HEAD `f7dace3` was saved as `backup/cocotte-before-recipe-simplification`. The production candidate is prepared on a separate local branch based on the freshly fetched GitHub main.

### Application retained

- Recipe Library, search, recipe types and category visibility. Recipe creation, editing and viewing, ingredients with decimal quantities and units, preparation methods, reusable components, allergens, cross-contact declarations and suitability. Stored photos and authenticated uploads in JPEG, PNG and WebP.
- Active and archived collections, confirmation before archiving, permissions for archive and restore, and empty-category deletion. Recipe removal uses recoverable archiving.
- Keyboard, mouse and touch sorting, personal orders, Super User restaurant defaults, and saved per-user filters.
- User creation, editing, activation, deactivation, password setup and single-use password reset. Existing roles, role defaults and individual overrides remain supported. The account settings page shows profile details and installation help.
- Server-side authentication, session expiry and revocation, role and per-user recipe grants, restaurant ownership and user/recipe audit events.
- Cinematic door, chicken mascot, audio and animations. Cocotte recipe branding, responsive layouts, standalone launch into the library and the Download Cocotte App control. Browsing requires a connection. Browser and OS installation options vary. [Chrome installation guidance](https://developer.chrome.com/docs/modern-web-guidance/guides/pwa/install-web-app)

### Application removed

Financial dashboard, food and packaging purchasing, invoices and OCR, suppliers and supplier purchases, catalogue and inventory, stock/counts/adjustments and expense tracking, financial and food-cost reporting and PDF/CSV exports, forecasts and weekly planning, budgets and targets, daily sales and synchronisation, Zonal integrations and browser automation, Mac-to-AWS transfer, workers and job tooling, kitchen notifications and announcements, Weekly Specials scheduling and API, and workspace switching. The app's health endpoint remains for operations.

Legacy browser bookmarks redirect to the library. Unregistered API paths return 404. `/kitchen-sw.js` serves a small retirement worker at the historical URL so existing registrations can unsubscribe and unregister. It contains no push, fetch or cache handler. Keep that file through the installed-client transition.

See [removed tracked files](removed-files.txt) for the complete path list. Removed runtime packages are `@napi-rs/canvas`, `@tesseract.js-data/eng`, `pdfjs-dist`, `pdfkit`, `recharts`, `tesseract.js`, `web-push` and the direct `playwright` entry. Removed dev entries are `@prisma/dev`, `@types/pdfkit` and `@types/web-push`. Playwright remains transitive through the dev-only browser test runner. Prisma history is preserved.

## Database dependencies

| Retain | Dependencies and data |
| --- | --- |
| `Restaurant` | Ownership for recipes, categories, users, role policies, preferences and audit history. Preserve ID, name, time zone and creation date. |
| `RecipeType`, `Recipe` | Category, visibility and sort order. Recipe stores JSON ingredients as name, quantity and unit, text preparation fields, allergens, suitability, archive timestamp and its image bytes and MIME type. There are no recipe-to-product, supplier, cost, unit catalogue or purchase foreign keys. |
| `RecipeComponent` | Ordered reusable recipes. Both composite foreign keys include restaurant ownership. |
| `RestaurantRecipeLibrary`, `UserRecipeLibrary` | Shared default order, personal order, filter values and revision counters. The account preference foreign key includes restaurant ownership. |
| `User`, `Session`, `LoginThrottle`, `PasswordReset` | Existing email, password hash, active status, last login, role, reset digests and session digests. |
| `AccessRolePolicy`, `AuditLog` | Preserve remaining role and individual grants, immutable shared audit rows and their actor/restaurant links. Older audit history remains stored. |
| `Role`, `AccessRole` | Retain structured account role identity. |

Recipe costs are independent of editing, displaying and storing recipes. The removed food-cost and stock modules use product and financial records. No ingredient migration, unit conversion or image relocation is required. Weekly Specials rows reference base recipes, so deleting the schedule and its feature settings leaves the base recipes and reusable components intact.

The [proposed cleanup SQL](recipe-only-cleanup.pending.sql) is the exact deletion list. It includes all obsolete tables, six obsolete enum types, five obsolete trigger functions, three kitchen triggers on retained recipe tables, the `Restaurant.currency` column, and 23 retired permission keys in scope. Table-owned columns, indexes, constraints and triggers depart with their table. The historical single-restaurant constraint remains in place. It uses `RESTRICT`, avoids bulk cascading drops and runs in a single transaction. The remaining role and account grants keep their existing values. Session and password reset records are excluded from deletion. The retained AuditLog and append-only trigger are excluded as well.

The SQL lives outside `prisma/migrations/`. App-only deployment can run against the historical schema. The old database notification triggers still write history on recipe mutations until approved cleanup. Stop their consumers during the application cutover. The 21 November production backup predates the preference and notification tables. Its recipe tables alone were restored into an isolated local cluster for a read-through compatibility check. Photo bytes are stored in PostgreSQL. Check the live migration ledger and catalogue before deploying.

## Verification

| Check | Result |
| --- | --- |
| Clean dependency install, Prisma validation, TypeScript and production Webpack build | Passed. The built route inventory includes only the recipe, staff/access, authentication, settings, manifest and health routes. |
| Vitest | 73 tests passed across 11 files. This includes the full historical migration stack, the cleanup rehearsal and verification of retained row contents and permissions. |
| ESLint | Zero errors. Three existing `next/no-img-element` warnings remain for direct authenticated images and the local photo preview. |
| Production-build browser suites | Passed recipe add/edit/archive/restore, desktop and emulated Android/iPhone uploads, ingredient quantities, methods, allergens, mouse/keyboard/touch ordering, restaurant defaults, filters, account lifecycle, role policy changes, password reset, login/logout and retired routes. |
| PWA | Verified manifest, icons, startup URL, simulated standalone UI, no browser Cache Storage for recipe content and private/no-store responses. Physical installation and photo-picker behaviour remain to be checked. The local Playwright WebKit binary crashed at launch. The iPhone checks used Chromium device emulation. |
| Database compatibility | The production-build suite passed on disposable PostgreSQL before and after the proposed cleanup, after taking a full fixture dump. The actual library and detail read code also verified 61 recipes, 9 categories, 5 archived recipes and 18 stored photos from the 21 November backup. Its component table was empty. Synthetic fixtures covered linked preparations. |

The browser scripts under `scripts/` run the production build against isolated PostgreSQL databases. They require the PostgreSQL CLI programs and Playwright Chromium. Set `COCOTTE_TEST_CHROMIUM` if using an installed Chrome binary. `recipe-app-check.ts` accepts an optional `COCOTTE_TEST_SCREENSHOTS` output directory. The review PNGs use synthetic data.

## AWS and Mac inventory

The previous deployment workflow identifies the Lightsail host, application directory `/home/ubuntu/Cocotte-Expenses-Tracker-`, and systemd service `cocotte.service`. Preserve the application service, PostgreSQL, domain, TLS, nginx and any existing image storage. The repository contained these former job definitions. Validate the installed inventory before disabling any entry.

| Location | Review for retirement |
| --- | --- |
| Lightsail | `cocotte-sales-worker.service` and `cocotte-notifications-worker.service`. Inspect registered Cocotte timer, cron, container and process names for sales sync, historical backfill, Zonal transfer and push delivery. Preserve exact unit and cron backups for rollback. |
| GitHub | The removed `.github/workflows/deploy.yml` deployed main automatically and used a hard reset plus a sales-worker preflight. The app-only release below uses an approved, explicit revision. Deactivate the remote auto-deploy during the cutover if it is still configured. Review Actions secrets for use by other workflows before removal. |
| Mac | `~/Library/LaunchAgents/com.cocotte.sales-worker.plist` exists in the local inventory. It is loaded for the current GUI account and was observed in a respawn cycle. `com.cocotte.zonal-upload` is the documented transfer agent and Keychain service. The transfer agent was absent from the current Mac’s GUI domain. Check other operator Macs for the agent, scheduler and retained outbox. |
| Credentials | Retire only confirmed unused Zonal upload/connector credentials, worker-only secrets and notification VAPID keys, after rollback and retention requirements are agreed. Preserve app database/auth settings. |

The read-only Lightsail inventory call reached AWS, which rejected the local credentials. Live host inventory and service state still need verification. Nothing was stopped or removed on the Mac or AWS during development.

## Controlled deployment on Lightsail

### Phase 1 · Application release after local approval

1. Verify the exact approved release revision and deploy credentials. Keep the current app and migration history as rollback references. On the host run `sudo systemctl show cocotte.service -p WorkingDirectory -p EnvironmentFiles -p User -p FragmentPath` and identify the current Node binary and port from the service definition without copying credentials into logs. Confirm nginx is healthy with `sudo nginx -t`. Resolve discrepancies with the old workflow path before proceeding.
2. Inventory workers using `sudo systemctl list-unit-files 'cocotte*'` and `sudo systemctl list-timers --all`. Inspect ubuntu/root crontabs and `/etc/cron.d` in a restricted terminal. Confirm each candidate's command and scope before disabling it. Retain restricted backups of relevant units and crontabs. Stop and disable only installed legacy workers and matching timers confirmed obsolete, for example `sudo systemctl disable --now cocotte-sales-worker.service` and `sudo systemctl disable --now cocotte-notifications-worker.service`. Comment out only the matching scheduled entries. For confirmed local Mac LaunchAgents, use `launchctl bootout "gui/$(id -u)" "$HOME/Library/LaunchAgents/com.cocotte.sales-worker.plist"` and the analogous command for the transfer agent. Archive the identified files under restricted permissions.
3. Before production changes, record the running revision and retained-data counts and fingerprints, take a full restricted backup and prove restoration on an isolated database. Securely preserve the service environment source, previous unit configuration and any separately stored uploads. Fetch the approved commit, then create a sibling build directory under the service operator's account.

   ```sh
   CURRENT=/home/ubuntu/Cocotte-Expenses-Tracker-
   RELEASE_SHA=<approved-full-commit-sha>
   RELEASE="/home/ubuntu/cocotte-recipe-release-${RELEASE_SHA}"
   git -C "$CURRENT" fetch origin "$RELEASE_SHA"
   git -C "$CURRENT" worktree add --detach "$RELEASE" "$RELEASE_SHA"
   cd "$RELEASE"
   npm ci
   npm run build:production
   ```

4. In the production service's restricted environment, confirm `npm exec prisma migrate status`. The application release adds zero migration files and must leave the production database schema in place. Do not run a blanket migration deployment, schema push, or a schema-diff SQL script as part of the application cutover. On any absent retained migration, compare the ledger and live schema against the release, take a current full verified database backup, and rehearse the specific pending additive migrations on a restore before approving their application. Stage those migrations separately if the existing production ledger is incomplete. The recipe-only release uses the existing roles and identifiers. The Phase 2 SQL is excluded from this release's Prisma migration directory.
5. Preserve the original unit and its prior working directory. On confirmation that it starts through the service’s working directory, switch that directory to `$RELEASE` via `sudo systemctl edit cocotte.service` using a `[Service]` override with the absolute `WorkingDirectory`. Preserve the production environment source and server port. If the old unit uses an absolute path for the binary or a code-relative EnvironmentFile, carry forward the executable/arguments and point environment loading to the existing protected source before restarting. Keep nginx, HTTPS and the domain as currently configured.

   ```sh
   sudo systemctl daemon-reload
   sudo systemctl restart cocotte.service
   sudo systemctl is-active --quiet cocotte.service
   curl -fsS https://www.mrcocotte.com/api/health
   ```

6. Compare retained counts and integrity checks within a controlled maintenance window or account for concurrent user writes. If a mismatch appears, stop and restore the previous application service configuration before opening access. On the HTTPS host, check sign-in/logout and redirect, representative existing active and archived recipes, a stored photo, personal preferences and permissions for a Super User and normal account. Check the manifest and home-screen installation on physical iOS and Android. Confirm retired API endpoints return 404 and verify authenticated HTML, RSC and images have private/no-store responses through nginx. If verification fails during Phase 1, restore the previous unit settings and release path and restart `cocotte.service`. Old code can run on the original schema in this phase.

### Phase 2 · Database cleanup after separate exact-list approval

1. Capture the live table/column catalogue and foreign keys, functions and triggers in a restricted location. Compare with [the SQL](recipe-only-cleanup.pending.sql) and the historical migration ledger. Confirm the obsolete tables, permission keys, trigger functions, removed column and any operational retention requirements with the owner. Resolve drift and rehearse the exact approved SQL on a restored copy. Retain financial audit history in the shared table and keep the historical backup with the agreed access and retention.
2. Schedule a maintenance window and stop application writes. Stop `cocotte.service` and confirm the retired jobs are inactive. Take a fresh full dump from the production database to an encrypted or otherwise access-restricted location. The example assumes the DBA supplies DSNs through protected environment variables. Use PostgreSQL CLI tools compatible with the source and a separate empty verification database.

   ```sh
   umask 077
   pg_dump --format=custom --file="$COCOTTE_BACKUP_FILE" "$COCOTTE_PROD_DSN"
   pg_restore --list "$COCOTTE_BACKUP_FILE" > "${COCOTTE_BACKUP_FILE}.toc"
   pg_restore --exit-on-error --no-owner --no-privileges \
     --dbname="$COCOTTE_RESTORE_VERIFY_DSN" "$COCOTTE_BACKUP_FILE"
   ```

   Verify the backup can restore, record its checksum and compare retained row counts and hashes locally without emitting recipes, passwords or tokens. Capture permission values for the before/after comparison. Keep the production write freeze through verification.
3. In the separately approved migration revision, **copy the reviewed SQL byte-for-byte** into `prisma/migrations/20261212000100_recipe_only_cleanup/migration.sql`. Review the staged diff and compare the checksum with the approved file. Confirm it is the only pending migration. Deploy that migration revision from its own prepared worktree using the secure production datasource and then check the ledger.

   ```sh
   npm exec prisma migrate status
   npm run db:migrate
   npm exec prisma migrate status
   ```

4. Confirm the retained counts and hashes, exact permission key changes, absence of obsolete objects, and application smoke tests before ending maintenance. Restart `cocotte.service` and recheck the HTTPS health endpoint. Restrict and retain the backup. If the SQL transaction fails, preserve diagnostics and the migration ledger before any retry. If a rollback after successful cleanup requires restoring the previous full application, keep writes frozen and restore the verified pre-cleanup backup into a separate database first. Validate it with the previous release before switching the connection. Coordinate any recovery after reopening writes with the DBA so newer recipe or account changes are preserved.
