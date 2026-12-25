import { inject, injectable } from "tsyringe";
import { Request, RequestHandler } from "express";
import { TOKENS } from "../../../../shared/container/tokens";
import { sendZipResponse } from "../../../../shared/utils/zipResponse.util";
import { GetPublicShareMetaUseCase } from "../../application/useCases/share/GetPublicShareMeta.useCase";
import { UnlockShareUseCase } from "../../application/useCases/share/UnlockShare.useCase";
import { GetPublicShareContentUseCase } from "../../application/useCases/share/GetPublicShareContent.useCase";
import { GetPublicShareDownloadUseCase } from "../../application/useCases/share/GetPublicShareDownload.useCase";
import { GetPublicShareZipUseCase } from "../../application/useCases/share/GetPublicShareZip.useCase";

function shareAccessHeader(req: Request): string | undefined {
  return req.header("x-share-token") || undefined;
}

function shareRequestContext(req: Request) {
  const ua = req.headers["user-agent"];
  return {
    ipAddress: req.ip,
    userAgent: typeof ua === "string" ? ua : undefined,
  };
}

@injectable()
export class PublicShareController {
  constructor(
    @inject(TOKENS.GetPublicShareMetaUseCase)
    private readonly getMetaUseCase: GetPublicShareMetaUseCase,

    @inject(TOKENS.UnlockShareUseCase)
    private readonly unlockUseCase: UnlockShareUseCase,

    @inject(TOKENS.GetPublicShareContentUseCase)
    private readonly getContentUseCase: GetPublicShareContentUseCase,

    @inject(TOKENS.GetPublicShareDownloadUseCase)
    private readonly getDownloadUseCase: GetPublicShareDownloadUseCase,

    @inject(TOKENS.GetPublicShareZipUseCase)
    private readonly getZipUseCase: GetPublicShareZipUseCase,
  ) {}

  public readonly meta: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const payload = await this.getMetaUseCase.execute({
        token: req.params.token as string,
      });
      res.status(200).json({ message: null, payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly unlock: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const payload = await this.unlockUseCase.execute({
        token: req.params.token as string,
        password: req.body?.password,
        context: shareRequestContext(req),
      });
      res.status(200).json({ message: null, payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly content: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const query = (req.validatedQuery ?? {}) as { parentId?: string };
      const payload = await this.getContentUseCase.execute({
        token: req.params.token as string,
        accessToken: shareAccessHeader(req),
        parentId: query.parentId,
        context: shareRequestContext(req),
      });
      res.status(200).json({ message: null, payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly download: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const query = (req.validatedQuery ?? {}) as { entryId?: string };
      const payload = await this.getDownloadUseCase.execute({
        token: req.params.token as string,
        accessToken: shareAccessHeader(req),
        entryId: query.entryId,
        context: shareRequestContext(req),
      });
      res.status(200).json({ message: null, payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly zip: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const query = (req.validatedQuery ?? {}) as { entryId?: string };
      const { stream, fileName } = await this.getZipUseCase.execute({
        token: req.params.token as string,
        accessToken: shareAccessHeader(req),
        entryId: query.entryId,
        context: shareRequestContext(req),
      });
      sendZipResponse(res, stream, fileName);
    } catch (error) {
      next(error);
    }
  };
}
