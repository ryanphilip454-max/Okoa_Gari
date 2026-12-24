import { existsSync } from "node:fs";
import { join } from "node:path";

/** Check whether an image is present in public/images before rendering it. */
export function hasPublicImage(file: string): boolean {
  const filename = file.replace(/^\/?images\//, "").replace(/^\//, "");
  return existsSync(join(process.cwd(), "public", "images", filename));
}
