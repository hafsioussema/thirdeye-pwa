/** Throw from anywhere inside a route handler/service; the route wrapper turns it into a JSON response. */
export class HttpError extends Error {
  constructor(
    public status: number,
    message?: string,
    /** Machine-readable reason the frontend can switch on (e.g. NOT_HIRED). */
    public code?: string,
    /** What the frontend needs to explain it (e.g. the store already there). Never anything secret. */
    public details?: Record<string, unknown>,
  ) {
    super(message ?? String(status));
  }
}
