import { expect, it } from 'vitest';
import { effectivePermissions } from '@/lib/permissions';
import { navigationActive, navigationItems } from '@/lib/navigation';

it('lists the destinations for Super Users', () => {
  expect(navigationItems({ role: 'SUPER_USER' }).map(link => link.label)).toEqual([
    'Recipes', 'Recipe Feedback', 'User Management', 'Access Settings', 'Settings',
  ]);
});

it('honours delegated user permissions and preserves account settings', () => {
  expect(navigationItems({ role: 'CHEF' }).map(link => link.href)).toEqual(['/recipes', '/settings']);
  expect(navigationItems({ role: 'CHEF', permissions: ['users.view'] }).map(link => link.href)).toEqual(['/admin/users', '/settings']);
  expect(navigationItems({ role: 'CHEF', permissions: [] }).map(link => link.href)).toEqual(['/settings']);
  expect(navigationActive('/recipes', '/recipes/abc')).toBe(true);
  expect(navigationActive('/recipes', '/recipes-old')).toBe(false);
});

it('offers the review queue only to a Super User or an explicitly authorised staff member', () => {
  expect(effectivePermissions('ADMINISTRATOR')).not.toContain('feedback.view');
  const permissions = effectivePermissions('ADMINISTRATOR', { 'feedback.view': true });
  expect(navigationItems({ role: 'CHEF', permissions }).map(link => link.href)).toContain('/admin/recipe-feedback');
});
