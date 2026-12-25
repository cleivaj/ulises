import { inject, injectable } from "tsyringe";
import { RequestHandler } from "express";
import { TOKENS } from "../../../../shared/container/tokens";
import { ListMyWorkspacesUseCase } from "../../application/useCases/ListMyWorkspaces.useCase";
import { CreateWorkspaceUseCase } from "../../application/useCases/CreateWorkspace.useCase";

@injectable()
export class WorkspaceController {
  constructor(
    @inject(TOKENS.ListMyWorkspacesUseCase)
    private readonly listMyWorkspacesUseCase: ListMyWorkspacesUseCase,

    @inject(TOKENS.CreateWorkspaceUseCase)
    private readonly createWorkspaceUseCase: CreateWorkspaceUseCase,
  ) {}

  public readonly list: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const payload = await this.listMyWorkspacesUseCase.execute(req.user!.id);
      res.status(200).json({ message: null, payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly create: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const payload = await this.createWorkspaceUseCase.execute({
        name: req.body.name,
        userId: req.user!.id,
      });
      res.status(201).json({ message: "Workspace created", payload });
    } catch (error) {
      next(error);
    }
  };
}
