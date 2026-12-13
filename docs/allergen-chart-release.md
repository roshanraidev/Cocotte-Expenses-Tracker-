# Cocotte Allergen Chart

The feature is based on recipe-feedback release `299f2ee` and lives locally on `feature/dynamic-allergen-chart`. No push, production migration or deployment has been performed.

## November reference

Both source pages were rendered and inspected. The extraction script uses the source's actual grid coordinates to assign each text value and checks every rendered cell for ink and orange fill. The import preserves eight categories, 64 dish names in order, 14 allergen columns and five removable-allergen highlights. Ten completely blank dishes were flagged for review while their 140 cells were kept blank. The source Head Chef signature and date were empty. The imported data is available through **Import November chart as draft**. It is never published during installation or migration.

The chart uses the original rooster and wordmark artwork extracted from the supplied page. The four embedded typefaces have been reused for the chart. Newly entered glyphs outside the provided PDF font coverage may use fallback fonts. The published sample uses a synthetic verifier for the local test. The separate reference PDF preview carries an unpublished label. Neither is a production allergen declaration.

All signed-in users can read the latest verified release. Only Super Users and staff explicitly granted **Edit and verify chart** can import, save and publish. Review must be confirmed explicitly. A missing value stays unrecorded, and recipe ingredients do not populate or override the chart. An open browser refreshes from the server through the existing focus and interval refresh, and protected chart pages and downloads use private, no-store responses.

## Database and safety

The exact migration is `20261213000200_allergen_chart`. It creates five new tables for immutable version snapshots, categories, dishes, allergen cells and cell-change history. The version records capture the editor, verifier and time of publication. Cell values and orange removable highlighting are independent. A version retains the full chart structure, including archived dishes. The app never deletes existing chart versions, recipes or accounts. Reference data is inserted only as a new chart draft by an authorised editor using the import action.

I rehearsed the exact migration on an isolated copy of the restored November production backup. Fingerprints for all 14 retained tables were unchanged. The rehearsal does not establish the current live production counts. No production database was contacted for this feature.

## Deployment after approval

1. Fetch GitHub refs and confirm AWS is still running the expected recipe-feedback release. Review and commit the feature diff, then push the approved SHA to a dedicated release branch. Use the pinned Lightsail deployment path. The historical workflow on `main` should stay outside this cutover.
2. Run the existing private production backup workflow, including its restore check. Confirm actual live migration history, retained row counts and hashes, and the source and destination service directories. Keep the production environment and recipe photo bytes with the existing database and verified backup. Rehearse the exact chart migration on a fresh isolated production restore using the private short PostgreSQL socket directory.
3. Stage the approved SHA in a new sibling worktree. Run `npm ci` and `npm run build:production`. Reuse the current production configuration securely. Do not run a blanket migration deployment because unrelated historical migrations were pending in the last observed ledger.
4. Apply only the reviewed SQL through the existing secured libpq connection, then record that exact migration in Prisma. Verify the ledger and existing row fingerprints before activating the feature. These commands assume the production connection was loaded privately into the process environment and the working directory is the staged release.

   ```sh
   MIGRATION=20261213000200_allergen_chart
   PGOPTIONS='-c lock_timeout=5s' psql -X --no-password -v ON_ERROR_STOP=1 \
     -f "prisma/migrations/$MIGRATION/migration.sql"
   npm exec prisma migrate resolve -- --applied "$MIGRATION"
   ```

   If the SQL committed but ledger registration fails, verify the new schema and reconcile the single ledger entry before retrying.
5. Update the existing Cocotte systemd release override, preserving the preceding override and worktree for rollback. Run `sudo systemctl daemon-reload`, `sudo systemctl restart cocotte.service` and `sudo systemctl is-active cocotte.service`. Check HTTPS health, application logs, authenticated viewer/editor permissions, and retained database fingerprints. Preserve the existing nginx, domain, TLS and production database.
6. An authorised Super User imports the reference as a draft on the live site after the release. Review the flagged cells against the original and kitchen records, set the actual chart date, and explicitly approve publication. Public-to-staff viewing and the downloadable PDF otherwise remain unavailable.
7. If verification fails, restore the previous release override and restart the previous application on the same database. Keep the new tables and any saved chart history in place. Existing application code can run with the additive schema.
