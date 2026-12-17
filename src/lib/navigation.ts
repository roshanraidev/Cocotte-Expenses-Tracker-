import { can, type Permission, type PermissionActor } from './permissions';

const sections = [
  { href: '/recipes', label: 'Recipes', icon: 'recipes', permission: 'recipes.view' },
  { href: '/allergen-chart', label: 'Allergen Chart', icon: 'allergens', permission: null },
  { href: '/noticeboard', label: 'Noticeboard', icon: 'noticeboard', permission: null },
  { href: '/admin/recipe-feedback', label: 'Recipe Feedback', icon: 'feedback', permission: 'feedback.view' },
  { href: '/admin/users', label: 'User Management', icon: 'users', permission: 'users.view' },
  { href: '/admin/access', label: 'Access Settings', icon: 'access', permission: 'users.permissions' },
  { href: '/settings', label: 'Settings', icon: 'settings', permission: null },
] as const satisfies ReadonlyArray<{ href: string; label: string; icon: string; permission: Permission | null }>;

export function navigationItems(actor: PermissionActor) {
  return sections.filter(section => section.permission === null || can(actor, section.permission));
}

export function navigationActive(href: string, path: string) {
  return path === href || path.startsWith(href + '/');
}
