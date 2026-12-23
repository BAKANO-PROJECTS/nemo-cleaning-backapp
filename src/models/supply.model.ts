import mongoose, { Schema } from "mongoose";

const actor = new Schema({ id: String, name: String }, { _id: false });
const schema = new Schema(
  {
    branch: { type: Schema.Types.ObjectId, ref: "Branch", required: true },
    date: { type: String, required: true },
    item: { type: String, required: true },
    unit: { type: String, required: true },
    // Milésimas para poder sumar entregas parciales de líquidos o productos a granel.
    thousandths: { type: Number, required: true, min: 1 },
    recipient: { type: String, required: true },
    note: { type: String, default: "" },
    createdBy: { type: actor, required: true },
    voidedAt: { type: Date, default: null },
    voidedBy: { type: actor },
  },
  { timestamps: true, versionKey: false },
);

schema.index({ branch: 1, date: -1 });
export const SupplyDispatch = mongoose.model("SupplyDispatch", schema);
