/** Public permission names only. Authorization always uses the authenticated server actor. */
export const PERMISSION_MODULES=[
 {name:'Recipes',actions:[['recipes.view','View'],['recipes.create','Create'],['recipes.edit','Edit recipes & categories'],['recipes.archive','Archive'],['recipes.restore','Restore']]},
 {name:'Allergen Chart',actions:[['allergens.edit','Edit and verify chart']]},
 {name:'Recipe Feedback',actions:[['feedback.view','Manage recipe feedback']]},
 {name:'User Management',actions:[['users.view','View'],['users.create','Create'],['users.edit','Edit profile & roles'],['users.deactivate','Activate / deactivate'],['users.permissions','Manage permissions'],['users.reset','Issue password reset']]},
] as const;
export type Permission=typeof PERMISSION_MODULES[number]['actions'][number][0];
export const ALL_PERMISSIONS:Permission[]=PERMISSION_MODULES.flatMap(m=>m.actions.map(a=>a[0]));
export const ROLE_LABELS={SUPER_USER:'Super User',ADMINISTRATOR:'Administrator',MANAGER:'Manager',HEAD_CHEF:'Head Chef',SOUS_CHEF:'Sous Chef',KITCHEN_STAFF:'Kitchen Staff',VIEWER:'Viewer'} as const;
export type AccessRole=keyof typeof ROLE_LABELS;
export type Overrides=Partial<Record<Permission,boolean>>;
export const LEGACY_CHEF: Permission[] = ['recipes.view'];
export const DEFAULT_PERMISSIONS: Record<AccessRole, readonly Permission[]> = {
  SUPER_USER: ALL_PERMISSIONS,
  ADMINISTRATOR: ALL_PERMISSIONS.filter(p => !p.startsWith('users.') && p !== 'feedback.view' && !p.startsWith('allergens.')),
  MANAGER: ['recipes.view', 'recipes.create', 'recipes.edit'],
  HEAD_CHEF: ['recipes.view', 'recipes.create', 'recipes.edit'],
  SOUS_CHEF: LEGACY_CHEF,
  KITCHEN_STAFF: LEGACY_CHEF,
  VIEWER: LEGACY_CHEF,
};
export type PermissionActor={role:'CHEF'|'SUPER_USER';permissions?:readonly Permission[]};
export function can(actor:PermissionActor,permission:Permission){return actor.permissions?actor.permissions.includes(permission):actor.role==='SUPER_USER'||LEGACY_CHEF.includes(permission);}
export function effectivePermissions(role:AccessRole,overrides:Overrides={},defaults:readonly Permission[]=DEFAULT_PERMISSIONS[role]):Permission[]{
 if(role==='SUPER_USER')return [...ALL_PERMISSIONS];
 const result=new Set(defaults);for(const [p,value] of Object.entries(overrides))if(ALL_PERMISSIONS.includes(p as Permission)){if(value)result.add(p as Permission);else result.delete(p as Permission);}
 return ALL_PERMISSIONS.filter(p=>result.has(p)&&(p==='allergens.edit'||result.has((p.split('.')[0]+'.view') as Permission)));
}
export function parseOverrides(raw:unknown):Overrides{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('Invalid permission overrides.');
 const out:Overrides={};for(const [key,value] of Object.entries(raw)){if(!ALL_PERMISSIONS.includes(key as Permission)||typeof value!=='boolean')throw new Error('Unknown permission or invalid value.');out[key as Permission]=value;}
 return out;
}
/** Accept persisted grants from older releases while keeping new writes strict. */
export function storedOverrides(raw: unknown): Overrides {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter(([key, value]) =>
    ALL_PERMISSIONS.includes(key as Permission) && typeof value === 'boolean'));
}

export function storedPermissions(raw: unknown): Permission[] {
  return Array.isArray(raw) ? raw.filter((key): key is Permission => ALL_PERMISSIONS.includes(key)) : [];
}
