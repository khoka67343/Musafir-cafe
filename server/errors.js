// An error with an HTTP status and a message that is safe to show to the person.
export class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; }
}
