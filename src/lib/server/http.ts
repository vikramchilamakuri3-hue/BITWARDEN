import "server-only";

import { NextResponse } from "next/server";
import { ZodError, type ZodSchema } from "zod";

/** A controlled error that is safe to show to the user. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export function jsonOk<T>(data: T, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "cache-control": "no-store" },
  });
}

export function jsonError(status: number, message: string, code?: string) {
  return NextResponse.json(
    { error: message, ...(code ? { code } : {}) },
    { status, headers: { "cache-control": "no-store" } },
  );
}

/** Parse and validate a JSON body; throws a 400 HttpError with a safe message. */
export async function parseJson<T>(request: Request, schema: ZodSchema<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new HttpError(400, "Send a valid JSON body", "invalid_json");
  }

  try {
    return schema.parse(raw);
  } catch (error) {
    if (error instanceof ZodError) {
      const first = error.issues[0];
      throw new HttpError(400, first?.message ?? "Invalid request", "validation_error");
    }
    throw error;
  }
}

/**
 * Wrap a route handler: converts HttpError into a clean response, and turns
 * anything else into a generic 500. Internal details are logged, never returned.
 */
export function route<Args extends unknown[]>(
  handler: (...args: Args) => Promise<NextResponse>,
) {
  return async (...args: Args): Promise<NextResponse> => {
    try {
      return await handler(...args);
    } catch (error) {
      if (error instanceof HttpError) {
        return jsonError(error.status, error.message, error.code);
      }
      console.error(
        JSON.stringify({
          level: "error",
          scope: "api",
          event: "unhandled",
          message: error instanceof Error ? error.message : String(error),
        }),
      );
      return jsonError(500, "Something went wrong on our side. Please try again.", "internal");
    }
  };
}
