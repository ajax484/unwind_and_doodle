import {
  Role,
  Permission,
  ALL_PERMISSIONS,
  ADMIN_PERMISSION_AREAS,
  AdminPermissionArea,
} from '../types/admin-team';
import { AdminOrganizationContext } from './auth.service';

/**
 * Maps each canonical admin area to the granular permissions it grants.
 */
export const AREA_PERMISSIONS: Record<AdminPermissionArea, readonly Permission[]> = {
  orders: [
    'orders.read',
    'orders.manage',
    'customers.read',
    'customers.manage',
    'discounts.read',
    'discounts.manage',
  ],
  products: [
    'products.read',
    'products.manage',
    'bundles.read',
    'bundles.manage',
    'inventory.read',
    'inventory.manage',
  ],
  reviews: ['reviews.read', 'reviews.manage'],
  email: ['email.read', 'email.manage'],
  delivery_fees: ['delivery_fees.read', 'delivery_fees.manage'],
  settings: [
    'settings.read',
    'settings.manage',
    'storefront.read',
    'storefront.manage',
    'organization.read',
  ],
  reports: ['reports.read', 'analytics.read'],
};

/**
 * Default areas per role when a member has no explicit `allowed_areas` override.
 */
export const DEFAULT_ROLE_AREAS: Record<Role, readonly AdminPermissionArea[]> = {
  owner: ADMIN_PERMISSION_AREAS,
  admin: ADMIN_PERMISSION_AREAS,
  staff: ['orders', 'products', 'reviews', 'reports'],
};

/**
 * Static mapping of roles to their default permitted capabilities.
 * Used when a member has no explicit `allowedAreas` override.
 */
export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  owner: ALL_PERMISSIONS,
  admin: [
    'products.read',
    'products.manage',
    'bundles.read',
    'bundles.manage',
    'inventory.read',
    'inventory.manage',
    'orders.read',
    'orders.manage',
    'customers.read',
    'customers.manage',
    'discounts.read',
    'discounts.manage',
    'reviews.read',
    'reviews.manage',
    'email.read',
    'email.manage',
    'delivery_fees.read',
    'delivery_fees.manage',
    'settings.read',
    'settings.manage',
    'storefront.read',
    'storefront.manage',
    'reports.read',
    'analytics.read',
    'team.read',
    'team.manage',
    'organization.read',
  ],
  staff: [
    'products.read',
    'products.manage',
    'bundles.read',
    'bundles.manage',
    'inventory.read',
    'inventory.manage',
    'orders.read',
    'orders.manage',
    'customers.read',
    'customers.manage',
    'discounts.read',
    'reviews.read',
    'reviews.manage',
    'storefront.read',
    'reports.read',
    'analytics.read',
    'organization.read',
  ],
};

/**
 * Normalizes raw allowed areas to valid canonical AdminPermissionArea entries.
 */
export function normalizeAllowedAreas(
  rawAreas: readonly string[] | null | undefined
): AdminPermissionArea[] | null {
  if (rawAreas === null || rawAreas === undefined) {
    return null;
  }
  const validSet = new Set<string>(ADMIN_PERMISSION_AREAS);
  const seen = new Set<AdminPermissionArea>();
  const result: AdminPermissionArea[] = [];
  for (const area of rawAreas) {
    const normalized = String(area).trim().toLowerCase();
    if (validSet.has(normalized) && !seen.has(normalized as AdminPermissionArea)) {
      seen.add(normalized as AdminPermissionArea);
      result.push(normalized as AdminPermissionArea);
    }
  }
  return result;
}

/**
 * Checks if a given role possesses a specific default permission.
 */
export function can(role: Role | string | undefined | null, permission: Permission): boolean {
  if (!role) return false;
  const normalizedRole = role.toLowerCase() as Role;
  const permissions = ROLE_PERMISSIONS[normalizedRole];
  if (!permissions) return false;
  return permissions.includes(permission);
}

/**
 * Returns the default list of active permissions for a given role.
 */
export function getRolePermissions(role: Role | string | undefined | null): Permission[] {
  if (!role) return [];
  const normalizedRole = role.toLowerCase() as Role;
  return [...(ROLE_PERMISSIONS[normalizedRole] || [])];
}

/**
 * Resolves the effective allowed areas for a member based on role and optional area overrides.
 * Owners always retain access to all areas.
 */
export function getMemberAreas(
  role: Role | string | undefined | null,
  allowedAreas?: readonly string[] | null
): AdminPermissionArea[] {
  if (!role) return [];
  const normalizedRole = role.toLowerCase() as Role;
  if (normalizedRole === 'owner') {
    return [...ADMIN_PERMISSION_AREAS];
  }
  const normalized = normalizeAllowedAreas(allowedAreas);
  if (normalized !== null) {
    return normalized;
  }
  return [...(DEFAULT_ROLE_AREAS[normalizedRole] || [])];
}

/**
 * Resolves the effective permissions for a member based on role and optional area overrides.
 * Owners always retain ALL_PERMISSIONS.
 * When `allowedAreas` is explicitly configured (non-null array) for non-owners,
 * operational permissions are derived strictly from those areas.
 */
export function getMemberPermissions(
  role: Role | string | undefined | null,
  allowedAreas?: readonly string[] | null
): Permission[] {
  if (!role) return [];
  const normalizedRole = role.toLowerCase() as Role;
  if (normalizedRole === 'owner') {
    return [...ALL_PERMISSIONS];
  }

  const normalized = normalizeAllowedAreas(allowedAreas);
  if (normalized === null) {
    return getRolePermissions(normalizedRole);
  }

  const permSet = new Set<Permission>();
  for (const area of normalized) {
    for (const perm of AREA_PERMISSIONS[area]) {
      permSet.add(perm);
    }
  }

  // Admins with custom operational areas keep team management unless demoted to staff
  if (normalizedRole === 'admin') {
    permSet.add('team.read');
    permSet.add('team.manage');
    permSet.add('organization.read');
  }

  return Array.from(permSet);
}

/**
 * Verifies if an authenticated admin/member context has the required permission.
 */
export function hasPermission(
  context: AdminOrganizationContext,
  permission: Permission
): boolean {
  if (!context?.membership?.role) return false;
  if (context.membership.isActive === false) return false;
  const effectivePermissions = getMemberPermissions(
    context.membership.role,
    context.membership.allowedAreas
  );
  return effectivePermissions.includes(permission);
}

/**
 * Verifies if an authenticated admin/member context has access to a given admin area.
 */
export function hasAreaAccess(
  context: AdminOrganizationContext,
  area: AdminPermissionArea
): boolean {
  if (!context?.membership?.role) return false;
  if (context.membership.isActive === false) return false;
  const effectiveAreas = getMemberAreas(
    context.membership.role,
    context.membership.allowedAreas
  );
  return effectiveAreas.includes(area);
}

/**
 * Asserts that the authenticated admin/member context has the required permission.
 * Throws a descriptive 403 Forbidden error if unauthorized.
 */
export function requirePermission(
  context: AdminOrganizationContext,
  permission: Permission
): void {
  if (!hasPermission(context, permission)) {
    throw new Error(
      `Forbidden: Insufficient privileges. Required permission '${permission}' for organization '${context.organization.name}'.`
    );
  }
}

/**
 * Asserts that the authenticated admin/member context has access to a given admin area.
 * Throws a descriptive 403 Forbidden error if unauthorized.
 */
export function requireAreaAccess(
  context: AdminOrganizationContext,
  area: AdminPermissionArea
): void {
  if (!hasAreaAccess(context, area)) {
    throw new Error(
      `Forbidden: Insufficient privileges. Access to '${area}' area is required for organization '${context.organization.name}'.`
    );
  }
}

/**
 * Maps an admin UI route pathname to the required permission/area guard.
 * Returns null for routes accessible to any active authenticated admin member (e.g. /admin dashboard).
 */
export function getRequiredPermissionForAdminPath(
  pathname: string
): Permission | null {
  if (!pathname || pathname === '/admin' || pathname === '/admin/') {
    return null;
  }

  // Specific settings sub-routes first
  if (pathname.startsWith('/admin/settings/team')) {
    return 'team.read';
  }
  if (
    pathname.startsWith('/admin/settings/delivery') ||
    pathname.startsWith('/admin/settings/locations')
  ) {
    return 'delivery_fees.read';
  }
  if (
    pathname.startsWith('/admin/settings/email') ||
    pathname.startsWith('/admin/settings/service-emails')
  ) {
    return 'email.read';
  }
  if (pathname.startsWith('/admin/settings')) {
    return 'settings.read';
  }
  if (pathname.startsWith('/admin/audit-logs')) {
    return 'team.read';
  }

  // Core operational sections
  if (
    pathname.startsWith('/admin/orders') ||
    pathname.startsWith('/admin/payments') ||
    pathname.startsWith('/admin/discounts') ||
    pathname.startsWith('/admin/customers')
  ) {
    return 'orders.read';
  }

  if (
    pathname.startsWith('/admin/products') ||
    pathname.startsWith('/admin/categories') ||
    pathname.startsWith('/admin/inventory') ||
    pathname.startsWith('/admin/customizations')
  ) {
    return 'products.read';
  }

  if (pathname.startsWith('/admin/reviews')) {
    return 'reviews.read';
  }

  if (pathname.startsWith('/admin/marketing')) {
    return 'email.read';
  }

  if (pathname.startsWith('/admin/analytics')) {
    return 'reports.read';
  }

  return null;
}

/**
 * Maps an admin API route pathname + HTTP method to the required permission.
 * Returns null for routes accessible to any active authenticated admin member (e.g. /api/admin/session).
 */
export function getRequiredPermissionForAdminApiPath(
  pathname: string,
  method: string = 'GET'
): Permission | null {
  if (!pathname || !pathname.startsWith('/api/admin')) {
    return null;
  }

  const isRead = method.toUpperCase() === 'GET' || method.toUpperCase() === 'HEAD';

  if (pathname === '/api/admin/session' || pathname.startsWith('/api/admin/session/')) {
    return null;
  }

  if (pathname.startsWith('/api/admin/team')) {
    return isRead ? 'team.read' : 'team.manage';
  }

  if (pathname.startsWith('/api/admin/audit-logs')) {
    return 'team.read';
  }

  // Specific settings sub-areas before generic /api/admin/settings
  if (
    pathname.startsWith('/api/admin/settings/delivery-zones') ||
    pathname.startsWith('/api/admin/settings/delivery-rates') ||
    pathname.startsWith('/api/admin/settings/delivery-rate-templates') ||
    pathname.startsWith('/api/admin/settings/locations')
  ) {
    return isRead ? 'delivery_fees.read' : 'delivery_fees.manage';
  }

  if (
    pathname.startsWith('/api/admin/settings/email') ||
    pathname.startsWith('/api/admin/settings/service-emails') ||
    pathname.startsWith('/api/admin/marketing')
  ) {
    return isRead ? 'email.read' : 'email.manage';
  }

  if (pathname.startsWith('/api/admin/settings')) {
    return isRead ? 'settings.read' : 'settings.manage';
  }

  if (
    pathname.startsWith('/api/admin/orders') ||
    pathname.startsWith('/api/admin/payments') ||
    pathname.startsWith('/api/admin/discounts') ||
    pathname.startsWith('/api/admin/customers')
  ) {
    return isRead ? 'orders.read' : 'orders.manage';
  }

  if (
    pathname.startsWith('/api/admin/products') ||
    pathname.startsWith('/api/admin/categories') ||
    pathname.startsWith('/api/admin/inventory') ||
    pathname.startsWith('/api/admin/customizations') ||
    pathname.startsWith('/api/admin/themes')
  ) {
    return isRead ? 'products.read' : 'products.manage';
  }

  if (pathname.startsWith('/api/admin/reviews')) {
    return isRead ? 'reviews.read' : 'reviews.manage';
  }

  if (pathname.startsWith('/api/admin/analytics')) {
    return 'reports.read';
  }

  return null;
}
