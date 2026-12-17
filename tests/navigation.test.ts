import { expect, it } from 'vitest';
import { effectivePermissions } from '@/lib/permissions';
import { mobileNavigationItems, navigationActive, navigationItems } from '@/lib/navigation';

it('lists the destinations for Super Users', () => {
  expect(navigationItems({ role: 'SUPER_USER' }).map(link => link.label)).toEqual([
    'Recipes', 'Allergen Chart', 'Noticeboard', 'Recipe Feedback', 'User Management', 'Access Settings', 'Settings',
  ]);
});

it('honours delegated user permissions and preserves account settings', () => {
  expect(navigationItems({ role: 'CHEF' }).map(link => link.href)).toEqual(['/recipes', '/allergen-chart', '/noticeboard', '/settings']);
  expect(navigationItems({ role: 'CHEF', permissions: ['users.view'] }).map(link => link.href)).toEqual(['/allergen-chart', '/noticeboard', '/admin/users', '/settings']);
  expect(navigationItems({ role: 'CHEF', permissions: [] }).map(link => link.href)).toEqual(['/allergen-chart', '/noticeboard', '/settings']);
  expect(navigationActive('/recipes', '/recipes/abc')).toBe(true);
  expect(navigationActive('/recipes', '/recipes-old')).toBe(false);
});

it('offers the review queue only to a Super User or an explicitly authorised staff member', () => {
  expect(effectivePermissions('ADMINISTRATOR')).not.toContain('feedback.view');
  const permissions = effectivePermissions('ADMINISTRATOR', { 'feedback.view': true });
  expect(navigationItems({ role: 'CHEF', permissions }).map(link => link.href)).toContain('/admin/recipe-feedback');
});

it('keeps chart reading available while requiring an explicit editing grant', () => {
  expect(effectivePermissions('ADMINISTRATOR')).not.toContain('allergens.edit');
  expect(effectivePermissions('ADMINISTRATOR', { 'allergens.edit': true })).toContain('allergens.edit');
});

it('keeps mobile shortcuts in order and filters them out of More', () => {
  const actor = { role: 'SUPER_USER' as const };
  expect(mobileNavigationItems(actor).map(link => link.mobileLabel)).toEqual(['Recipes', 'Allergens', 'Noticeboard']);
  expect(navigationItems(actor, true).map(link => link.label)).toEqual(['Recipe Feedback', 'User Management', 'Access Settings', 'Settings']);
  expect(mobileNavigationItems({ role: 'CHEF', permissions: [] }).map(link => link.allowed)).toEqual([false, true, true]);
});
