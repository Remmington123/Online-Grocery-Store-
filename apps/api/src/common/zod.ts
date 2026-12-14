import { BadRequestException } from "@nestjs/common";
import type { z } from "zod";

/** Validate a request body with a shared zod schema; turns issues into a 400 with field errors. */
export function parse<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const r = schema.safeParse(input);
  if (!r.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of r.error.issues) {
      const key = issue.path.join(".") || "_";
      fieldErrors[key] ??= issue.message;
    }
    throw new BadRequestException({ message: Object.values(fieldErrors)[0] ?? "Invalid input", fieldErrors });
  }
  return r.data;
}
