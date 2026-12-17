import { can, type Permission, type PermissionActor } from './permissions';

const sections = [
  { href: '/recipes', label: 'Recipes', mobileLabel: 'Recipes', icon: 'recipes', permission: 'recipes.view' },
  { href: '/allergen-chart', label: 'Allergen Chart', mobileLabel: 'Allergens', icon: 'allergens', permission: null },
  { href: '/noticeboard', label: 'Noticeboard', mobileLabel: 'Noticeboard', icon: 'noticeboard', permission: null },
  { href: '/admin/recipe-feedback', label: 'Recipe Feedback', icon: 'feedback', permission: 'feedback.view' },
  { href: '/admin/users', label: 'User Management', icon: 'users', permission: 'users.view' },
  { href: '/admin/access', label: 'Access Settings', icon: 'access', permission: 'users.permissions' },
  { href: '/settings', label: 'Settings', icon: 'settings', permission: null },
] as const satisfies ReadonlyArray<{ href: string; label: string; mobileLabel?: string; icon: string; permission: Permission | null }>;

export function navigationItems(actor: PermissionActor, moreOnly = false) {
  return sections.filter(section => (!moreOnly || !('mobileLabel' in section)) &&
    (section.permission === null || can(actor, section.permission)));
}

export function mobileNavigationItems(actor: PermissionActor) {
  return sections.filter(section => 'mobileLabel' in section).map(section => ({
    ...section, allowed: section.permission === null || can(actor, section.permission),
  }));
}

export function navigationActive(href: string, path: string) {
  return path === href || path.startsWith(href + '/');
}
