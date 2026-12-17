# Kitchen Noticeboard release

The Noticeboard branch starts from deployed commit `6be5d28`. The pending Allergen Chart verification changes are in a separate worktree and have their own migration.

The sole migration for this release is [20261217000200_kitchen_noticeboard](../prisma/migrations/20261217000200_kitchen_noticeboard/migration.sql). It creates the announcement, attachment and receipt tables, along with an enum, indexes and restaurant-scoped foreign keys. A receipt keeps separate read and acknowledgement timestamps for a specific publication revision. A material edit creates a new revision and leaves the earlier receipts available to the Super User. Pinning alone preserves the revision.

## GitHub and AWS

After the local review is approved, pin the release to the reviewed commit and confirm the actual production base and migration ledger. The operations branch uses the same release pattern as `.github/workflows/allergen-signature-cutover.yml`. Update that workflow's pinned commits, reviewed migration and checksum for this release.

1. Use the existing production backup workflow to create a fresh private PostgreSQL archive and verify it by restoring into a disposable local cluster on the AWS host. Compare protected data counts and fingerprints, including allergen chart versions and recipe photos. Keep the backup and service environment on the host.
2. On the restored copy, apply the exact reviewed Noticeboard migration with `ON_ERROR_STOP`. Verify it adds only the Noticeboard enum, tables, keys and indexes, and rerun the protected data checks. Validate that the app database role can write the new tables and that the application's database URL uses a PostgreSQL connection that supports session-level `LISTEN`.
3. After the checks pass, apply only `20261217000200_kitchen_noticeboard` to production and verify its entry and checksum in the Prisma migration ledger. Use the existing pinned migration procedure so unrelated pending migrations are outside this release.
4. Build the reviewed commit in the release worktree and switch the application service using the existing systemd override approach. Verify HTTPS health, signed-out access to the protected routes and attachments, and unchanged protected data counts. In authorised sessions for the same restaurant, check that a published announcement appears on an open Noticeboard and updates the sidebar counter. Check that the reverse proxy forwards the event stream promptly. The stream sends `X-Accel-Buffering: no` and a heartbeat every 20 seconds.
5. If cutover checks fail, return the service to the previous working directory. Leave the additive schema and any Noticeboard records available for the next release. Confirm health and protected data again.

## Changed files

- `next.config.ts`
- `prisma/schema.prisma`
- `scripts/recipe-app-check.ts`
- `src/app/(protected)/navigation-shell.css`
- `src/components/application-shell.tsx`
- `src/components/navigation.tsx`
- `src/lib/navigation.ts`
- `tests/navigation.test.ts`
- `tests/recipe-cleanup.test.ts`
- `docs/kitchen-noticeboard-release.md`
- `prisma/migrations/20261217000200_kitchen_noticeboard/migration.sql`
- `src/app/(protected)/noticeboard/actions.ts`
- `src/app/(protected)/noticeboard/message.tsx`
- `src/app/(protected)/noticeboard/noticeboard.css`
- `src/app/(protected)/noticeboard/page.tsx`
- `src/app/(protected)/noticeboard/workspace.tsx`
- `src/app/api/noticeboard/attachments/[id]/route.ts`
- `src/app/api/noticeboard/events/route.ts`
- `src/app/api/noticeboard/route.ts`
- `src/components/use-noticeboard.ts`
- `src/lib/noticeboard-events.ts`
- `src/lib/noticeboard-shared.ts`
- `src/lib/noticeboard.ts`
