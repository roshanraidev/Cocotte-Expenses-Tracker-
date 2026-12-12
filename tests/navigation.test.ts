import { expect, it } from 'vitest';
import { navigationActive, navigationItems } from '@/lib/navigation';

it('lists the four destinations for Super Users', () => {
  expect(navigationItems({ role: 'SUPER_USER' }).map(link => link.label)).toEqual([
    'Recipes', 'User Management', 'Access Settings', 'Settings',
  ]);
});

it('honours delegated user permissions and preserves account settings', () => {
  expect(navigationItems({ role: 'CHEF' }).map(link => link.href)).toEqual(['/recipes', '/settings']);
  expect(navigationItems({ role: 'CHEF', permissions: ['users.view'] }).map(link => link.href)).toEqual(['/admin/users', '/settings']);
  expect(navigationItems({ role: 'CHEF', permissions: [] }).map(link => link.href)).toEqual(['/settings']);
  expect(navigationActive('/recipes', '/recipes/abc')).toBe(true);
  expect(navigationActive('/recipes', '/recipes-old')).toBe(false);
});
