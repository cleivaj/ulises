import {
  canAssignRole,
  canChangeQuota,
  canChangeRole,
  canManageMembers,
  canManageWorkspace,
  canRemoveMember,
  isWorkspaceRole,
} from "../workspace.policy";

describe("workspace RBAC policy", () => {
  it("validates role literals", () => {
    expect(isWorkspaceRole("OWNER")).toBe(true);
    expect(isWorkspaceRole("ADMIN")).toBe(true);
    expect(isWorkspaceRole("MEMBER")).toBe(true);
    expect(isWorkspaceRole("SUPERADMIN")).toBe(false);
    expect(isWorkspaceRole(null)).toBe(false);
  });

  it("only OWNER/ADMIN manage members; only OWNER changes quota", () => {
    expect(canManageMembers("OWNER")).toBe(true);
    expect(canManageMembers("ADMIN")).toBe(true);
    expect(canManageMembers("MEMBER")).toBe(false);

    expect(canManageWorkspace("OWNER")).toBe(true);
    expect(canManageWorkspace("ADMIN")).toBe(true);
    expect(canManageWorkspace("MEMBER")).toBe(false);

    expect(canChangeQuota("OWNER")).toBe(true);
    expect(canChangeQuota("ADMIN")).toBe(false);
    expect(canChangeQuota("MEMBER")).toBe(false);
  });

  it("role assignment: OWNER anything, ADMIN cannot grant OWNER, MEMBER nothing", () => {
    expect(canAssignRole("OWNER", "OWNER")).toBe(true);
    expect(canAssignRole("OWNER", "ADMIN")).toBe(true);
    expect(canAssignRole("OWNER", "MEMBER")).toBe(true);

    expect(canAssignRole("ADMIN", "ADMIN")).toBe(true);
    expect(canAssignRole("ADMIN", "MEMBER")).toBe(true);
    expect(canAssignRole("ADMIN", "OWNER")).toBe(false);

    expect(canAssignRole("MEMBER", "MEMBER")).toBe(false);
  });

  it("changing roles: admins cannot touch owners or promote to owner", () => {
    expect(canChangeRole("OWNER", "MEMBER", "ADMIN")).toBe(true);
    expect(canChangeRole("OWNER", "OWNER", "MEMBER")).toBe(true);

    expect(canChangeRole("ADMIN", "MEMBER", "ADMIN")).toBe(true);
    expect(canChangeRole("ADMIN", "ADMIN", "MEMBER")).toBe(true);
    expect(canChangeRole("ADMIN", "OWNER", "MEMBER")).toBe(false);
    expect(canChangeRole("ADMIN", "MEMBER", "OWNER")).toBe(false);
    expect(canChangeRole("ADMIN", "OWNER", "ADMIN")).toBe(false);

    expect(canChangeRole("MEMBER", "MEMBER", "ADMIN")).toBe(false);
  });

  it("removing members: admin can only remove members", () => {
    expect(canRemoveMember("OWNER", "OWNER")).toBe(true);
    expect(canRemoveMember("OWNER", "ADMIN")).toBe(true);
    expect(canRemoveMember("OWNER", "MEMBER")).toBe(true);

    expect(canRemoveMember("ADMIN", "MEMBER")).toBe(true);
    expect(canRemoveMember("ADMIN", "ADMIN")).toBe(false);
    expect(canRemoveMember("ADMIN", "OWNER")).toBe(false);

    expect(canRemoveMember("MEMBER", "MEMBER")).toBe(false);
  });
});
