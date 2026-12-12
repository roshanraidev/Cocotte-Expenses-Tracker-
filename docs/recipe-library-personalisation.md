# Recipe library preferences

Personal orders and filters are saved per account and restaurant. Drag a card with the mouse, long-press on touch, or focus it and use Space, the arrow keys and Space again. Each completed move is saved automatically. Reordering a filtered collection preserves the positions of omitted recipes.

The restaurant default is used when an account has no personal order. A Super User can drag cards, then select **Save as restaurant default** to publish the arrangement. **Use restaurant order** clears a saved personal order. Each change is audited.

The preference tables use independent revision counters for ordering and filters. Stale concurrent writes are rejected. Restaurant-level and account-level locks coordinate order changes with recipe edits and archives. Archived recipe positions and saved filter selections are retained.
