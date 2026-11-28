import { z } from 'zod';

export const ADMIN_ROLES = ['owner', 'admin', 'staff'] as const;
export type Role = (typeof ADMIN_ROLES)[number];

export const RoleSchema = z.enum(ADMIN_ROLES);

export const ADMIN_PERMISSION_AREAS = [
  'orders',
  'products',
  'reviews',
  'email',
  'delivery_fees',
  'settings',
  'reports',
] as const;

export type AdminPermissionArea = (typeof ADMIN_PERMISSION_AREAS)[number];

export const AdminPermissionAreaSchema = z.enum(ADMIN_PERMISSION_AREAS);

export const ADMIN_AREA_LABELS: Record<AdminPermissionArea, string> = {
  orders: 'Orders',
  products: 'Products',
  reviews: 'Reviews',
  email: 'Email',
  delivery_fees: 'Delivery Fees',
  settings: 'Settings',
  reports: 'Reports',
};

export const ALL_PERMISSIONS = [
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
  'organization.manage',
  'billing.read',
  'billing.manage',
] as const;

export type Permission = (typeof ALL_PERMISSIONS)[number];

export interface TeamMember {
  id: string;
  organizationId: string;
  userId: string;
  role: Role;
  allowedAreas: AdminPermissionArea[] | null;
  effectiveAreas: AdminPermissionArea[];
  isActive: boolean;
  disabledAt?: string | null;
  createdAt: string;
  user: {
    id: string;
    email: string;
    fullName?: string;
    avatarUrl?: string;
  };
}

export interface TeamInvitation {
  id: string;
  organizationId: string;
  email: string;
  role: Role;
  allowedAreas?: AdminPermissionArea[] | null;
  displayName?: string | null;
  expiresAt: string;
  acceptedAt?: string | null;
  invitedBy?: string | null;
  createdAt: string;
  invitedByEmail?: string | null;
}

export const InviteTeamMemberSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
  role: RoleSchema,
  displayName: z.string().trim().min(1).max(120).optional(),
  allowedAreas: z.array(AdminPermissionAreaSchema).nullable().optional(),
});

export type InviteTeamMemberInput = z.infer<typeof InviteTeamMemberSchema>;

export const CreateStaffMemberSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
  fullName: z.string().trim().min(1, 'Full name is required').max(120),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  role: z.enum(['admin', 'staff']).default('staff'),
  allowedAreas: z.array(AdminPermissionAreaSchema).nullable().optional(),
});

export type CreateStaffMemberInput = z.infer<typeof CreateStaffMemberSchema>;

export const UpdateMemberRoleSchema = z
  .object({
    role: RoleSchema.optional(),
    allowedAreas: z.array(AdminPermissionAreaSchema).nullable().optional(),
    isActive: z.boolean().optional(),
    displayName: z.string().trim().min(1).max(120).optional(),
  })
  .refine(
    (data) =>
      data.role !== undefined ||
      data.allowedAreas !== undefined ||
      data.isActive !== undefined ||
      data.displayName !== undefined,
    { message: 'At least one field must be provided to update' }
  );

export type UpdateMemberRoleInput = z.infer<typeof UpdateMemberRoleSchema>;

export const AcceptInvitationSchema = z.object({
  token: z.string().trim().min(10, 'Invalid invitation token'),
});

export type AcceptInvitationInput = z.infer<typeof AcceptInvitationSchema>;

export const AcceptInvitationBodySchema = z.object({
  password: z.string().trim().min(6, 'Password must be at least 6 characters').optional(),
  fullName: z.string().trim().min(1, 'Full name cannot be empty').optional(),
  mode: z.enum(['signup', 'signin', 'auto']).optional(),
});

export type AcceptInvitationBodyInput = z.infer<typeof AcceptInvitationBodySchema>;

export interface PublicInvitationDetail {
  organizationName: string;
  organizationSlug: string;
  email: string;
  role: Role;
  allowedAreas?: AdminPermissionArea[] | null;
  expiresAt: string;
  isExpired: boolean;
  isAccepted: boolean;
}
