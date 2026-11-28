"use client";

import React, { useEffect, useState } from "react";
import {
  Role,
  TeamMember,
  TeamInvitation,
  ADMIN_ROLES,
  ADMIN_PERMISSION_AREAS,
  ADMIN_AREA_LABELS,
  AdminPermissionArea,
} from "@/types/admin-team";
import { toast } from "sonner";

const ROLE_STYLES: Record<
  Role,
  { title: string; icon: string; badgeClass: string }
> = {
  owner: {
    title: "Owner",
    icon: "👑",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
  },
  admin: {
    title: "Admin",
    icon: "🛡️",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
  },
  staff: {
    title: "Staff",
    icon: "👤",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
  },
};

const DEFAULT_STAFF_AREAS: AdminPermissionArea[] = [
  "orders",
  "products",
  "reviews",
];

function AreaChecklist({
  selectedAreas,
  onChange,
  disabled,
}: {
  selectedAreas: AdminPermissionArea[];
  onChange: (areas: AdminPermissionArea[]) => void;
  disabled?: boolean;
}) {
  const toggleArea = (area: AdminPermissionArea) => {
    if (disabled) return;
    if (selectedAreas.includes(area)) {
      onChange(selectedAreas.filter((a) => a !== area));
    } else {
      onChange([...selectedAreas, area]);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="block text-xs font-bold text-slate-700">
          Access Areas
        </label>
        {!disabled && (
          <div className="flex items-center gap-2 text-[11px]">
            <button
              type="button"
              onClick={() => onChange([...ADMIN_PERMISSION_AREAS])}
              className="text-rose-600 hover:underline font-semibold cursor-pointer"
            >
              Select all
            </button>
            <span className="text-slate-300">|</span>
            <button
              type="button"
              onClick={() => onChange([])}
              className="text-slate-500 hover:underline font-semibold cursor-pointer"
            >
              Clear
            </button>
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {ADMIN_PERMISSION_AREAS.map((area) => {
          const checked = disabled || selectedAreas.includes(area);
          return (
            <label
              key={area}
              className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-medium transition-colors ${
                disabled
                  ? "border-slate-100 bg-slate-50 text-slate-400 cursor-not-allowed"
                  : checked
                    ? "border-rose-400 bg-rose-50/50 text-slate-800 cursor-pointer"
                    : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 cursor-pointer"
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                disabled={disabled}
                onChange={() => toggleArea(area)}
                className="rounded border-slate-300 text-rose-500 focus:ring-rose-500"
              />
              <span>{ADMIN_AREA_LABELS[area]}</span>
            </label>
          );
        })}
      </div>
    </div>
  );
}

export default function TeamManagementPage() {
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [invitations, setInvitations] = useState<TeamInvitation[]>([]);
  const [currentUser, setCurrentUser] = useState<{
    id: string;
    role: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"members" | "invitations">(
    "members",
  );
  const [searchQuery, setSearchQuery] = useState("");

  // Create Staff Account Modal
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createEmail, setCreateEmail] = useState("");
  const [createPassword, setCreatePassword] = useState("");
  const [createRole, setCreateRole] = useState<"admin" | "staff">("staff");
  const [createAreas, setCreateAreas] =
    useState<AdminPermissionArea[]>(DEFAULT_STAFF_AREAS);
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Invite Member Modal
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<Role>("staff");
  const [inviteAreas, setInviteAreas] =
    useState<AdminPermissionArea[]>(DEFAULT_STAFF_AREAS);
  const [inviteLoading, setInviteLoading] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);

  // Edit Access Modal
  const [editingMember, setEditingMember] = useState<TeamMember | null>(null);
  const [editName, setEditName] = useState("");
  const [selectedRole, setSelectedRole] = useState<Role>("staff");
  const [editAreas, setEditAreas] = useState<AdminPermissionArea[]>([]);
  const [editLoading, setEditLoading] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Toggle status loading
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Delete Member Confirmation Modal
  const [memberToDelete, setMemberToDelete] = useState<TeamMember | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Cancel Invite Confirmation Modal
  const [inviteToCancel, setInviteToCancel] = useState<TeamInvitation | null>(
    null,
  );
  const [cancelLoading, setCancelLoading] = useState(false);

  // Resend Loading state
  const [resendingId, setResendingId] = useState<string | null>(null);

  const isCurrentUserOwner = currentUser?.role?.toLowerCase() === "owner";

  const fetchTeamData = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch("/api/admin/team");
      const json = await res.json();

      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load team data");
      }

      setMembers(json.data.members || []);
      setInvitations(json.data.invitations || []);
      if (json.data.currentUser) {
        setCurrentUser(json.data.currentUser);
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "An error occurred loading team data",
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTeamData();
  }, []);

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setCreateLoading(true);
      setCreateError(null);

      const res = await fetch("/api/admin/team/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: createName.trim(),
          email: createEmail.trim(),
          password: createPassword,
          role: createRole,
          allowedAreas: createAreas,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to create staff account");
      }

      toast.success(`Staff account created for ${createEmail.trim()}`);
      setIsCreateModalOpen(false);
      setCreateName("");
      setCreateEmail("");
      setCreatePassword("");
      setCreateRole("staff");
      setCreateAreas(DEFAULT_STAFF_AREAS);
      fetchTeamData();
    } catch (err: unknown) {
      setCreateError(
        err instanceof Error ? err.message : "Failed to create staff account",
      );
    } finally {
      setCreateLoading(false);
    }
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) {
      setInviteError("Please enter a valid email address");
      return;
    }

    try {
      setInviteLoading(true);
      setInviteError(null);

      const res = await fetch("/api/admin/team/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: inviteEmail.trim(),
          displayName: inviteName.trim() || undefined,
          role: inviteRole,
          allowedAreas: inviteRole === "owner" ? null : inviteAreas,
        }),
      });

      const json = await res.json();

      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to send invitation");
      }

      toast.success(`Invitation sent to ${inviteEmail.trim()}`);
      setIsInviteModalOpen(false);
      setInviteName("");
      setInviteEmail("");
      setInviteRole("staff");
      setInviteAreas(DEFAULT_STAFF_AREAS);
      fetchTeamData();
    } catch (err: unknown) {
      setInviteError(
        err instanceof Error ? err.message : "Failed to send invitation",
      );
    } finally {
      setInviteLoading(false);
    }
  };

  const handleResendInvite = async (invitationId: string) => {
    try {
      setResendingId(invitationId);
      const res = await fetch(
        `/api/admin/team/invitations/${invitationId}/resend`,
        { method: "POST" },
      );
      const json = await res.json();

      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to resend invitation");
      }

      toast.success("Invitation resent");
      fetchTeamData();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to resend invitation",
      );
    } finally {
      setResendingId(null);
    }
  };

  const handleCancelInvite = async () => {
    if (!inviteToCancel) return;

    try {
      setCancelLoading(true);
      const res = await fetch(
        `/api/admin/team/invitations/${inviteToCancel.id}`,
        { method: "DELETE" },
      );
      const json = await res.json();

      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to cancel invitation");
      }

      toast.success("Invitation cancelled");
      setInviteToCancel(null);
      fetchTeamData();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to cancel invitation",
      );
    } finally {
      setCancelLoading(false);
    }
  };

  const handleUpdateAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;

    try {
      setEditLoading(true);
      setEditError(null);

      const isSelf = currentUser?.id === editingMember.userId;
      const payload: Record<string, unknown> = {
        allowedAreas: selectedRole === "owner" ? null : editAreas,
      };
      if (!isSelf) {
        payload.role = selectedRole;
      }
      if (editName.trim()) {
        payload.displayName = editName.trim();
      }

      const res = await fetch(`/api/admin/team/members/${editingMember.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to update member access");
      }

      toast.success(`Access updated for ${editingMember.user.email}`);
      setEditingMember(null);
      fetchTeamData();
    } catch (err: unknown) {
      setEditError(
        err instanceof Error ? err.message : "Failed to update member access",
      );
    } finally {
      setEditLoading(false);
    }
  };

  const handleToggleActive = async (member: TeamMember) => {
    try {
      setTogglingId(member.id);
      const nextActive = !member.isActive;
      const res = await fetch(`/api/admin/team/members/${member.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: nextActive }),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to update account status");
      }

      toast.success(
        nextActive
          ? `${member.user.email} re-enabled`
          : `${member.user.email} disabled`,
      );
      fetchTeamData();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to update account status",
      );
    } finally {
      setTogglingId(null);
    }
  };

  const handleRemoveMember = async () => {
    if (!memberToDelete) return;

    try {
      setDeleteLoading(true);
      const res = await fetch(`/api/admin/team/members/${memberToDelete.id}`, {
        method: "DELETE",
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to remove team member");
      }

      toast.success(`Member ${memberToDelete.user.email} removed`);
      setMemberToDelete(null);
      fetchTeamData();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to remove member",
      );
    } finally {
      setDeleteLoading(false);
    }
  };

  const filteredMembers = members.filter(
    (m) =>
      m.user.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (m.user.fullName &&
        m.user.fullName.toLowerCase().includes(searchQuery.toLowerCase())) ||
      m.role.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  const filteredInvitations = invitations.filter(
    (inv) =>
      inv.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      inv.role.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  const activeCount = members.filter((m) => m.isActive !== false).length;
  const disabledCount = members.filter((m) => m.isActive === false).length;

  const assignableRoles = isCurrentUserOwner
    ? ADMIN_ROLES
    : ADMIN_ROLES.filter((r) => r !== "owner");

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <span className="text-2xl">🛡️</span>
          <h1 className="text-xl font-bold font-heading text-slate-800">
            Team &amp; Access Control
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setCreateError(null);
              setIsCreateModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold transition-colors shadow-xs cursor-pointer"
          >
            <span>Add Staff</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setInviteError(null);
              setIsInviteModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
          >
            <span>Invite Member</span>
          </button>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Active Staff
          </div>
          <div className="text-2xl font-bold font-heading text-slate-800 mt-1">
            {activeCount}
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Disabled Accounts
          </div>
          <div className="text-2xl font-bold font-heading text-slate-600 mt-1">
            {disabledCount}
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Pending Invites
          </div>
          <div className="text-2xl font-bold font-heading text-amber-600 mt-1">
            {invitations.length}
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        {/* Tabs and Search */}
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setActiveTab("members")}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer ${
                activeTab === "members"
                  ? "bg-rose-50 text-rose-600"
                  : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <span>Team Members</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                  activeTab === "members"
                    ? "bg-rose-200/60 text-rose-700"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {members.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("invitations")}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer ${
                activeTab === "invitations"
                  ? "bg-rose-50 text-rose-600"
                  : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <span>Pending Invitations</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                  activeTab === "invitations"
                    ? "bg-rose-200/60 text-rose-700"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {invitations.length}
              </span>
            </button>
          </div>

          <div className="w-full sm:w-64">
            <input
              type="text"
              placeholder="Search team..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-200 focus:outline-hidden focus:border-rose-400 bg-slate-50/50"
            />
          </div>
        </div>

        {/* Error banner */}
        {error && (
          <div className="p-4 bg-red-50 border-b border-red-100 text-red-700 text-xs font-medium flex items-center justify-between">
            <span>{error}</span>
            <button
              type="button"
              onClick={fetchTeamData}
              className="underline font-bold hover:text-red-800 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* Loading State */}
        {loading ? (
          <div className="p-12 text-center text-slate-400">
            <div className="w-8 h-8 rounded-full border-2 border-slate-300 border-t-rose-500 animate-spin mx-auto mb-3" />
            <p className="text-xs font-semibold">Loading team members...</p>
          </div>
        ) : activeTab === "members" ? (
          <div className="overflow-x-auto">
            {filteredMembers.length === 0 ? (
              <div className="p-12 text-center text-slate-400">
                <span className="text-3xl block mb-2">👥</span>
                <p className="text-xs font-semibold text-slate-600">
                  No members found
                </p>
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/60 text-[10px] uppercase font-bold text-slate-400 border-b border-slate-100">
                    <th className="py-3 px-4">Member</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Access Areas</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Joined</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredMembers.map((member) => {
                    const roleInfo =
                      ROLE_STYLES[member.role] || ROLE_STYLES.staff;
                    const isOwner = member.role === "owner";
                    const isSelf = currentUser?.id === member.userId;
                    const isDisabled = member.isActive === false;

                    return (
                      <tr
                        key={member.id}
                        className={`transition-colors ${
                          isDisabled
                            ? "bg-slate-50/70 opacity-75"
                            : "hover:bg-slate-50/50"
                        }`}
                      >
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center font-bold text-slate-600 text-xs shrink-0">
                              {member.user.fullName
                                ? member.user.fullName.charAt(0).toUpperCase()
                                : member.user.email.charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div className="font-bold text-slate-800 truncate flex items-center gap-1.5">
                                <span>
                                  {member.user.fullName ||
                                    member.user.email.split("@")[0]}
                                </span>
                                {isSelf && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 font-semibold">
                                    You
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-400 truncate">
                                {member.user.email}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${roleInfo.badgeClass}`}
                          >
                            <span>{roleInfo.icon}</span>
                            <span className="capitalize">{member.role}</span>
                          </span>
                        </td>

                        <td className="py-3.5 px-4">
                          {isOwner ? (
                            <span className="inline-flex px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 text-[11px] font-semibold">
                              All Areas
                            </span>
                          ) : member.effectiveAreas?.length > 0 ? (
                            <div className="flex flex-wrap gap-1 max-w-xs">
                              {member.effectiveAreas.map((area) => (
                                <span
                                  key={area}
                                  className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-semibold"
                                >
                                  {ADMIN_AREA_LABELS[area] || area}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">
                              No areas
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              isDisabled
                                ? "bg-slate-200 text-slate-600"
                                : "bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isDisabled ? "bg-slate-500" : "bg-emerald-500"
                              }`}
                            />
                            <span>{isDisabled ? "Disabled" : "Active"}</span>
                          </span>
                        </td>

                        <td className="py-3.5 px-4 text-slate-500 whitespace-nowrap">
                          {new Date(member.createdAt).toLocaleDateString(
                            undefined,
                            {
                              year: "numeric",
                              month: "short",
                              day: "numeric",
                            },
                          )}
                        </td>

                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {(!isOwner || isCurrentUserOwner) && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMember(member);
                                  setEditName(member.user.fullName || "");
                                  setSelectedRole(member.role);
                                  setEditAreas(
                                    member.effectiveAreas ||
                                      DEFAULT_STAFF_AREAS,
                                  );
                                  setEditError(null);
                                }}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-[11px] font-semibold transition-colors cursor-pointer"
                              >
                                Edit Access
                              </button>
                            )}

                            {!isOwner && !isSelf && (
                              <button
                                type="button"
                                disabled={togglingId === member.id}
                                onClick={() => handleToggleActive(member)}
                                className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                                  isDisabled
                                    ? "border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                                    : "border-amber-200 text-amber-700 hover:bg-amber-50"
                                }`}
                              >
                                {togglingId === member.id
                                  ? "..."
                                  : isDisabled
                                    ? "Enable"
                                    : "Disable"}
                              </button>
                            )}

                            {!isOwner && (
                              <button
                                type="button"
                                onClick={() => setMemberToDelete(member)}
                                className="px-2.5 py-1 rounded-lg border border-red-100 text-red-600 hover:bg-red-50 text-[11px] font-semibold transition-colors cursor-pointer"
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            {filteredInvitations.length === 0 ? (
              <div className="p-12 text-center text-slate-400">
                <span className="text-3xl block mb-2">✉️</span>
                <p className="text-xs font-semibold text-slate-600">
                  No pending invitations
                </p>
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/60 text-[10px] uppercase font-bold text-slate-400 border-b border-slate-100">
                    <th className="py-3 px-4">Invited Email</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Access Areas</th>
                    <th className="py-3 px-4">Expires</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredInvitations.map((inv) => {
                    const roleInfo =
                      ROLE_STYLES[inv.role] || ROLE_STYLES.staff;
                    const daysRemaining = Math.max(
                      0,
                      Math.ceil(
                        (new Date(inv.expiresAt).getTime() - Date.now()) /
                          (1000 * 60 * 60 * 24),
                      ),
                    );

                    return (
                      <tr
                        key={inv.id}
                        className="hover:bg-slate-50/50 transition-colors"
                      >
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-800">
                            {inv.displayName || inv.email}
                          </div>
                          {inv.displayName && (
                            <div className="text-[11px] text-slate-400">
                              {inv.email}
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${roleInfo.badgeClass}`}
                          >
                            <span>{roleInfo.icon}</span>
                            <span className="capitalize">{inv.role}</span>
                          </span>
                        </td>

                        <td className="py-3.5 px-4">
                          {inv.role === "owner" ? (
                            <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 text-[11px] font-semibold">
                              All Areas
                            </span>
                          ) : inv.allowedAreas && inv.allowedAreas.length > 0 ? (
                            <div className="flex flex-wrap gap-1 max-w-xs">
                              {inv.allowedAreas.map((area) => (
                                <span
                                  key={area}
                                  className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-semibold"
                                >
                                  {ADMIN_AREA_LABELS[area] || area}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">
                              Role Default
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-4 text-slate-500 font-medium">
                          {daysRemaining > 0 ? (
                            <span className="text-emerald-600">
                              {daysRemaining}d left
                            </span>
                          ) : (
                            <span className="text-red-500">Expired</span>
                          )}
                        </td>

                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => handleResendInvite(inv.id)}
                              disabled={resendingId === inv.id}
                              className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-[11px] font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                            >
                              {resendingId === inv.id ? "Sending..." : "Resend"}
                            </button>

                            <button
                              type="button"
                              onClick={() => setInviteToCancel(inv)}
                              className="px-2.5 py-1 rounded-lg border border-red-100 text-red-600 hover:bg-red-50 text-[11px] font-semibold transition-colors cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      {/* MODAL 1: Create Staff Account */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold font-heading text-slate-800">
                Add Staff Account
              </h2>
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 text-sm font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            {createError && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-100 text-red-600 text-xs font-medium">
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateStaff} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ada Okafor"
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-hidden focus:border-rose-500 bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  placeholder="staff@unwindanddoodle.com"
                  value={createEmail}
                  onChange={(e) => setCreateEmail(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-hidden focus:border-rose-500 bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Temporary Password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder="Min. 8 characters"
                  value={createPassword}
                  onChange={(e) => setCreatePassword(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-hidden focus:border-rose-500 bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Role
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(["staff", "admin"] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => {
                        setCreateRole(r);
                        if (r === "admin") {
                          setCreateAreas([...ADMIN_PERMISSION_AREAS]);
                        }
                      }}
                      className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                        createRole === r
                          ? "border-rose-500 bg-rose-50 text-rose-700"
                          : "border-slate-200 text-slate-600 hover:border-slate-300"
                      }`}
                    >
                      <span>{ROLE_STYLES[r].icon}</span>
                      <span>{ROLE_STYLES[r].title}</span>
                    </button>
                  ))}
                </div>
              </div>

              <AreaChecklist
                selectedAreas={createAreas}
                onChange={setCreateAreas}
              />

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createLoading}
                  className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold disabled:opacity-50 cursor-pointer shadow-xs"
                >
                  {createLoading ? "Creating..." : "Create Account"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Invite Member */}
      {isInviteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold font-heading text-slate-800">
                Invite Team Member
              </h2>
              <button
                type="button"
                onClick={() => setIsInviteModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 text-sm font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            {inviteError && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-100 text-red-600 text-xs font-medium">
                {inviteError}
              </div>
            )}

            <form onSubmit={handleSendInvite} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Name (Optional)
                </label>
                <input
                  type="text"
                  placeholder="Colleague name"
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-hidden focus:border-rose-500 bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  placeholder="colleague@example.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-hidden focus:border-rose-500 bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Role
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {assignableRoles.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => {
                        setInviteRole(r);
                        if (r === "admin" || r === "owner") {
                          setInviteAreas([...ADMIN_PERMISSION_AREAS]);
                        }
                      }}
                      className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                        inviteRole === r
                          ? "border-rose-500 bg-rose-50 text-rose-700"
                          : "border-slate-200 text-slate-600 hover:border-slate-300"
                      }`}
                    >
                      <span>{ROLE_STYLES[r].icon}</span>
                      <span>{ROLE_STYLES[r].title}</span>
                    </button>
                  ))}
                </div>
              </div>

              <AreaChecklist
                selectedAreas={inviteAreas}
                onChange={setInviteAreas}
                disabled={inviteRole === "owner"}
              />

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsInviteModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={inviteLoading}
                  className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold disabled:opacity-50 cursor-pointer shadow-xs"
                >
                  {inviteLoading ? "Sending..." : "Send Invitation"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: Edit Access */}
      {editingMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-bold font-heading text-slate-800">
                  Edit Member Access
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {editingMember.user.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="text-slate-400 hover:text-slate-600 p-1 text-sm font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            {editError && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-100 text-red-600 text-xs font-medium">
                {editError}
              </div>
            )}

            <form onSubmit={handleUpdateAccess} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Display Name
                </label>
                <input
                  type="text"
                  placeholder="Staff name"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-hidden focus:border-rose-500 bg-white"
                />
              </div>

              {currentUser?.id !== editingMember.userId && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Role
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {assignableRoles.map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => {
                          setSelectedRole(r);
                          if (r === "owner") {
                            setEditAreas([...ADMIN_PERMISSION_AREAS]);
                          }
                        }}
                        className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                          selectedRole === r
                            ? "border-rose-500 bg-rose-50 text-rose-700"
                            : "border-slate-200 text-slate-600 hover:border-slate-300"
                        }`}
                      >
                        <span>{ROLE_STYLES[r].icon}</span>
                        <span>{ROLE_STYLES[r].title}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <AreaChecklist
                selectedAreas={editAreas}
                onChange={setEditAreas}
                disabled={selectedRole === "owner"}
              />

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingMember(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editLoading}
                  className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold disabled:opacity-50 cursor-pointer shadow-xs"
                >
                  {editLoading ? "Saving..." : "Save Access"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: Confirm Remove Member */}
      {memberToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-slate-100">
            <h2 className="text-base font-bold font-heading text-slate-800 mb-2">
              Remove Team Member
            </h2>
            <p className="text-xs text-slate-600 mb-5">
              Remove <strong>{memberToDelete.user.email}</strong> from the
              organization?
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setMemberToDelete(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteLoading}
                onClick={handleRemoveMember}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {deleteLoading ? "Removing..." : "Remove"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: Confirm Cancel Invite */}
      {inviteToCancel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-slate-100">
            <h2 className="text-base font-bold font-heading text-slate-800 mb-2">
              Cancel Invitation
            </h2>
            <p className="text-xs text-slate-600 mb-5">
              Revoke the pending invitation for{" "}
              <strong>{inviteToCancel.email}</strong>?
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setInviteToCancel(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-bold cursor-pointer"
              >
                Keep
              </button>
              <button
                type="button"
                disabled={cancelLoading}
                onClick={handleCancelInvite}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {cancelLoading ? "Cancelling..." : "Revoke"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
