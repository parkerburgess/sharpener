/*
 * Browser-side fetch for this app's API routes. Throws ApiError on any
 * non-2xx response, carrying the route's { error } message when there is
 * one, so callers handle every failure in one catch.
 */

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}

function errorMessageFrom(body: unknown, status: number): string {
  if (typeof body === "object" && body !== null && "error" in body) {
    const { error } = body as { error: unknown };
    if (typeof error === "string" && error) return error;
  }
  return `Request failed (${status})`;
}

export async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const body = await readJson(response);
  if (!response.ok) {
    throw new ApiError(errorMessageFrom(body, response.status), response.status);
  }
  return body as T;
}

// A RequestInit for sending a JSON body, e.g. fetchJson(url, jsonBody("POST", data)).
export function jsonBody(method: "POST" | "PATCH", body: unknown): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

export function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return err.message;
  return fallback;
}

// Aborting a fetch (an effect cleaning up) isn't a failure worth showing.
export function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}
