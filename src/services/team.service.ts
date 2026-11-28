import { SupabaseClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import { Database } from '../lib/supabase/types';
import { getConfig } from '../lib/config';
import { AdminOrganizationContext, recordAdminAuditLog } from './auth.service';
import {
  requirePermission,
  getMemberAreas,
  normalizeAllowedAreas,
} from './permission.service';
import { dispatchTransactionalEmail } from './notification.service';
import {
  Role,
  AdminPermissionArea,
  TeamMember,
  TeamInvitation,
  InviteTeamMemberInput,
  InviteTeamMemberSchema,
  CreateStaffMemberInput,
  CreateStaffMemberSchema,
  UpdateMemberRoleInput,
  UpdateMemberRoleSchema,
  PublicInvitationDetail,
} from '../types/admin-team';

/**
 * Lists all members (active and disabled) of an organization.
 */
export async function listTeamMembers(
  supabase: SupabaseClient<Database>,
  organizationId: string
): Promise<TeamMember[]> {
  const { data: members, error } = await supabase
    .from('organization_members')
    .select(
      'id, organization_id, user_id, role, allowed_areas, is_active, disabled_at, display_name, email, created_at'
    )
    .eq('organization_id', organizationId)
    .order('created_at', { ascending: true });

  if (error) {
    throw new Error(`Failed to list team members: ${error.message}`);
  }

  if (!members || members.length === 0) {
    return [];
  }

  const userIds = members.map((m) => m.user_id);

  const { data: customers } = await supabase
    .from('customers')
    .select('user_id, email, first_name, last_name')
    .in('user_id', userIds);

  const customerMap = new Map<string, { email: string; fullName?: string }>();
  if (customers) {
    for (const c of customers) {
      if (c.user_id) {
        const fullName = [c.first_name, c.last_name].filter(Boolean).join(' ');
        customerMap.set(c.user_id, {
          email: c.email,
          fullName: fullName || undefined,
        });
      }
    }
  }

  return members.map((m: any) => {
    const cust = customerMap.get(m.user_id);
    const role = (m.role || 'staff') as Role;
    const allowedAreas = normalizeAllowedAreas(m.allowed_areas);
    const email =
      m.email || cust?.email || `user_${m.user_id.substring(0, 8)}@store.internal`;
    const fullName = m.display_name || cust?.fullName || undefined;

    return {
      id: m.id,
      organizationId: m.organization_id,
      userId: m.user_id,
      role,
      allowedAreas,
      effectiveAreas: getMemberAreas(role, allowedAreas),
      isActive: m.is_active !== false,
      disabledAt: m.disabled_at || null,
      createdAt: m.created_at,
      user: {
        id: m.user_id,
        email,
        fullName,
      },
    };
  });
}

/**
 * Lists pending/active invitations for an organization.
 */
export async function listTeamInvitations(
  supabase: SupabaseClient<Database>,
  organizationId: string
): Promise<TeamInvitation[]> {
  const { data: invitations, error } = await supabase
    .from('organization_invitations')
    .select(
      'id, organization_id, email, role, allowed_areas, display_name, expires_at, accepted_at, invited_by, created_at'
    )
    .eq('organization_id', organizationId)
    .is('accepted_at', null)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`Failed to list team invitations: ${error.message}`);
  }

  return (invitations || []).map((inv: any) => ({
    id: inv.id,
    organizationId: inv.organization_id,
    email: inv.email,
    role: (inv.role || 'staff') as Role,
    allowedAreas: normalizeAllowedAreas(inv.allowed_areas),
    displayName: inv.display_name || null,
    expiresAt: inv.expires_at,
    acceptedAt: inv.accepted_at,
    invitedBy: inv.invited_by,
    createdAt: inv.created_at,
  }));
}

/**
 * Creates a staff account directly (Supabase Auth user + organization_members row)
 * with assigned role and per-area permissions.
 */
export async function createStaffMember(
  supabase: SupabaseClient<Database>,
  context: AdminOrganizationContext,
  rawInput: CreateStaffMemberInput
): Promise<TeamMember> {
  requirePermission(context, 'team.manage');

  const input = CreateStaffMemberSchema.parse(rawInput);
  const normalizedEmail = input.email.trim().toLowerCase();
  const displayName = input.fullName.trim();
  const normalizedAreas =
    input.allowedAreas !== undefined
      ? normalizeAllowedAreas(input.allowedAreas)
      : null;

  // Check if this email is already a member
  const members = await listTeamMembers(supabase, context.organization.id);
  const existingMember = members.find(
    (m) => m.user.email.toLowerCase() === normalizedEmail
  );
  if (existingMember) {
    throw new Error(
      `Invalid staff account: User '${normalizedEmail}' is already a member of this organization`
    );
  }

  // Create Auth user via Supabase Admin API
  const adminAuth = (supabase as any)?.auth?.admin;
  if (!adminAuth || typeof adminAuth.createUser !== 'function') {
    throw new Error('Supabase Auth admin API is unavailable for direct staff creation');
  }

  const { data: createdAuth, error: authError } = await adminAuth.createUser({
    email: normalizedEmail,
    password: input.password,
    email_confirm: true,
    user_metadata: {
      full_name: displayName,
      role: input.role,
    },
  });

  if (authError || !createdAuth?.user?.id) {
    throw new Error(
      `Failed to create staff auth account: ${authError?.message || 'Auth user creation failed'}`
    );
  }

  const userId = createdAuth.user.id;

  const { data: newMember, error: memberError } = await supabase
    .from('organization_members')
    .insert({
      organization_id: context.organization.id,
      user_id: userId,
      role: input.role,
      allowed_areas: normalizedAreas,
      is_active: true,
      display_name: displayName,
      email: normalizedEmail,
    })
    .select(
      'id, organization_id, user_id, role, allowed_areas, is_active, disabled_at, display_name, email, created_at'
    )
    .single();

  if (memberError || !newMember) {
    throw new Error(
      `Failed to create staff membership: ${memberError?.message || 'Database insert failed'}`
    );
  }

  const role = (newMember.role || input.role) as Role;
  const effectiveAreas = getMemberAreas(role, normalizedAreas);

  await recordAdminAuditLog(supabase, {
    organizationId: context.organization.id,
    actorId: context.user.id,
    action: 'create',
    entityType: 'organization_member',
    entityId: newMember.id,
    afterData: {
      email: normalizedEmail,
      displayName,
      role,
      allowedAreas: normalizedAreas,
      effectiveAreas,
      isActive: true,
      createdDirectly: true,
    },
  });

  return {
    id: newMember.id,
    organizationId: newMember.organization_id,
    userId: newMember.user_id,
    role,
    allowedAreas: normalizedAreas,
    effectiveAreas,
    isActive: true,
    disabledAt: null,
    createdAt: newMember.created_at,
    user: {
      id: newMember.user_id,
      email: normalizedEmail,
      fullName: displayName,
    },
  };
}

/**
 * Creates and dispatches a new team invitation.
 */
export async function createTeamInvitation(
  supabase: SupabaseClient<Database>,
  context: AdminOrganizationContext,
  rawInput: InviteTeamMemberInput
): Promise<TeamInvitation> {
  requirePermission(context, 'team.manage');

  const input = InviteTeamMemberSchema.parse(rawInput);
  const normalizedEmail = input.email.trim().toLowerCase();

  // Edge case 1: Self invite
  if (context.user.email && context.user.email.toLowerCase() === normalizedEmail) {
    throw new Error('Invalid invitation: You cannot invite yourself to the organization');
  }

  // Edge case 2: Admin attempting to assign 'owner' role without being owner
  if (input.role === 'owner' && context.membership.role !== 'owner') {
    throw new Error('Forbidden: Only organization owners can invite or assign the owner role');
  }

  // Edge case 3: Check if this email is already a member
  const members = await listTeamMembers(supabase, context.organization.id);
  const existingMember = members.find((m) => m.user.email.toLowerCase() === normalizedEmail);
  if (existingMember) {
    throw new Error(
      `Invalid invitation: User '${normalizedEmail}' is already a member of this organization`
    );
  }

  // Edge case 4: Check if there's already an active unexpired invitation
  const { data: existingInvites } = await supabase
    .from('organization_invitations')
    .select('id, expires_at, accepted_at')
    .eq('organization_id', context.organization.id)
    .eq('email', normalizedEmail)
    .is('accepted_at', null)
    .gt('expires_at', new Date().toISOString());

  if (existingInvites && existingInvites.length > 0) {
    throw new Error(
      `An active invitation for '${normalizedEmail}' already exists. You can resend or cancel it from the pending invitations list.`
    );
  }

  const normalizedAreas =
    input.role === 'owner' ? null : normalizeAllowedAreas(input.allowedAreas);

  // Generate cryptographically secure 32-byte hex token (64 characters)
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(); // 7 days

  const { data: invitation, error } = await supabase
    .from('organization_invitations')
    .insert({
      organization_id: context.organization.id,
      email: normalizedEmail,
      role: input.role,
      allowed_areas: normalizedAreas,
      display_name: input.displayName?.trim() || null,
      token,
      expires_at: expiresAt,
      invited_by: context.user.id,
    })
    .select(
      'id, organization_id, email, role, allowed_areas, display_name, expires_at, accepted_at, invited_by, created_at'
    )
    .single();

  if (error || !invitation) {
    throw new Error(`Failed to create team invitation: ${error?.message || 'Database insert failed'}`);
  }

  // Dispatch transactional email
  const { appUrl } = getConfig();
  const inviteUrl = `${appUrl}/invite/${token}`;

  await dispatchTransactionalEmail({
    to: normalizedEmail,
    subject: `You've been invited to join ${context.organization.name} — Unwind and Doodle`,
    template: 'team_invitation',
    data: {
      inviteUrl,
      organizationName: context.organization.name,
      role: input.role,
      invitedBy: context.user.email || 'An administrator',
      expiresAt,
    },
  });

  // Record audit log (NEVER log the token)
  await recordAdminAuditLog(supabase, {
    organizationId: context.organization.id,
    actorId: context.user.id,
    action: 'create',
    entityType: 'organization_invitation',
    entityId: invitation.id,
    afterData: {
      email: normalizedEmail,
      displayName: input.displayName?.trim() || null,
      role: input.role,
      allowedAreas: normalizedAreas,
      expiresAt,
    },
  });

  return {
    id: invitation.id,
    organizationId: invitation.organization_id,
    email: invitation.email,
    role: invitation.role as Role,
    allowedAreas: normalizeAllowedAreas((invitation as any).allowed_areas),
    displayName: (invitation as any).display_name || null,
    expiresAt: invitation.expires_at,
    acceptedAt: invitation.accepted_at,
    invitedBy: invitation.invited_by,
    createdAt: invitation.created_at,
  };
}

/**
 * Resends an existing active invitation and extends its expiration.
 */
export async function resendTeamInvitation(
  supabase: SupabaseClient<Database>,
  context: AdminOrganizationContext,
  invitationId: string
): Promise<TeamInvitation> {
  requirePermission(context, 'team.manage');

  const { data: invitation, error } = await supabase
    .from('organization_invitations')
    .select('*')
    .eq('id', invitationId)
    .eq('organization_id', context.organization.id)
    .maybeSingle();

  if (error || !invitation) {
    throw new Error('Invitation not found or does not belong to this organization');
  }

  if (invitation.accepted_at) {
    throw new Error('Cannot resend: This invitation has already been accepted');
  }

  // Extend expiration by another 7 days
  const newExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  // Refresh token for security
  const newToken = crypto.randomBytes(32).toString('hex');

  const { data: updated, error: updateError } = await supabase
    .from('organization_invitations')
    .update({
      token: newToken,
      expires_at: newExpiresAt,
      updated_at: new Date().toISOString(),
    })
    .eq('id', invitationId)
    .select(
      'id, organization_id, email, role, allowed_areas, display_name, expires_at, accepted_at, invited_by, created_at'
    )
    .single();

  if (updateError || !updated) {
    throw new Error(`Failed to update invitation: ${updateError?.message || 'Update failed'}`);
  }

  // Dispatch email
  const { appUrl } = getConfig();
  const inviteUrl = `${appUrl}/invite/${newToken}`;

  await dispatchTransactionalEmail({
    to: updated.email,
    subject: `Invitation Reminder: Join ${context.organization.name} — Unwind and Doodle`,
    template: 'team_invitation',
    data: {
      inviteUrl,
      organizationName: context.organization.name,
      role: updated.role,
      invitedBy: context.user.email || 'An administrator',
      expiresAt: newExpiresAt,
    },
  });

  // Record audit log
  await recordAdminAuditLog(supabase, {
    organizationId: context.organization.id,
    actorId: context.user.id,
    action: 'update',
    entityType: 'organization_invitation',
    entityId: updated.id,
    afterData: {
      action: 'resend',
      email: updated.email,
      expiresAt: newExpiresAt,
    },
  });

  return {
    id: updated.id,
    organizationId: updated.organization_id,
    email: updated.email,
    role: updated.role as Role,
    allowedAreas: normalizeAllowedAreas((updated as any).allowed_areas),
    displayName: (updated as any).display_name || null,
    expiresAt: updated.expires_at,
    acceptedAt: updated.accepted_at,
    invitedBy: updated.invited_by,
    createdAt: updated.created_at,
  };
}

/**
 * Cancels/revokes a pending invitation.
 */
export async function cancelTeamInvitation(
  supabase: SupabaseClient<Database>,
  context: AdminOrganizationContext,
  invitationId: string
): Promise<{ success: boolean }> {
  requirePermission(context, 'team.manage');

  const { data: invitation, error } = await supabase
    .from('organization_invitations')
    .select('id, organization_id, email, role, accepted_at')
    .eq('id', invitationId)
    .eq('organization_id', context.organization.id)
    .maybeSingle();

  if (error || !invitation) {
    throw new Error('Invitation not found or does not belong to this organization');
  }

  if (invitation.accepted_at) {
    throw new Error('Cannot cancel: This invitation has already been accepted');
  }

  const { error: deleteError } = await supabase
    .from('organization_invitations')
    .delete()
    .eq('id', invitationId);

  if (deleteError) {
    throw new Error(`Failed to cancel invitation: ${deleteError.message}`);
  }

  // Record audit log
  await recordAdminAuditLog(supabase, {
    organizationId: context.organization.id,
    actorId: context.user.id,
    action: 'delete',
    entityType: 'organization_invitation',
    entityId: invitationId,
    beforeData: {
      email: invitation.email,
      role: invitation.role,
    },
  });

  return { success: true };
}

/**
 * Retrieves public-safe invitation details by token.
 */
export async function getInvitationByToken(
  supabase: SupabaseClient<Database>,
  token: string
): Promise<PublicInvitationDetail> {
  if (!token || token.trim().length < 10) {
    throw new Error('Invalid invitation token');
  }

  const { data: invitation, error } = await supabase
    .from('organization_invitations')
    .select('id, organization_id, email, role, allowed_areas, expires_at, accepted_at')
    .eq('token', token.trim())
    .maybeSingle();

  if (error || !invitation) {
    throw new Error('Invalid or expired invitation token');
  }

  const { data: org } = await supabase
    .from('organizations')
    .select('name, slug')
    .eq('id', invitation.organization_id)
    .maybeSingle();

  const isExpired = new Date(invitation.expires_at).getTime() < Date.now();
  const isAccepted = Boolean(invitation.accepted_at);

  return {
    organizationName: org?.name || 'Unwind & Doodle Store',
    organizationSlug: org?.slug || 'unwind-store',
    email: invitation.email,
    role: invitation.role as Role,
    allowedAreas: normalizeAllowedAreas((invitation as any).allowed_areas),
    expiresAt: invitation.expires_at,
    isExpired,
    isAccepted,
  };
}

/**
 * Accepts an invitation for an authenticated user.
 */
export async function acceptTeamInvitation(
  supabase: SupabaseClient<Database>,
  user: { id: string; email?: string; user_metadata?: Record<string, any> },
  token: string
): Promise<{ success: boolean; organizationId: string; role: Role }> {
  if (!user || !user.id) {
    throw new Error('Authentication required: Please sign in to accept this invitation');
  }

  if (!user.email) {
    throw new Error('Authentication error: User account does not have a verified email');
  }

  if (!token || token.trim().length < 10) {
    throw new Error('Invalid invitation token');
  }

  // 1. Fetch invitation record
  const { data: invitation, error } = await supabase
    .from('organization_invitations')
    .select('id, organization_id, email, role, allowed_areas, display_name, expires_at, accepted_at')
    .eq('token', token.trim())
    .maybeSingle();

  if (error || !invitation) {
    throw new Error('Invalid invitation: The link is invalid or does not exist');
  }

  if (invitation.accepted_at) {
    throw new Error('This invitation has already been accepted and cannot be reused');
  }

  if (new Date(invitation.expires_at).getTime() < Date.now()) {
    throw new Error('This invitation has expired. Please ask an administrator to send a new invite.');
  }

  // 2. Verify email matches
  if (user.email.trim().toLowerCase() !== invitation.email.trim().toLowerCase()) {
    throw new Error(
      `Email mismatch: This invitation was issued for '${invitation.email}', but you are currently signed in as '${user.email}'. Please sign in with the invited email account.`
    );
  }

  // 3. Check if already a member
  const { data: existingMember } = await supabase
    .from('organization_members')
    .select('id, role')
    .eq('organization_id', invitation.organization_id)
    .eq('user_id', user.id)
    .maybeSingle();

  if (existingMember) {
    // Mark invitation as accepted since user is already member
    await supabase
      .from('organization_invitations')
      .update({ accepted_at: new Date().toISOString() })
      .eq('id', invitation.id);

    return {
      success: true,
      organizationId: invitation.organization_id,
      role: existingMember.role as Role,
    };
  }

  const invitedAreas = normalizeAllowedAreas((invitation as any).allowed_areas);
  const invitedName =
    (invitation as any).display_name ||
    (user.user_metadata?.full_name as string | undefined) ||
    null;

  // 4. Create membership
  const { data: newMember, error: memberError } = await supabase
    .from('organization_members')
    .insert({
      organization_id: invitation.organization_id,
      user_id: user.id,
      role: invitation.role,
      allowed_areas: invitedAreas,
      is_active: true,
      display_name: invitedName,
      email: user.email.trim().toLowerCase(),
    })
    .select('id, organization_id, user_id, role')
    .single();

  if (memberError || !newMember) {
    throw new Error(`Failed to join organization: ${memberError?.message || 'Insert membership failed'}`);
  }

  // 5. Mark invitation accepted
  await supabase
    .from('organization_invitations')
    .update({ accepted_at: new Date().toISOString() })
    .eq('id', invitation.id);

  // 6. Record audit log
  await recordAdminAuditLog(supabase, {
    organizationId: invitation.organization_id,
    actorId: user.id,
    action: 'create',
    entityType: 'organization_member',
    entityId: newMember.id,
    afterData: {
      email: user.email,
      displayName: invitedName,
      role: invitation.role,
      allowedAreas: invitedAreas,
      invitationId: invitation.id,
    },
  });

  return {
    success: true,
    organizationId: invitation.organization_id,
    role: invitation.role as Role,
  };
}

/**
 * Updates a team member's role, per-area permissions, display name, or active/disabled status.
 */
export async function updateTeamMember(
  supabase: SupabaseClient<Database>,
  context: AdminOrganizationContext,
  memberId: string,
  rawUpdates: UpdateMemberRoleInput
): Promise<TeamMember> {
  requirePermission(context, 'team.manage');

  const updates = UpdateMemberRoleSchema.parse(rawUpdates);

  // Fetch target member
  const { data: targetMember, error } = await supabase
    .from('organization_members')
    .select(
      'id, organization_id, user_id, role, allowed_areas, is_active, disabled_at, display_name, email, created_at'
    )
    .eq('id', memberId)
    .eq('organization_id', context.organization.id)
    .maybeSingle();

  if (error || !targetMember) {
    throw new Error('Team member not found in this organization');
  }

  const target: any = targetMember;
  const currentRole = (target.role || 'staff') as Role;
  const nextRole = updates.role ?? currentRole;
  const currentIsActive = target.is_active !== false;
  const nextIsActive = updates.isActive ?? currentIsActive;

  // Edge case 1: User attempting to modify their own role or disable themselves
  if (target.user_id === context.user.id) {
    if (updates.role !== undefined && updates.role !== currentRole) {
      throw new Error('Forbidden: You cannot modify your own role');
    }
    if (updates.isActive === false) {
      throw new Error('Forbidden: You cannot disable your own account');
    }
  }

  // Edge case 2: Target is an owner
  if (currentRole === 'owner' && context.membership.role !== 'owner') {
    throw new Error('Forbidden: Only organization owners can modify another owner');
  }

  // Edge case 3: Admin attempting to assign 'owner' role without being owner
  if (nextRole === 'owner' && context.membership.role !== 'owner') {
    throw new Error('Forbidden: Only organization owners can assign the owner role');
  }

  // Edge case 4: Owners cannot be disabled
  if (currentRole === 'owner' && nextIsActive === false) {
    throw new Error('Forbidden: Organization owners cannot be disabled');
  }

  // Edge case 5: Demoting the last active owner of the organization
  if (currentRole === 'owner' && nextRole !== 'owner') {
    const { count: ownerCount } = await supabase
      .from('organization_members')
      .select('*', { count: 'exact', head: true })
      .eq('organization_id', context.organization.id)
      .eq('role', 'owner');

    if ((ownerCount || 0) <= 1) {
      throw new Error('Cannot demote the last remaining owner of the organization');
    }
  }

  const updatePayload: Database['public']['Tables']['organization_members']['Update'] = {
    updated_at: new Date().toISOString(),
  };

  if (updates.role !== undefined) {
    updatePayload.role = nextRole;
  }

  if (nextRole === 'owner') {
    updatePayload.allowed_areas = null;
  } else if (updates.allowedAreas !== undefined) {
    updatePayload.allowed_areas = normalizeAllowedAreas(updates.allowedAreas);
  }

  if (updates.displayName !== undefined) {
    updatePayload.display_name = updates.displayName.trim();
  }

  const isStatusChange =
    updates.isActive !== undefined && updates.isActive !== currentIsActive;
  if (updates.isActive !== undefined) {
    updatePayload.is_active = nextIsActive;
    updatePayload.disabled_at = nextIsActive ? null : new Date().toISOString();
    updatePayload.disabled_by = nextIsActive ? null : context.user.id;
  }

  const { data: updated, error: updateError } = await supabase
    .from('organization_members')
    .update(updatePayload)
    .eq('id', memberId)
    .select(
      'id, organization_id, user_id, role, allowed_areas, is_active, disabled_at, display_name, email, created_at'
    )
    .single();

  if (updateError || !updated) {
    throw new Error(
      `Failed to update team member: ${updateError?.message || 'Update failed'}`
    );
  }

  const updatedRow: any = updated;
  const finalRole = (updatedRow.role || nextRole) as Role;
  const finalAllowedAreas = normalizeAllowedAreas(updatedRow.allowed_areas);
  const finalIsActive = updatedRow.is_active !== false;

  // Record audit log
  await recordAdminAuditLog(supabase, {
    organizationId: context.organization.id,
    actorId: context.user.id,
    action: isStatusChange ? 'status_change' : 'update',
    entityType: 'organization_member',
    entityId: memberId,
    beforeData: {
      role: currentRole,
      allowedAreas: normalizeAllowedAreas(target.allowed_areas),
      isActive: currentIsActive,
      displayName: target.display_name || null,
    },
    afterData: {
      role: finalRole,
      allowedAreas: finalAllowedAreas,
      isActive: finalIsActive,
      displayName: updatedRow.display_name || null,
      status: isStatusChange ? (finalIsActive ? 'active' : 'disabled') : undefined,
    },
  });

  return {
    id: updatedRow.id,
    organizationId: updatedRow.organization_id,
    userId: updatedRow.user_id,
    role: finalRole,
    allowedAreas: finalAllowedAreas,
    effectiveAreas: getMemberAreas(finalRole, finalAllowedAreas),
    isActive: finalIsActive,
    disabledAt: updatedRow.disabled_at || null,
    createdAt: updatedRow.created_at,
    user: {
      id: updatedRow.user_id,
      email:
        updatedRow.email ||
        `user_${updatedRow.user_id.substring(0, 8)}@store.internal`,
      fullName: updatedRow.display_name || undefined,
    },
  };
}

/**
 * Updates a member's role within an organization (backwards-compatible wrapper).
 */
export async function updateMemberRole(
  supabase: SupabaseClient<Database>,
  context: AdminOrganizationContext,
  memberId: string,
  newRole: Role
): Promise<TeamMember> {
  return updateTeamMember(supabase, context, memberId, { role: newRole });
}

/**
 * Removes a member from an organization.
 */
export async function removeTeamMember(
  supabase: SupabaseClient<Database>,
  context: AdminOrganizationContext,
  memberId: string
): Promise<{ success: boolean }> {
  requirePermission(context, 'team.manage');

  // Fetch target member
  const { data: targetMember, error } = await supabase
    .from('organization_members')
    .select('id, organization_id, user_id, role, email, display_name')
    .eq('id', memberId)
    .eq('organization_id', context.organization.id)
    .maybeSingle();

  if (error || !targetMember) {
    throw new Error('Team member not found in this organization');
  }

  // Edge case 1: Target is owner -> Owner cannot be removed
  if (targetMember.role === 'owner') {
    throw new Error('Forbidden: Organization owners cannot be removed from the organization');
  }

  // Edge case 2: Admin attempting to remove oneself if they are the only remaining admin/owner
  if (targetMember.user_id === context.user.id) {
    const { count: adminCount } = await supabase
      .from('organization_members')
      .select('*', { count: 'exact', head: true })
      .eq('organization_id', context.organization.id)
      .in('role', ['admin', 'owner']);

    if ((adminCount || 0) <= 1) {
      throw new Error('Cannot remove the last remaining administrative member of the organization');
    }
  }

  const { error: deleteError } = await supabase
    .from('organization_members')
    .delete()
    .eq('id', memberId);

  if (deleteError) {
    throw new Error(`Failed to remove team member: ${deleteError.message}`);
  }

  // Record audit log
  await recordAdminAuditLog(supabase, {
    organizationId: context.organization.id,
    actorId: context.user.id,
    action: 'delete',
    entityType: 'organization_member',
    entityId: memberId,
    beforeData: {
      userId: targetMember.user_id,
      email: (targetMember as any).email || null,
      displayName: (targetMember as any).display_name || null,
      role: targetMember.role,
    },
  });

  return { success: true };
}
