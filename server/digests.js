import { createHash } from "node:crypto";

export const sha256Hex = (value) =>
  createHash("sha256").update(value).digest("hex");

export const sha256JSON = (value) => sha256Hex(JSON.stringify(value));
