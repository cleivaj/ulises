import { NextFunction, Request, Response } from "express";
import { errorHandler } from "../error.handler.middleware";
import { NameAlreadyExistsError } from "../../../modules/Filesystem/domain/errors/Filesystem.errors";

function makeRes() {
  const res = {
    statusCode: 0,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

describe("errorHandler", () => {
  beforeEach(() => {
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it("renders DomainError with status, errorCode and message", () => {
    const res = makeRes();
    errorHandler(
      new NameAlreadyExistsError("a.txt"),
      {} as Request,
      res as unknown as Response,
      jest.fn() as NextFunction,
    );
    expect(res.statusCode).toBe(409);
    expect(res.body).toMatchObject({ ok: false, errorCode: "NAME_ALREADY_EXISTS" });
    expect((res.body as { message: string }).message).toContain("a.txt");
  });

  it("hides internal error details for unknown errors", () => {
    const res = makeRes();
    errorHandler(
      new Error("db password leaked"),
      {} as Request,
      res as unknown as Response,
      jest.fn() as NextFunction,
    );
    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ message: "Internal server error", ok: false });
  });
});
