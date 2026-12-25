import { MaintenanceService } from "../Maintenance.service";
import type { IShareAccessLogRepository } from "../../../domain/repositories/IShareAccessLog.repository";
import type { IUploadSessionRepository } from "../../../domain/repositories/IUploadSession.repository";

function deps(auditCount = 4, uploadCount = 2) {
  const accessLogRepository = {
    deleteOlderThan: jest.fn(async () => auditCount),
  } as unknown as jest.Mocked<IShareAccessLogRepository>;
  const uploadSessionRepository = {
    deleteExpiredPending: jest.fn(async () => uploadCount),
  } as unknown as jest.Mocked<IUploadSessionRepository>;
  return { accessLogRepository, uploadSessionRepository };
}

describe("MaintenanceService", () => {
  const saved = { ...process.env };
  afterEach(() => {
    for (const key of ["AUDIT_RETENTION_DAYS", "UPLOAD_SESSION_RETENTION_DAYS"]) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
    jest.restoreAllMocks();
  });

  it("purges audit logs and expired pending upload sessions using configured days", async () => {
    process.env.AUDIT_RETENTION_DAYS = "30";
    process.env.UPLOAD_SESSION_RETENTION_DAYS = "7";
    const { accessLogRepository, uploadSessionRepository } = deps(4, 2);
    const service = new MaintenanceService(accessLogRepository, uploadSessionRepository);
    const now = new Date("2026-06-01T12:00:00.000Z");

    const result = await service.runOnce(now);

    expect(result).toEqual({ deletedAuditLogs: 4, deletedUploadSessions: 2 });
    expect(accessLogRepository.deleteOlderThan).toHaveBeenCalledWith(
      new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000),
    );
    expect(uploadSessionRepository.deleteExpiredPending).toHaveBeenCalledWith(
      new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000),
    );
  });

  it("defaults to 90 days for audit logs and 7 days for upload sessions", async () => {
    delete process.env.AUDIT_RETENTION_DAYS;
    delete process.env.UPLOAD_SESSION_RETENTION_DAYS;
    const { accessLogRepository, uploadSessionRepository } = deps();
    const service = new MaintenanceService(accessLogRepository, uploadSessionRepository);
    const now = new Date("2026-06-01T12:00:00.000Z");

    await service.runOnce(now);

    expect(accessLogRepository.deleteOlderThan).toHaveBeenCalledWith(
      new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000),
    );
    expect(uploadSessionRepository.deleteExpiredPending).toHaveBeenCalledWith(
      new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000),
    );
  });

  it("disables each cleanup when its retention is 0", async () => {
    process.env.AUDIT_RETENTION_DAYS = "0";
    process.env.UPLOAD_SESSION_RETENTION_DAYS = "0";
    const { accessLogRepository, uploadSessionRepository } = deps(9, 9);
    const service = new MaintenanceService(accessLogRepository, uploadSessionRepository);

    const result = await service.runOnce(new Date("2026-06-01T12:00:00.000Z"));

    expect(result).toEqual({ deletedAuditLogs: 0, deletedUploadSessions: 0 });
    expect(accessLogRepository.deleteOlderThan).not.toHaveBeenCalled();
    expect(uploadSessionRepository.deleteExpiredPending).not.toHaveBeenCalled();
  });
});
