import fs from "node:fs";
import path from "node:path";
import type { ClinicIndex } from "./types.js";

const DATA_DIR = path.join(process.cwd(), "data", "clinics");

export function clinicPath(clinicId: string): string {
  return path.join(DATA_DIR, `${clinicId}.json`);
}

export function saveClinic(index: ClinicIndex): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(clinicPath(index.clinicId), JSON.stringify(index, null, 2), "utf-8");
}

export function loadClinic(clinicId: string): ClinicIndex | null {
  const p = clinicPath(clinicId);
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, "utf-8")) as ClinicIndex;
}

export function listClinics(): ClinicIndex[] {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  return fs.readdirSync(DATA_DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), "utf-8")) as ClinicIndex);
}
