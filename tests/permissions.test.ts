import { expect, it } from 'vitest';
import { ALL_PERMISSIONS, can, effectivePermissions, parseOverrides, storedOverrides, storedPermissions } from '@/lib/permissions';

it('retains recipe access for existing Chef and delegated staff roles', () => {
  expect(can({ role: 'CHEF' }, 'recipes.view')).toBe(true);
  expect(can({ role: 'CHEF' }, 'recipes.create')).toBe(false);
  expect(effectivePermissions('MANAGER')).toEqual(['recipes.view', 'recipes.create', 'recipes.edit']);
  expect(effectivePermissions('SUPER_USER')).toEqual(ALL_PERMISSIONS);
});

it('requires module view permission for each delegated action', () => {
  expect(effectivePermissions('HEAD_CHEF', { 'recipes.view': false, 'users.permissions': true })).toEqual([]);
  expect(effectivePermissions('HEAD_CHEF', { 'users.view': true, 'users.permissions': true })).toContain('users.permissions');
});

it('loads legacy stored data and validates new writes', () => {
  expect(storedOverrides({ 'reports.export': true, 'recipes.archive': false, 'users.view': 'yes' })).toEqual({ 'recipes.archive': false });
  expect(storedPermissions(['recipes.view', 'sales.view', 1])).toEqual(['recipes.view']);
  expect(() => parseOverrides({ 'sales.view': true })).toThrow('Unknown permission');
});
