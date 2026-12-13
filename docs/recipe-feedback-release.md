# Recipe Feedback release

Base application commit: `cd140f2eaecb69910b85d6e1d7d12d7fe52745b5` on the recipe-only release branch. Implementation branch: `feature/recipe-feedback`. The old local checkout with unresolved conflicts is separate. The feature has no production changes until explicitly approved.

## Behaviour and access

- Viewers can report directly from the recipe footer and see their own original messages, current statuses and resolution messages. Restaurant-wide status contains no other author's messages.
- Super Users can review by default. To delegate review, a Super User must explicitly enable **Manage recipe feedback** in Access Settings or an individual override. **Recipes → View** and **Edit recipes & categories** remain separate grants for opening and editing recipes.
- Reviewers mark reports under review, correct the recipe through the existing editor, and return to record a resolution. Reopening creates a separate history entry and retains the previous resolution in history. Archived recipes keep their reports and must be restored to edit them.
- Open reports take priority over reports under review. Green appears only when the recipe has report history and no unresolved reports. It describes those reports. The footer and sidebar count poll every 10 seconds while visible and refresh on local submissions and returning to the tab.
- New messages are plain text, limited to 1,500 characters. Resolution messages are limited to 1,000. Requests carry an idempotency key, and submissions by the same chef to the same recipe serialize briefly to suppress repeated identical outstanding messages. Review revisions prevent stale or concurrent updates from silently overwriting a reviewer.
- The UI is part of the installed site, using the existing online-first PWA manifest and authenticated, private/no-store reads.

## Migration review

Apply exactly [20261213000100_recipe_feedback](../prisma/migrations/20261213000100_recipe_feedback/migration.sql). It creates the feedback status enum, two empty tables, supporting indexes and composite foreign keys scoped to the restaurant. It includes check constraints for report length and resolution consistency. It runs in a transaction. There are no modifications or backfills to existing tables or account permissions. Deletion is restricted through the new links to preserve report history. The migration and the previous release are compatible, so application rollback can leave the feedback tables intact.

## GitHub and AWS cutover after approval

1. Check that the recipe-only GitHub release and AWS working directory are still at the expected release, fetch the release branch, and review the feature diff and SQL. Run Prisma validation and generation, TypeScript, Vitest and the full production build. Publish only the reviewed feature commit to the release branch or merge a PR targeting that branch after verifying the expected head SHA. Keep the financial-era automatic main deployment out of this release path.
2. Use the existing reviewed Lightsail backup workflow with its pinned host identity. Record the current application working directory, commit, unit overrides, permissions and protected database environment privately. Capture a new PostgreSQL dump that includes recipe photo bytes. Restore it in isolation and compare the retained counts and row fingerprints. Record pending, failed and applied migration checksums. Confirm that the composite unique keys on `Recipe(id, restaurantId)` and `User(id, restaurantId)` exist. Rehearse this exact migration on the restored copy.
3. On the existing Lightsail host, stage a sibling worktree from the exact approved feature commit with `git fetch origin "$APPROVED_SHA"` and `git worktree add --detach "$RELEASE_DIR" "$APPROVED_SHA"`. From that worktree run `npm ci` and `npm run build:production`. Securely reuse the existing service environment source. Preserve the previous override and release directory. Leave nginx, TLS, DNS, the production database and uploaded media settings in place.
4. The last production ledger had unrelated historical Zonal and kitchen notification migrations pending. If this remains true, apply only the reviewed feedback SQL with the production libpq connection loaded securely. Do not run the full migration queue or generated schema diff. Use a bounded lock wait and keep the old service available during the additive migration.

   ```sh
   MIGRATION=20261213000100_recipe_feedback
   PGOPTIONS='-c lock_timeout=5s' psql -X --no-password -v ON_ERROR_STOP=1 \
     -f "prisma/migrations/$MIGRATION/migration.sql"
   npm exec prisma migrate resolve -- --applied "$MIGRATION"
   ```

   Run the ledger command only after confirming the transaction committed, and confirm the ledger checksum matches the approved file. If ledger registration fails after successful SQL, verify all objects and reconcile that single entry before retrying. The SQL should be applied once. On any unexpected ledger or schema state, stop for review.
5. Verify retained table fingerprints and new feedback constraints. Point the existing `cocotte.service` release override to the prepared working directory and run `sudo systemctl daemon-reload`, `sudo systemctl restart cocotte.service`, and `sudo systemctl is-active --quiet cocotte.service`. Check HTTPS health and logs. Use authorised accounts on desktop and mobile to verify the report footer, queue permissions, count, reviewer workflow, and installed-app behaviour.
6. If cutover or data verification fails, restore the previous application override and restart the previous release against the same PostgreSQL database. Leave the additive tables and any newly submitted feedback intact. Handle any production data recovery separately from the application rollback.

## Preflight record

The 13 December backup-only GitHub Actions run verified a fresh Lightsail dump by restoring it to a separate PostgreSQL instance on the host. Counts were 62 recipes, 5 archived recipes, 18 database-backed recipe photos, 4 user accounts, and 2 user recipe-preference rows. The live app was running `cd140f2`. The ledger contains the recipe library preferences migration. The pending files in the feedback candidate are:

| Migration | Cutover decision |
| --- | --- |
| `20261120000100_zonal_agent_transfer` | Leave pending. The retired integration is outside the release. |
| `20261122000100_kitchen_notifications` | Leave pending. The retired notifications module is outside the release. |
| `20261213000100_recipe_feedback` | Apply only this file after approval. |

The exact feedback migration was rehearsed on a separate local clone of the restored November production backup, after adding the existing preference tables to match the retained schema. Full fingerprints of twelve retained tables, covering authentication, recipe content and photo bytes, user permissions and preferences, matched before and after. New feedback tables were empty immediately after migration. The fresh Lightsail backup was verified by restore. It stayed on the host, and the feedback migration was not applied to that backup or the live database.

The existing GitHub `main` at `159c146` still defines a push-to-main AWS deploy workflow. Use the recipe release branch and a pinned, separately approved deployment job. The backup-only run made no GitHub code changes and restarted no production service.
