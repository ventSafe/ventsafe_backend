import { Request, Response, NextFunction } from "express";
import { AppError } from "../types";
export declare function errorHandler(error: Error | AppError, req: Request, res: Response, _next: NextFunction): void;
export declare function notFound(req: Request, res: Response): void;
//# sourceMappingURL=errorHandler.d.ts.map