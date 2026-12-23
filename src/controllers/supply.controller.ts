import { Response } from "express";
import { AuthRequest } from "../types/AuthRequest";
import * as supplies from "../services/supply.service";

export async function report(req: AuthRequest, res: Response) {
  res.json(await supplies.report(req.user!, req.query));
}

export async function dispatch(req: AuthRequest, res: Response) {
  res.status(201).json(await supplies.dispatch(req.user!, req.body));
}

export async function voidDispatch(req: AuthRequest, res: Response) {
  res.json(await supplies.voidDispatch(req.user!, String(req.params.id)));
}
