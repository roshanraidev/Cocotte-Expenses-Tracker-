# Cocotte Recipe Management

Cocotte is an installable professional recipe library. Staff can search and filter recipes, read preparation and allergen information, and arrange the library for their own account. Authorised staff can manage recipes and categories, upload photos, link preparations, and archive or restore recipes. Super Users can publish the restaurant’s default recipe order and administer staff access.

## Local development

Use Node.js 24 and a dedicated PostgreSQL database. Set `DATABASE_URL` in a local `.env` using `.env.example` as a template.

```sh
npm ci
npm run db:generate
npm run db:migrate
npm run dev
```

For a **new empty database**, set the initial administrative account values and run `npm run db:seed` once. Existing accounts sign in using their existing credentials.

Use `npm test`, `npm run typecheck`, `npm run lint` and `npm run build:production` for local verification. Build or generate the Prisma client before running the type check in a fresh checkout.

- Recipe access and account management are scoped to the authenticated restaurant.
- Settings shows the current account and device-specific Cocotte installation instructions.
- Production runs from the existing HTTPS origin. The installed app launches the Recipe Library and requires a network connection.
- The proposed cleanup SQL lives under `docs/` pending separate data-deletion approval. The live app supports the full historical schema while that review is pending.

[Review and deployment guide](docs/recipe-only-release.md)
