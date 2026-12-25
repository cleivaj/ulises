import { applyTenantScoping, QueryArgs } from "../tenant.extension";
import type { TenantContext } from "../../context/tenant.context";

const ctx: TenantContext = { workspaceId: "ws-1", userId: "user-1", role: "OWNER" };

describe("applyTenantScoping", () => {
  it("does nothing without tenant context", () => {
    const args: QueryArgs = { where: { id: "x" } };
    applyTenantScoping("FileEntry", "findMany", args, undefined);
    expect(args.where).toEqual({ id: "x" });
  });

  it("does nothing for non-tenant models", () => {
    const args: QueryArgs = { where: { id: "x" } };
    applyTenantScoping("User", "findMany", args, ctx);
    expect(args.where).toEqual({ id: "x" });
  });

  it("injects workspaceId into where for scoped reads/updates", () => {
    for (const op of ["findMany", "findFirst", "count", "update", "updateMany", "deleteMany"]) {
      const args: QueryArgs = { where: { parentId: null } };
      applyTenantScoping("FileEntry", op, args, ctx);
      expect(args.where).toEqual({ parentId: null, workspaceId: "ws-1" });
    }
  });

  it("does not touch findUnique (global unique keys)", () => {
    const args: QueryArgs = { where: { id: "x" } };
    applyTenantScoping("FileEntry", "findUnique", args, ctx);
    expect(args.where).toEqual({ id: "x" });
  });

  it("injects workspaceId into create data", () => {
    const args: QueryArgs = { data: { name: "a.txt" } };
    applyTenantScoping("Blob", "create", args, ctx);
    expect(args.data).toEqual({ name: "a.txt", workspaceId: "ws-1" });
  });

  it("injects workspaceId into createMany data", () => {
    const args: QueryArgs = { data: [{ name: "a" }, { name: "b" }] };
    applyTenantScoping("UploadSession", "createMany", args, ctx);
    expect(args.data).toEqual([
      { name: "a", workspaceId: "ws-1" },
      { name: "b", workspaceId: "ws-1" },
    ]);
  });

  it("injects workspaceId into upsert where/create/update", () => {
    const args = {
      where: { workspaceId_userId: { workspaceId: "other", userId: "u" } },
      create: { role: "MEMBER" },
      update: { role: "ADMIN" },
    };
    applyTenantScoping("WorkspaceMember", "upsert", args, ctx);
    expect(args.where).toEqual({
      workspaceId_userId: { workspaceId: "other", userId: "u" },
      workspaceId: "ws-1",
    });
    expect(args.create).toEqual({ role: "MEMBER", workspaceId: "ws-1" });
    expect(args.update).toEqual({ role: "ADMIN", workspaceId: "ws-1" });
  });
});
