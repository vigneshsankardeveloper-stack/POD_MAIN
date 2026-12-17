// Small fetch wrapper. All calls go to /api, which Next forwards to the backend (next.config.mjs).
export class ApiError extends Error {
  constructor(status, message, errors) {
    super(message);
    this.status = status;
    this.errors = errors || {};
  }
}

const OFFLINE = "Cannot reach the server. Check that the backend is running, then try again.";
const TIMEOUT_MS = 30000;

export async function api(path, { method = "GET", body } = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: "include",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    // Network down, backend stopped, or no answer in time.
    throw new ApiError(0, err?.name === "TimeoutError" ? "The server took too long to answer. Try again." : OFFLINE);
  }
  let data = {};
  let isJson = false;
  try {
    data = await response.json();
    isJson = true;
  } catch {
    // 401/403 from the auth middleware have no JSON body; a proxy failure returns an HTML/text error page.
  }
  if (!response.ok) {
    const message =
      data.message ||
      (response.status === 401
        ? "Your session has ended. Log in again."
        : !isJson && response.status >= 500
          ? OFFLINE
          : `Request failed (${response.status})`);
    throw new ApiError(response.status, message, data.errors);
  }
  return data;
}
