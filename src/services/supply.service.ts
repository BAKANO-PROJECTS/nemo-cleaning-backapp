import { CustomError } from "../errors/customError.error";
import { Branch } from "../models/branch.model";
import { SupplyDispatch } from "../models/supply.model";
import { SessionUser } from "../types/AuthRequest";
import { isValidDate, monthBounds, todayStr } from "../utils/date";
import { monthParam } from "../utils/fortnight";
import { assertObjectId } from "../utils/http";
import { actor, assertBranchAccess, branchFilter } from "../utils/scope";

function clean(raw: unknown, max: number) {
  if (typeof raw !== "string") return "";
  const value = raw.trim().replace(/\s+/g, " ");
  if (value.length > max) throw new CustomError(`Máximo ${max} caracteres por campo`, 400);
  return value;
}

// Un despacho mueve cantidades. El costo se registra en Gastos al comprar para evitar duplicarlo.
export async function dispatch(user: SessionUser, body: any) {
  const branch = assertObjectId(body?.branch, "la sucursal");
  assertBranchAccess(user, branch);
  const date = body.date;
  if (!isValidDate(date) || date > todayStr()) throw new CustomError("Revisa la fecha del despacho", 400);
  const item = clean(body.item, 100);
  const recipient = clean(body.recipient, 100);
  const unit = clean(body.unit, 20);
  if (!item || !recipient || !unit) throw new CustomError("Indica insumo, unidad y quién recibe", 400);
  const quantity = body.quantity;
  if (typeof quantity !== "number" || quantity <= 0 || quantity > 1_000_000 ||
      !Number.isFinite(quantity) || Number(quantity.toFixed(3)) !== quantity) {
    throw new CustomError("Cantidad inválida. Usa hasta tres decimales", 400);
  }
  if (!(await Branch.exists({ _id: branch, active: true }))) throw new CustomError("Sucursal inactiva o inexistente", 400);
  const row = await SupplyDispatch.create({
    branch, date, item, unit, recipient, thousandths: Math.round(quantity * 1000),
    note: clean(body.note, 300), createdBy: actor(user),
  });
  return { _id: row._id };
}

export async function voidDispatch(user: SessionUser, id: string) {
  assertObjectId(id);
  const row = await SupplyDispatch.findOneAndUpdate({
    _id: id, ...branchFilter(user), voidedAt: null,
    ...(user.role === "admin" ? {} : { "createdBy.id": user.id }),
  }, { $set: { voidedAt: new Date(), voidedBy: actor(user) } });
  if (!row) throw new CustomError("El despacho ya fue anulado o no puedes anularlo", 409);
  return { ok: true };
}

export async function report(user: SessionUser, query: any) {
  const month = monthParam(query.month);
  const { from, to } = monthBounds(month);
  const rows = await SupplyDispatch.find({
    ...branchFilter(user, query.branch), date: { $gte: from, $lte: to },
  }).sort({ date: -1, createdAt: -1 }).lean();
  const totals = new Map<string, { item: string; unit: string; thousandths: number }>();
  const items = rows.map((row) => {
    const { item, unit, thousandths, _id, date, branch, recipient, note, createdBy, voidedAt } = row;
    if (!voidedAt) {
      const key = JSON.stringify([item, unit]).toLowerCase();
      const total = totals.get(key) ?? { item, unit, thousandths: 0 };
      total.thousandths += thousandths;
      totals.set(key, total);
    }
    return {
      _id, date, branch, recipient, item, unit, note, quantity: thousandths / 1000,
      by: createdBy.name, voided: !!voidedAt, canVoid: !voidedAt && (user.role === "admin" || createdBy.id === user.id),
    };
  });
  return {
    month, items,
    totals: [...totals.values()].map(({ item, unit, thousandths }) => ({ item, unit, quantity: thousandths / 1000 })),
  };
}
