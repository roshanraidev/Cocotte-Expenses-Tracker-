# User management and access

**User Management** lists accounts in the signed-in restaurant. Authorised staff can create or update users, activate or deactivate them, and issue password reset links. Existing accounts retain their passwords, roles and recipe grants. Initial passwords require 12 characters. Reset links are single-use, expire after 15 minutes, and are shared securely by the authorised issuer.

**Access Settings** shows default grants for each configurable staff role. Super Users can change defaults. Individual grants and denials are managed from the user’s Edit dialog by users with the required permission. A delegated manager can only manage staff with access within their own grants. A Super User cannot remove the last active Super User from a restaurant.

Profile, role and status changes revoke affected sessions. Authentication uses Argon2id password hashes and hashed session tokens. The audit history records account and access changes. Historical permission keys from retired modules are ignored when effective recipe and user access is calculated.
