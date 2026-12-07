"use client";

import { useEffect, useState, useId } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ShieldCheck,
  Plus,
  Save,
  Users,
  LockKeyhole,
  Search,
  X,
  Check,
  Trash2,
  Info,
  AlertCircle,
  ChevronRight,
  Sliders,
  LayoutDashboard,
  PhoneCall,
  Calendar,
  Briefcase,
  CreditCard,
  FileText,
  Globe,
  GraduationCap,
  FolderTree,
  Plane,
  AlertTriangle,
  Bell,
  Database,
  BarChart3,
  MapPin,
  RotateCcw,
  Eye,
  EyeOff,
  Pause,
  Power,
  Play,
  KeyRound,
  Activity,
  ChevronDown,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import type { PermissionMap, PermissionModule } from "@/lib/permission-policy";
import styles from "./access-control.module.css";
import { roleLabel, toAppRole } from "@/lib/roles";
import { ROLE_DEFINITIONS, ROLE_MODULE_COVERAGE, RoleModuleCoverage } from "@/lib/rbac";
import { confirmAction } from "@/components/ui/confirm-dialog";

type Role = {
  id: string;
  name: string;
  description: string | null;
  kind: string;
  status: string;
  updatedAt: string;
  userCount: number;
  granularPermissions: PermissionMap;
};

type Office = {
  id: string;
  name: string;
};

type Staff = {
  id: string;
  name: string;
  email: string;
  username: string;
  status: string;
  role: { id: string; name: string };
  office: Office | null;
};

type RolesData = {
  roles: Role[];
  catalog: PermissionModule[];
  offices: Office[];
};

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
    cache: "no-store",
  });
  const body = await response.json();
  if (!response.ok) {
    throw new Error(
      typeof body.error === "string" ? body.error : body.error?.message || "Request failed."
    );
  }
  return body;
}

const actionLabel: Record<string, string> = {
  read: "View",
  create: "Create",
  edit: "Edit",
  delete: "Delete",
  export: "Export / Download",
  assign: "Assign",
  import: "Import",
  verify: "Verify",
  refund: "Refund",
  hold: "Hold",
  return: "Return",
  reprocess: "Reprocess",
  approve: "Approve",
};

function getModuleIcon(id: string) {
  switch (id) {
    case "dashboard":
      return <LayoutDashboard size={18} />;
    case "call-center":
      return <PhoneCall size={18} />;
    case "registration":
      return <Calendar size={18} />;
    case "office-vendor":
      return <Briefcase size={18} />;
    case "agents":
      return <Users size={18} />;
    case "payment-collection":
      return <CreditCard size={18} />;
    case "document":
      return <FileText size={18} />;
    case "country-setup":
      return <Globe size={18} />;
    case "tutorials":
      return <GraduationCap size={18} />;
    case "files":
      return <FolderTree size={18} />;
    case "flights":
      return <Plane size={18} />;
    case "exceptions":
      return <AlertTriangle size={18} />;
    case "notifications":
      return <Bell size={18} />;
    case "master-data":
      return <Database size={18} />;
    case "reports":
      return <BarChart3 size={18} />;
    default:
      if (id.startsWith("ksa") || id.startsWith("dubai") || id.includes("country")) {
        return <MapPin size={18} />;
      }
      return <ShieldCheck size={18} />;
  }
}

export function AccessControlPanel() {
  const client = useQueryClient();
  const router = useRouter();
  const [tab, setTab] = useState<"roles" | "staff">("roles");
  const [selected, setSelected] = useState<string | null>(null);

  const roles = useQuery({
    queryKey: ["admin-roles"],
    queryFn: () => api<{ data: RolesData }>("/api/admin/roles"),
    refetchOnWindowFocus: false,
  });

  async function refresh() {
    await Promise.all([
      client.invalidateQueries({ queryKey: ["admin-roles"] }),
      client.invalidateQueries({ queryKey: ["admin-users-list"] }),
      client.invalidateQueries({ queryKey: ["me"] }),
    ]);
    router.refresh();
  }

  if (roles.isPending) {
    return (
      <section className={styles.root}>
        <div className={styles.loadingBox}>
          <div className={styles.spinner} />
          <p>Loading administration & access settings…</p>
        </div>
      </section>
    );
  }

  if (roles.isError) {
    return (
      <section className={styles.root}>
        <div className={styles.errorBox}>
          <AlertCircle size={36} color="#ff3b30" />
          <p>{roles.error.message}</p>
          <button
            type="button"
            className={styles.saveBtn}
            onClick={() => roles.refetch()}
          >
            Retry Connection
          </button>
        </div>
      </section>
    );
  }

  const data = roles.data.data;
  const staffRoles = data.roles.filter((r) => r.kind !== "AGENT");
  const role =
    staffRoles.find((r) => r.id === selected) ??
    (selected === "new" ? undefined : staffRoles.find((r) => r.kind === "CALL_CENTER") ?? staffRoles[0]);

  const totalAssignedStaff = staffRoles.reduce((total, item) => total + item.userCount, 0);

  return (
    <section className={styles.root}>
      {/* Apple Breadcrumb */}
      <nav className={styles.breadcrumb} aria-label="Breadcrumb">
        <span>Dashboard</span>
        <ChevronRight size={13} className={styles.breadcrumbSeparator} />
        <span>Administration</span>
        <ChevronRight size={13} className={styles.breadcrumbSeparator} />
        <span className={styles.breadcrumbCurrent}>Permissions</span>
      </nav>

      {/* Apple Page Header */}
      <header className={styles.header}>
        <div className={styles.headerIcon}>
          <ShieldCheck size={28} />
        </div>
        <div className={styles.headerContent}>
          <h1>System Administration & Access Control</h1>
          <p>
            One Super Administrator manages staff access. Create a role, choose its permitted work, then assign it to staff.
          </p>
        </div>
      </header>

      {/* Summary strip */}
      <section className={styles.statStrip} aria-label="Key access statistics">
        <article className={styles.statItem}>
          <span className={`${styles.statIcon} ${styles.metricBadgePurple}`}><ShieldCheck size={18} /></span>
          <div><b>{staffRoles.length}</b><small>Staff roles</small></div>
        </article>
        <article className={styles.statItem}>
          <span className={`${styles.statIcon} ${styles.metricBadgeBlue}`}><Users size={18} /></span>
          <div><b>{totalAssignedStaff}</b><small>Staff with access</small></div>
        </article>
        <article className={styles.statItem}>
          <span className={`${styles.statIcon} ${styles.statIconAmber}`}><Info size={18} /></span>
          <div><b>{staffRoles.filter((r) => r.userCount === 0).length}</b><small>Roles with no staff</small></div>
        </article>
        <article className={styles.statItem}>
          <span className={`${styles.statIcon} ${styles.metricBadgeGreen}`}><LockKeyhole size={18} /></span>
          <div><b>RBAC</b><small>Access model in force</small></div>
        </article>
      </section>

      {/* Apple Segmented Control Tab Bar */}
      <nav className={styles.tabBar} aria-label="Administration sections">
        <div className={styles.segmentedControl} role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "roles"}
            className={tab === "roles" ? styles.segmentActive : styles.segment}
            onClick={() => setTab("roles")}
          >
            <ShieldCheck size={16} />
            <span>Roles &amp; Capabilities</span>
            <span className={styles.segmentBadge}>{staffRoles.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "staff"}
            className={tab === "staff" ? styles.segmentActive : styles.segment}
            onClick={() => setTab("staff")}
          >
            <Users size={16} />
            <span>Staff Directory &amp; Access</span>
          </button>
        </div>
      </nav>

      {/* Tab Panels */}
      {tab === "roles" ? (
        <div className={styles.masterDetailLayout}>
          {/* Master Sidebar (Staff Roles) */}
          <aside className={styles.sidebar} aria-label="Staff roles list">
            <div className={styles.sidebarHeader}>
              <div className={styles.sidebarTitleWrap}>
                <h2>Staff Roles</h2>
                <span className={styles.sidebarCount}>{staffRoles.length} standard roles</span>
              </div>
            </div>
            <p className={styles.sidebarSubtitle}>
              Predefined operational roles for your agency team. Select a role to configure permitted module actions.
            </p>

            <div className={styles.roleCardList} role="listbox" aria-label="Available staff roles">
              {staffRoles.map((r) => {
                const isSelected = selected === r.id || (!selected && r.kind === "CALL_CENTER");
                const isSuper = r.kind === "SUPER_ADMIN";
                const isCallCenter = r.kind === "CALL_CENTER";
                return (
                  <button
                    type="button"
                    role="option"
                    key={r.id}
                    aria-selected={isSelected}
                    className={`${styles.roleCard} ${isSelected ? styles.roleCardActive : ""}`}
                    onClick={() => setSelected(r.id)}
                  >
                    <div className={styles.roleCardIcon}>
                      {isSuper ? (
                        <ShieldCheck size={17} />
                      ) : isCallCenter ? (
                        <PhoneCall size={17} />
                      ) : (
                        <Sliders size={17} />
                      )}
                    </div>
                    <div className={styles.roleCardBody}>
                      <div className={styles.roleCardHeader}>
                        <strong className={styles.roleName}>
                          {roleLabel(r.name)}
                        </strong>
                        {isSuper && <span className={styles.roleBadgeProtected}>Protected</span>}
                      </div>
                      <div className={styles.roleCardMeta}>
                        <span>{isSuper ? "Root Authority" : "Standard role"}</span>
                        <span className={styles.metaDot}>•</span>
                        <span>{r.userCount} {r.userCount === 1 ? "user" : "users"}</span>
                      </div>
                    </div>
                    <ChevronRight size={14} className={styles.roleCardChevron} />
                  </button>
                );
              })}
            </div>

            {data.roles.some((r) => r.kind === "AGENT") && (
              <div className={styles.sidebarNote}>
                <Info size={14} />
                <span>Existing agent portal accounts are kept separately; they are not staff roles.</span>
              </div>
            )}
          </aside>

          {/* Detail Panel (Google-Standard Role-Based Access Control Inspector) */}
          <RoleDetailViewer
            role={role}
            onAssignStaff={() => setTab("staff")}
          />
        </div>
      ) : (
        <StaffManager roles={staffRoles} offices={data.offices} onChanged={refresh} />
      )}
    </section>
  );
}

function RoleDetailViewer({
  role,
  onAssignStaff,
}: {
  role?: Role;
  onAssignStaff: () => void;
}) {
  const roleKind = toAppRole(role?.name || role?.kind || "");
  const roleDef = ROLE_DEFINITIONS[roleKind] || ROLE_DEFINITIONS.PROCESSING_OFFICER;
  const coverageList = ROLE_MODULE_COVERAGE[roleKind] || ROLE_MODULE_COVERAGE.PROCESSING_OFFICER;
  const userCount = role?.userCount ?? 0;

  return (
    <article className={styles.rd} style={{ "--role-color": roleDef.badgeColor } as React.CSSProperties}>
      <header className={styles.rdHeader}>
        <div className={styles.rdIdentity}>
          <div className={styles.rdBadgeRow}>
            <span className={styles.rdBadge}>{roleDef.badge}</span>
            <span className={styles.rdKind}>Standard system role</span>
          </div>
          <h2>{roleDef.title}</h2>
          <p>{roleDef.description}</p>
        </div>
        <button type="button" className={styles.rdCta} onClick={onAssignStaff}>
          <Users size={15} />
          <span>Manage staff</span>
          <span className={styles.rdCtaCount}>{userCount}</span>
        </button>
      </header>

      <div className={styles.rdScope}>
        <span className={styles.rdScopeIcon}><ShieldCheck size={16} /></span>
        <p>
          <b>Operational scope</b>
          {roleDef.operationalScope}
        </p>
      </div>

      <div className={styles.rdGrid}>
        <section className={`${styles.rdList} ${styles.rdAllow}`} aria-label="Authorized capabilities">
          <h3>
            <span><Check size={13} /></span>
            Can do
          </h3>
          <ul>
            {roleDef.allowedHighlights.map((item, idx) => (
              <li key={idx}><Check size={13} aria-hidden="true" />{item}</li>
            ))}
          </ul>
        </section>

        <section className={`${styles.rdList} ${styles.rdDeny}`} aria-label="Restricted boundaries">
          <h3>
            <span><X size={13} /></span>
            Cannot do
          </h3>
          {roleDef.restrictedHighlights.length === 0 ? (
            <p className={styles.rdRoot}>
              Unrestricted root authority across all agency operations, data, finances and system settings.
            </p>
          ) : (
            <ul>
              {roleDef.restrictedHighlights.map((item, idx) => (
                <li key={idx}><X size={13} aria-hidden="true" />{item}</li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className={styles.rdTableCard} aria-label="Module access and data scope">
        <header>
          <div>
            <h3>Module access &amp; data scope</h3>
            <p>Boundaries enforced on both API endpoints and UI controls.</p>
          </div>
          <span className={styles.rdEnforced}><Check size={12} /> Enforced by RBAC</span>
        </header>
        <div className={styles.rdTableWrap}>
          <table>
            <thead>
              <tr>
                <th>Module</th>
                <th>Data scope</th>
                <th>Authorized operations</th>
                <th>Access</th>
              </tr>
            </thead>
            <tbody>
              {coverageList.map((cov: RoleModuleCoverage, idx: number) => (
                <tr key={idx}>
                  <td className={styles.rdArea}>{cov.area}</td>
                  <td className={styles.rdMuted}>{cov.scope}</td>
                  <td>{cov.operations}</td>
                  <td>
                    <span className={styles.rdAccess} style={{ "--access-color": cov.accessColor } as React.CSSProperties}>
                      {cov.accessLevel}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </article>
  );
}

function StaffManager({
  roles,
  offices,
  onChanged,
}: {
  roles: Role[];
  offices: Office[];
  onChanged: () => Promise<void>;
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Staff | null>(null);
  const [monitoringStaffId, setMonitoringStaffId] = useState<string | null>(null);
  const [deletingStaff, setDeletingStaff] = useState<Staff | null>(null);

  const query = useQuery({
    queryKey: ["admin-users-list", page, pageSize, search],
    queryFn: () =>
      api<{ data: Staff[]; meta: { total: number; totalPages: number } }>(
        `/api/admin/users?page=${page}&pageSize=${pageSize}&q=${encodeURIComponent(search)}`
      ),
  });

  const holdMutation = useMutation({
    mutationFn: async ({ userId, status }: { userId: string; status: "HOLD" | "ACTIVE" | "INACTIVE" }) => {
      return api("/api/admin/users", {
        method: "PATCH",
        body: JSON.stringify({ userId, status }),
      });
    },
    onSuccess: async (_, vars) => {
      toast.success(
        vars.status === "HOLD"
          ? "Account placed on HOLD. Active sessions terminated immediately."
          : vars.status === "INACTIVE"
            ? "Account deactivated. Active sessions terminated immediately."
            : "Account activated successfully."
      );
      await query.refetch();
      await onChanged();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: async (userId: string) => {
      return api(`/api/admin/users?userId=${userId}`, {
        method: "DELETE",
      });
    },
    onSuccess: async () => {
      toast.success("Staff account deleted successfully.");
      setDeletingStaff(null);
      await query.refetch();
      await onChanged();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const impersonateMutation = useMutation({
    mutationFn: async (userId: string) => {
      const res = await fetch("/api/admin/impersonate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error?.message || "Failed to switch into account");
      }
      return res.json();
    },
    onSuccess: (data) => {
      toast.success(`Accessing workspace as ${data.staffName || "staff member"}`);
      window.location.href = data.redirectUrl || "/dashboard";
    },
    onError: (err: Error) => toast.error(err.message),
  });

  function getInitials(name: string) {
    return name
      .split(" ")
      .map((part) => part[0])
      .filter(Boolean)
      .slice(0, 2)
      .join("")
      .toUpperCase() || "U";
  }

  function getStatusClass(status: string) {
    switch (status) {
      case "ACTIVE":
        return styles.statusActive;
      case "HOLD":
        return styles.statusHold;
      case "INACTIVE":
        return styles.statusInactive;
      case "LOCKED":
        return styles.statusLocked;
      case "ON_LEAVE":
        return styles.statusLeave;
      default:
        return styles.statusInactive;
    }
  }

  return (
    <div className={styles.staffPanel}>
      {/* Header */}
      <div className={styles.panelHeader}>
        <div className={styles.panelTitleWrap}>
          <h2>Staff Directory & Access</h2>
          <p>
            Office staff accounts created by Super Administrator. Manage agent portal accounts from their agent profiles.
          </p>
        </div>
        <div className={styles.staffHeaderActions} style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <Link
            href="/staff-performance"
            className={styles.discardBtn}
            style={{ textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "6px" }}
            title="Open comprehensive staff performance and candidate workload tracking"
          >
            <Activity size={14} color="#0071e3" />
            <span>Staff Performance & Reports</span>
          </Link>
          <button
            type="button"
            className={styles.saveBtn}
            onClick={() => {
              setEditing(null);
              setAdding(true);
            }}
          >
            <Plus size={15} />
            <span>Add staff member</span>
          </button>
        </div>
      </div>

      {/* Search Input & Per Page Toolbar */}
      <div className={styles.filterToolbar}>
        <div className={styles.searchWrap}>
          <Search size={15} className={styles.searchIcon} />
          <input
            className={styles.searchInput}
            aria-label="Search staff"
            placeholder="Search name, email or username…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          {search && (
            <button
              type="button"
              className={styles.searchClear}
              onClick={() => {
                setSearch("");
                setPage(1);
              }}
              aria-label="Clear staff search"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12px", color: "#64748b", fontWeight: 600 }}>
          <span>Per Page:</span>
          <select
            aria-label="Staff per page"
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
            style={{
              height: "36px",
              padding: "0 10px",
              borderRadius: "10px",
              border: "1px solid #e5e5ea",
              background: "#ffffff",
              fontSize: "12px",
              fontWeight: 600,
              color: "#1d1d1f",
              cursor: "pointer",
              outline: "none",
            }}
          >
            <option value={10}>10</option>
            <option value={20}>20</option>
            <option value={50}>50</option>
          </select>
        </label>
      </div>

      {/* Staff Modal Editor */}
      {(adding || editing) && (
        <StaffEditor
          key={editing?.id ?? "new"}
          user={editing}
          roles={roles}
          offices={offices}
          onClose={() => {
            setAdding(false);
            setEditing(null);
          }}
          onSaved={async () => {
            setAdding(false);
            setEditing(null);
            await onChanged();
          }}
          onDeleteRequest={(u) => setDeletingStaff(u)}
        />
      )}

      {/* Staff Monitoring Modal */}
      {monitoringStaffId && (
        <StaffMonitorModal
          userId={monitoringStaffId}
          onClose={() => setMonitoringStaffId(null)}
          onAccess={(id) => impersonateMutation.mutate(id)}
          onHoldToggle={(id, currentStatus) => {
            const next = currentStatus === "ACTIVE" ? "HOLD" : "ACTIVE";
            holdMutation.mutate({ userId: id, status: next });
          }}
          onManage={() => {
            const user = query.data?.data.find((u) => u.id === monitoringStaffId);
            setMonitoringStaffId(null);
            if (user) setEditing(user);
          }}
        />
      )}

      {/* Delete Staff Confirmation Modal */}
      {deletingStaff && (
        <DeleteConfirmModal
          user={deletingStaff}
          onClose={() => setDeletingStaff(null)}
          onConfirm={() => deleteMutation.mutate(deletingStaff.id)}
          isPending={deleteMutation.isPending}
        />
      )}

      {/* Staff Table */}
      {query.isPending ? (
        <div className={styles.loadingBox}>
          <div className={styles.spinner} />
          <p>Loading staff directory…</p>
        </div>
      ) : query.isError ? (
        <div className={styles.errorBox}>
          <AlertCircle size={32} color="#ff3b30" />
          <p>{query.error.message}</p>
          <button type="button" className={styles.ghostBtn} onClick={() => query.refetch()}>
            Retry
          </button>
        </div>
      ) : (
        <>
          <div className={styles.tableCard}>
            <table className={styles.staffTable}>
              <thead>
                <tr>
                  <th>Staff Member</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Actions & Access</th>
                </tr>
              </thead>
              <tbody>
                {query.data.data.map((user) => {
                  const isSuperAdminUser = toAppRole(user.role.name) === "SUPER_ADMIN";

                  return (
                    <tr key={user.id}>
                      <td>
                        <div className={styles.userCell}>
                          <div className={styles.avatar}>{getInitials(user.name)}</div>
                          <div className={styles.userMeta}>
                            <span className={styles.userName}>{user.name}</span>
                            <span className={styles.userEmail}>{user.email} · @{user.username}</span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className={styles.rolePill}>
                          {roleLabel(user.role.name)}
                        </span>
                      </td>
                      <td>
                        <span className={`${styles.statusPill} ${getStatusClass(user.status)}`}>
                          <span className={styles.statusDot} />
                          <span>{user.status}</span>
                        </span>
                      </td>
                      <td>
                        <div className={styles.actionGroup}>
                          {/* Monitor Button */}
                          <button
                            type="button"
                            className={`${styles.actionBtn} ${styles.monitorBtn}`}
                            title={`Monitor ${user.name}'s assigned files & live activities`}
                            onClick={() => setMonitoringStaffId(user.id)}
                          >
                            <Eye size={13} />
                            <span>Monitor</span>
                          </button>

                          {/* Access Workspace Button */}
                          {!isSuperAdminUser && (
                            <button
                              type="button"
                              className={`${styles.actionBtn} ${styles.accessBtn}`}
                              title={`Access and view workspace as ${user.name}`}
                              disabled={user.status !== "ACTIVE" || impersonateMutation.isPending}
                              onClick={() => impersonateMutation.mutate(user.id)}
                            >
                              <KeyRound size={13} />
                              <span>Access</span>
                            </button>
                          )}

                          {/* Activate / Deactivate / Hold buttons */}
                          {!isSuperAdminUser && (
                            user.status === "ACTIVE" ? (
                              <>
                                <button
                                  type="button"
                                  className={`${styles.actionBtn} ${styles.holdBtn}`}
                                  title="Put account on hold to immediately stop any work"
                                  disabled={holdMutation.isPending}
                                  onClick={async () => {
                                    if (await confirmAction({ title: "Put account on hold?", message: `Put ${user.name} on HOLD?\n\nTheir active sessions will be terminated immediately, and they will not be able to work until resumed.`, confirmLabel: "Yes, hold", cancelLabel: "No", tone: "danger" })) {
                                      holdMutation.mutate({ userId: user.id, status: "HOLD" });
                                    }
                                  }}
                                >
                                  <Pause size={13} />
                                  <span>Hold</span>
                                </button>
                                <button
                                  type="button"
                                  className={`${styles.actionBtn} ${styles.deleteBtn}`}
                                  title="Deactivate this account (can be activated again later)"
                                  disabled={holdMutation.isPending}
                                  onClick={async () => {
                                    if (await confirmAction({ title: "Deactivate account?", message: `Deactivate ${user.name}?\n\nThey will be signed out and cannot log in until you activate the account again.`, confirmLabel: "Yes, deactivate", cancelLabel: "No", tone: "danger" })) {
                                      holdMutation.mutate({ userId: user.id, status: "INACTIVE" });
                                    }
                                  }}
                                >
                                  <Power size={13} />
                                  <span>Deactivate</span>
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                className={`${styles.actionBtn} ${styles.resumeBtn}`}
                                title="Activate this staff account so they can log in and work"
                                disabled={holdMutation.isPending}
                                onClick={async () => {
                                  if (await confirmAction({ title: "Activate account?", message: `Activate ${user.name}'s account? They will be able to log in and work again.`, confirmLabel: "Yes, activate", cancelLabel: "No", tone: "success" })) {
                                    holdMutation.mutate({ userId: user.id, status: "ACTIVE" });
                                  }
                                }}
                              >
                                <Play size={13} />
                                <span>Activate</span>
                              </button>
                            )
                          )}

                          {/* Manage Access Button */}
                          <button
                            type="button"
                            className={styles.manageBtn}
                            onClick={() => {
                              setAdding(false);
                              setEditing(user);
                            }}
                          >
                            <span>Manage</span>
                          </button>

                          {/* Delete Account Button */}
                          {!isSuperAdminUser && (
                            <button
                              type="button"
                              className={`${styles.actionBtn} ${styles.deleteBtn}`}
                              title="Delete this staff account"
                              onClick={() => setDeletingStaff(user)}
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {query.data.data.length === 0 && (
            <div className={styles.emptyState}>
              <Users size={32} />
              <p>No staff accounts match “{search}”.</p>
            </div>
          )}

          {/* Pagination Controls */}
          <div className={styles.paginationBar}>
            <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
              <span style={{ fontSize: "12px", color: "#64748b", fontWeight: 500 }}>
                Showing <b>{query.data.meta.total === 0 ? 0 : (page - 1) * pageSize + 1}</b>–<b>{Math.min(page * pageSize, query.data.meta.total)}</b> of <b>{query.data.meta.total}</b> Staff Accounts
              </span>
              <div style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                <span style={{ fontSize: "12px", color: "#86868b" }}>Per Page:</span>
                <select
                  aria-label="Staff per page selector"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  style={{
                    height: "28px",
                    padding: "0 8px",
                    borderRadius: "6px",
                    border: "1px solid #e5e5ea",
                    background: "#ffffff",
                    fontSize: "12px",
                    fontWeight: 600,
                    color: "#1d1d1f",
                    cursor: "pointer",
                  }}
                >
                        <option value={10}>10</option>
                  <option value={20}>20</option>
                  <option value={50}>50</option>
                </select>
              </div>
            </div>

            <div className={styles.paginationButtons}>
              <button
                type="button"
                className={styles.pageBtn}
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                ← Previous
              </button>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  height: "30px",
                  padding: "0 12px",
                  border: "1px solid #e5e5ea",
                  borderRadius: "8px",
                  background: "#ffffff",
                  color: "#1d1d1f",
                  fontWeight: 600,
                  fontSize: "12px",
                }}
              >
                Page {page} of {Math.max(1, query.data.meta.totalPages || 1)}
              </span>
              <button
                type="button"
                className={styles.pageBtn}
                disabled={page >= (query.data.meta.totalPages || 1)}
                onClick={() => setPage((p) => p + 1)}
              >
                Next →
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function StaffEditor({
  user,
  roles,
  offices,
  onClose,
  onSaved,
  onDeleteRequest,
}: {
  user: Staff | null;
  roles: Role[];
  offices: Office[];
  onClose: () => void;
  onSaved: () => Promise<void>;
  onDeleteRequest?: (user: Staff) => void;
}) {
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const router = useRouter();
  const nameId = useId();
  const emailId = useId();
  const usernameId = useId();
  const roleSelectId = useId();
  const statusSelectId = useId();
  const passwordId = useId();

  // Escape key handler
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const mutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api<{ ok: boolean; reauthRequired?: boolean }>("/api/admin/users", {
        method: user ? "PATCH" : "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: async (result) => {
      if (result.reauthRequired) {
        toast.success("Login details updated. Please sign in again.");
        router.replace("/login");
        router.refresh();
        return;
      }
      toast.success(user ? "Staff access updated." : "Staff account created.");
      await onSaved();
    },
    onError: (error: Error) => setError(error.message),
  });

  const isPortal = user && !roles.some((r) => r.id === user.role.id);
  const protectedUser = toAppRole(user?.role.name) === "SUPER_ADMIN";

  return (
    <div
      className={styles.modalOverlay}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="staff-editor-title"
    >
      <form
        className={styles.modalCard}
        onSubmit={(event) => {
          event.preventDefault();
          setError("");
          const form = new FormData(event.currentTarget);
          const values = Object.fromEntries(form.entries());
          if (!values.password) delete values.password;
          if (user) {
            mutation.mutate({
              ...values,
              userId: user.id,
            });
          } else {
            mutation.mutate(values);
          }
        }}
      >
        <div className={styles.modalHeader}>
          <h3 id="staff-editor-title">
            {user ? `Manage access: ${user.name}` : "Create staff account"}
          </h3>
          <button
            type="button"
            className={styles.modalCloseBtn}
            onClick={onClose}
            aria-label="Close dialog"
          >
            <X size={16} />
          </button>
        </div>

        {error && (
          <div className={styles.alertBox} role="alert">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        <fieldset disabled={mutation.isPending} className={styles.modalFields}>
          {!user && (
            <>
              <div className={styles.field}>
                <label htmlFor={nameId}>Full name</label>
                <input
                  id={nameId}
                  name="name"
                  required
                  minLength={2}
                  className={styles.input}
                  placeholder="e.g. Sarah Jenkins"
                />
              </div>
              <div className={styles.field}>
                <label htmlFor={usernameId}>Username</label>
                <input
                  id={usernameId}
                  name="username"
                  required
                  minLength={3}
                  autoComplete="off"
                  className={styles.input}
                  placeholder="sarah_j"
                />
              </div>
            </>
          )}

          {user && (
            <div className={styles.field}>
              <label htmlFor={usernameId}>Username (login)</label>
              <input id={usernameId} name="username" required minLength={3} maxLength={80} autoComplete="off" defaultValue={user.username} className={styles.input} />
            </div>
          )}

          <div className={styles.field}>
            <label htmlFor={emailId}>Work email / login email</label>
            <input
              id={emailId}
              name="email"
              type="email"
              defaultValue={user?.email ?? ""}
              required
              maxLength={254}
              className={styles.input}
              placeholder="name@orbitrecruitment.com"
              autoComplete="off"
            />
            {user && <p className={styles.metricDesc}>Changing email or password signs this account out of all devices.</p>}
          </div>

          <div className={styles.field}>
            <label htmlFor={roleSelectId}>Assigned role</label>
            <select
              id={roleSelectId}
              name="roleId"
              defaultValue={user?.role.id ?? roles.find((r) => r.kind === "CALL_CENTER")?.id}
              disabled={Boolean(isPortal || protectedUser)}
              required
              className={styles.modalSelect}
            >
              {isPortal && <option value={user.role.id}>{user.role.name}</option>}
              {roles
                .filter((r) => r.status === "ACTIVE" && (r.kind !== "SUPER_ADMIN" || protectedUser))
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {roleLabel(r.name)}
                  </option>
                ))}
            </select>
            <p className={styles.metricDesc}>Staff can perform only the actions enabled for their assigned role. Edit permissions in Roles & Permissions.</p>
          </div>

          {user && (
            <div className={styles.field}>
              <label htmlFor={statusSelectId}>Account status</label>
              <select
                id={statusSelectId}
                name="status"
                defaultValue={user.status}
                disabled={protectedUser}
                className={styles.modalSelect}
              >
                {["ACTIVE", "HOLD", "INACTIVE", "LOCKED", "ON_LEAVE"].map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className={styles.field}>
            <label htmlFor={passwordId}>
              {user ? "New password (optional)" : "Initial password"}
            </label>
            <div className={styles.passwordInputRow}>
              <input
                id={passwordId}
                name="password"
                type={showPassword ? "text" : "password"}
                minLength={12}
                maxLength={128}
                required={!user}
                autoComplete="new-password"
                placeholder="At least 12 characters"
                className={styles.input}
              />
              <button
                type="button"
                className={styles.passwordToggle}
                aria-label={showPassword ? "Hide new password" : "Show new password"}
                aria-pressed={showPassword}
                aria-controls={passwordId}
                onClick={() => setShowPassword(value => !value)}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
              <button
                type="button"
                className={styles.passwordGenerate}
                onClick={() => {
                  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
                  const bytes = crypto.getRandomValues(new Uint32Array(16));
                  const input = document.getElementById(passwordId) as HTMLInputElement | null;
                  if (input) input.value = Array.from(bytes, b => chars[b % chars.length]).join("");
                  setShowPassword(true);
                }}
              >
                Generate
              </button>
            </div>
            {user && <p className={styles.metricDesc}>Existing passwords cannot be viewed. Leave blank to keep the current password, or enter at least 12 characters to reset it.</p>}
          </div>
        </fieldset>

        <div
          className={styles.modalFooter}
          style={{ justifyContent: user && !protectedUser ? "space-between" : "flex-end" }}
        >
          {user && !protectedUser && (
            <button
              type="button"
              className={styles.dangerBtn}
              onClick={() => {
                onClose();
                onDeleteRequest?.(user);
              }}
            >
              <Trash2 size={14} />
              <span>Delete account</span>
            </button>
          )}
          <div style={{ display: "flex", gap: "8px" }}>
            <button
              type="button"
              className={styles.cancelBtn}
              onClick={onClose}
              disabled={mutation.isPending}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={styles.saveBtn}
              disabled={mutation.isPending}
            >
              <Save size={15} />
              <span>{mutation.isPending ? "Saving…" : "Save staff access"}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

type MonitorData = {
  id: string;
  name: string;
  username: string;
  email: string;
  phone: string | null;
  status: string;
  role: string;
  office: string;
  lastLoginAt: string | null;
  createdAt: string;
  totalFiles: number;
  activeFiles: number;
  completedFiles: number;
  stageCounts: Record<string, number>;
  files: Array<{
    id: string;
    fileNo: string;
    candidateName: string;
    passportNo: string;
    country: string;
    currentStage: string | null;
    status: string;
    openedAt: string;
  }>;
  recentLogins: Array<{
    id: string;
    createdAt: string;
    ip: string | null;
    device: string | null;
    result: string;
  }>;
  recentActivities: Array<{
    id: string;
    createdAt: string;
    action: string;
    details: any;
  }>;
};

function StaffMonitorModal({
  userId,
  onClose,
  onAccess,
  onHoldToggle,
  onManage,
}: {
  userId: string;
  onClose: () => void;
  onAccess: (id: string) => void;
  onHoldToggle: (id: string, currentStatus: string) => void;
  onManage: () => void;
}) {
  const [activeTab, setActiveTab] = useState<"files" | "activities" | "logins">("files");

  const query = useQuery({
    queryKey: ["admin-user-monitor", userId],
    queryFn: () => api<{ data: MonitorData }>(`/api/admin/users?monitorId=${userId}`),
  });

  const data = query.data?.data;
  const isHold = !!data?.status && data.status !== "ACTIVE";
  const isSuperAdmin = data?.role && toAppRole(data.role) === "SUPER_ADMIN";

  function getInitials(name: string) {
    return name
      .split(" ")
      .map((part) => part[0])
      .filter(Boolean)
      .slice(0, 2)
      .join("")
      .toUpperCase() || "U";
  }

  return (
    <div
      className={styles.modalOverlay}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div className={styles.monitorModalCard}>
        <div className={styles.monitorHeader}>
          {data ? (
            <div className={styles.monitorTitleWrap}>
              <div className={styles.monitorAvatar}>{getInitials(data.name)}</div>
              <div>
                <div className={styles.monitorNameRow} style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700 }}>{data.name}</h3>
                  <span
                    className={`${styles.statusPill} ${
                      data.status === "ACTIVE"
                        ? styles.statusActive
                        : data.status === "HOLD"
                        ? styles.statusHold
                        : styles.statusInactive
                    }`}
                  >
                    <span className={styles.statusDot} />
                    <span>{data.status}</span>
                  </span>
                </div>
                <div style={{ fontSize: "12px", color: "#64748b", marginTop: "3px" }}>
                  <span>{roleLabel(data.role)}</span> · <span>{data.email}</span>
                </div>
              </div>
            </div>
          ) : (
            <h3 style={{ margin: 0 }}>Staff Monitoring</h3>
          )}
          <div className={styles.monitorHeaderActions} style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <Link
              href="/staff-performance"
              className={styles.discardBtn}
              style={{
                textDecoration: "none",
                fontSize: "12px",
                height: "30px",
                padding: "0 10px",
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
              }}
              title="Open full staff performance dashboard"
            >
              <ExternalLink size={12} />
              <span>Full Analytics Page</span>
            </Link>
            <button type="button" className={styles.modalCloseBtn} aria-label="Close staff details" onClick={onClose}>
              <X size={16} />
            </button>
          </div>
        </div>

        <div className={styles.monitorBody}>
          {query.isPending ? (
            <div className={styles.loadingBox}>
              <div className={styles.spinner} />
              <p>Loading live staff monitoring data…</p>
            </div>
          ) : query.isError ? (
            <div className={styles.errorBox}>
              <AlertCircle size={28} color="#ef4444" />
              <p>{query.error.message}</p>
            </div>
          ) : data ? (
            <>
              {/* Metrics cards */}
              <div className={styles.monitorMetricsGrid}>
                <div className={styles.metricCard}>
                  <span className={styles.metricCardLabel}>Assigned Files</span>
                  <span className={styles.metricCardValue}>{data.totalFiles}</span>
                </div>
                <div className={styles.metricCard}>
                  <span className={styles.metricCardLabel}>In Processing</span>
                  <span className={styles.metricCardValue} style={{ color: "#0284c7" }}>
                    {data.activeFiles}
                  </span>
                </div>
                <div className={styles.metricCard}>
                  <span className={styles.metricCardLabel}>Completed Flights</span>
                  <span className={styles.metricCardValue} style={{ color: "#16a34a" }}>
                    {data.completedFiles}
                  </span>
                </div>
                <div className={styles.metricCard}>
                  <span className={styles.metricCardLabel}>Last Active</span>
                  <span style={{ fontSize: "12px", fontWeight: 600, color: "#334155", marginTop: "6px" }}>
                    {data.lastLoginAt ? new Date(data.lastLoginAt).toLocaleString() : "No recent login"}
                  </span>
                </div>
              </div>

              {/* Stage breakdown */}
              <div>
                <h4 style={{ margin: "0 0 10px", fontSize: "13px", fontWeight: 600, color: "#334155" }}>
                  Candidate Processing Stages Breakdown
                </h4>
                {Object.keys(data.stageCounts).length === 0 ? (
                  <p style={{ fontSize: "12px", color: "#94a3b8", fontStyle: "italic" }}>
                    No files currently assigned.
                  </p>
                ) : (
                  <div className={styles.stageGrid}>
                    {Object.entries(data.stageCounts).map(([stage, count]) => (
                      <div key={stage} className={styles.stageCard}>
                        <span>{stage}</span>
                        <span className={styles.stageCount}>{count}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Tabs */}
              <div className={styles.monitorTabs}>
                <button
                  type="button"
                  className={`${styles.monitorTabBtn} ${activeTab === "files" ? styles.monitorTabBtnActive : ""}`}
                  onClick={() => setActiveTab("files")}
                >
                  Candidate Files ({data.files.length})
                </button>
                <button
                  type="button"
                  className={`${styles.monitorTabBtn} ${activeTab === "activities" ? styles.monitorTabBtnActive : ""}`}
                  onClick={() => setActiveTab("activities")}
                >
                  Recent Activities ({data.recentActivities.length})
                </button>
                <button
                  type="button"
                  className={`${styles.monitorTabBtn} ${activeTab === "logins" ? styles.monitorTabBtnActive : ""}`}
                  onClick={() => setActiveTab("logins")}
                >
                  Login History ({data.recentLogins.length})
                </button>
              </div>

              {/* Tab Contents */}
              {activeTab === "files" && (
                <div className={styles.monitorTableWrap}>
                  {data.files.length === 0 ? (
                    <div style={{ padding: "24px", textAlign: "center", color: "#94a3b8", fontSize: "13px" }}>
                      No candidate files assigned to this officer.
                    </div>
                  ) : (
                    <table className={styles.staffTable} style={{ margin: 0 }}>
                      <thead>
                        <tr>
                          <th>File No</th>
                          <th>Candidate</th>
                          <th>Passport</th>
                          <th>Country</th>
                          <th>Stage</th>
                          <th>Status</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.files.map((file) => (
                          <tr key={file.id}>
                            <td style={{ fontWeight: 600 }}>{file.fileNo}</td>
                            <td>{file.candidateName}</td>
                            <td>{file.passportNo}</td>
                            <td>{file.country}</td>
                            <td>
                              <span style={{ fontSize: "11px", fontWeight: 600, color: "#0284c7" }}>
                                {file.currentStage || "Unassigned"}
                              </span>
                            </td>
                            <td>
                              <span
                                className={`${styles.statusPill} ${
                                  file.status === "ACTIVE" ? styles.statusActive : styles.statusInactive
                                }`}
                              >
                                <span>{file.status}</span>
                              </span>
                            </td>
                            <td>
                              <a
                                href={`/files/${file.id}`}
                                target="_blank"
                                rel="noreferrer"
                                style={{
                                  fontSize: "11px",
                                  color: "#0071e3",
                                  fontWeight: 600,
                                  textDecoration: "none",
                                }}
                              >
                                Open File ↗
                              </a>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {activeTab === "activities" && (
                <div className={styles.monitorTableWrap}>
                  {data.recentActivities.length === 0 ? (
                    <div style={{ padding: "24px", textAlign: "center", color: "#94a3b8", fontSize: "13px" }}>
                      No logged activities recorded yet.
                    </div>
                  ) : (
                    <div style={{ padding: "12px", display: "flex", flexDirection: "column", gap: "8px" }}>
                      {data.recentActivities.map((act) => (
                        <div
                          key={act.id}
                          style={{
                            padding: "8px 12px",
                            background: "#f8fafc",
                            borderRadius: "6px",
                            fontSize: "12px",
                            display: "flex",
                            justifyContent: "space-between",
                          }}
                        >
                          <div>
                            <strong>{act.action}</strong>
                            {act.details && (
                              <span style={{ color: "#64748b", marginLeft: "6px" }}>
                                {typeof act.details === "string" ? act.details : JSON.stringify(act.details)}
                              </span>
                            )}
                          </div>
                          <span style={{ color: "#94a3b8", fontSize: "11px" }}>
                            {new Date(act.createdAt).toLocaleString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeTab === "logins" && (
                <div className={styles.monitorTableWrap}>
                  {data.recentLogins.length === 0 ? (
                    <div style={{ padding: "24px", textAlign: "center", color: "#94a3b8", fontSize: "13px" }}>
                      No login records found.
                    </div>
                  ) : (
                    <table className={styles.staffTable} style={{ margin: 0 }}>
                      <thead>
                        <tr>
                          <th>Date & Time</th>
                          <th>Result</th>
                          <th>IP Address</th>
                          <th>Device</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.recentLogins.map((login) => (
                          <tr key={login.id}>
                            <td>{new Date(login.createdAt).toLocaleString()}</td>
                            <td>
                              <span
                                style={{
                                  fontSize: "11px",
                                  fontWeight: 600,
                                  color: login.result === "Success" ? "#16a34a" : "#dc2626",
                                }}
                              >
                                {login.result}
                              </span>
                            </td>
                            <td>{login.ip || "—"}</td>
                            <td>{login.device || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>

        {/* Modal Footer quick actions */}
        <div
          className={styles.modalFooter}
          style={{ justifyContent: "space-between", background: "#f8fafc" }}
        >
          <div className={styles.monitorFooterActions} style={{ display: "flex", gap: "8px" }}>
            {!isSuperAdmin && (
              <>
                <button
                  type="button"
                  className={`${styles.actionBtn} ${styles.accessBtn}`}
                  disabled={isHold}
                  onClick={() => onAccess(userId)}
                >
                  <KeyRound size={13} />
                  <span>Access Workspace</span>
                </button>
                <button
                  type="button"
                  className={`${styles.actionBtn} ${isHold ? styles.resumeBtn : styles.holdBtn}`}
                  onClick={() => onHoldToggle(userId, data?.status || "ACTIVE")}
                >
                  {isHold ? <Play size={13} /> : <Pause size={13} />}
                  <span>{isHold ? "Activate Account" : "Put on Hold"}</span>
                </button>
              </>
            )}
            <button
              type="button"
              className={styles.manageBtn}
              onClick={onManage}
            >
              <span>Manage Access</span>
            </button>
          </div>
          <button type="button" className={styles.cancelBtn} onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function DeleteConfirmModal({
  user,
  onClose,
  onConfirm,
  isPending,
}: {
  user: Staff;
  onClose: () => void;
  onConfirm: () => void;
  isPending: boolean;
}) {
  return (
    <div
      className={styles.modalOverlay}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div className={styles.modalCard} style={{ maxWidth: "460px" }}>
        <div className={styles.modalHeader}>
          <h3 style={{ color: "#dc2626", display: "flex", alignItems: "center", gap: "8px" }}>
            <Trash2 size={18} />
            <span>Delete Staff Account</span>
          </h3>
          <button type="button" className={styles.modalCloseBtn} onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div style={{ padding: "16px 20px", fontSize: "13px", lineHeight: "1.6", color: "#334155" }}>
          <p style={{ margin: "0 0 12px" }}>
            Are you sure you want to permanently delete <strong>{user.name}</strong> ({user.email})?
          </p>
          <div
            style={{
              background: "#fef2f2",
              border: "1px solid #fecaca",
              borderRadius: "8px",
              padding: "12px 14px",
              color: "#991b1b",
              fontSize: "12px",
            }}
          >
            <ul style={{ margin: 0, paddingLeft: "16px" }}>
              <li>Assigned candidate files and work calls will be safely unassigned.</li>
              <li>Active sessions will be terminated immediately.</li>
              <li>Login history and audit logs are kept, but no longer linked to this account.</li>
            </ul>
          </div>
          <p style={{ margin: "12px 0 0", color: "#64748b", fontSize: "12px" }}>
            This action cannot be undone.
          </p>
        </div>
        <div className={styles.modalFooter}>
          <button
            type="button"
            className={styles.cancelBtn}
            onClick={onClose}
            disabled={isPending}
          >
            Cancel
          </button>
          <button
            type="button"
            className={styles.dangerBtn}
            onClick={onConfirm}
            disabled={isPending}
          >
            <Trash2 size={14} />
            <span>{isPending ? "Deleting…" : "Confirm Delete"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
