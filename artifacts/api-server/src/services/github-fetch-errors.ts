export type GitHubFetchFailureKind = "authorization" | "rate_limited" | "unavailable";

export class GitHubManifestFetchError extends Error {
  constructor(
    public readonly kind: GitHubFetchFailureKind,
    message: string,
  ) {
    super(message);
    this.name = "GitHubManifestFetchError";
  }
}

type ResponseHeaders = Pick<Headers, "get">;

/**
 * GitHub often signals primary and secondary rate limits with 403 rather than
 * 429. Headers take precedence over the status code so users get a retry hint
 * instead of being incorrectly asked to reconnect GitHub.
 */
export function githubFetchFailureFromStatus(
  status: number,
  source: "raw" | "api",
  headers: ResponseHeaders,
): GitHubManifestFetchError {
  if (
    status === 429
    || headers.get("x-ratelimit-remaining") === "0"
    || headers.get("retry-after") !== null
  ) {
    return new GitHubManifestFetchError(
      "rate_limited",
      `GitHub ${source} request was rate limited`,
    );
  }
  if (status === 401 || status === 403) {
    return new GitHubManifestFetchError(
      "authorization",
      `GitHub ${source} request was not authorized (${status})`,
    );
  }
  return new GitHubManifestFetchError(
    "unavailable",
    `GitHub ${source} request failed with status ${status}`,
  );
}

export function githubUnavailableFromError(
  error: unknown,
  source: "raw" | "api",
): GitHubManifestFetchError {
  const detail = error instanceof Error && error.name === "TimeoutError"
    ? "timed out"
    : "could not be completed";
  return new GitHubManifestFetchError("unavailable", `GitHub ${source} request ${detail}`);
}