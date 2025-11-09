import { Request, Response, NextFunction } from "express";
import { createError } from "../utils/error-handler.js";

export function authMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const apiKey = req.headers["x-api-key"];

  if (!apiKey || apiKey !== process.env.API_KEY) {
    return next(createError("Unauthorized: Invalid API key", 401));
  }

  next();
}
