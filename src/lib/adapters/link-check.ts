export interface LinkCheckResult {
  validUrl: boolean;
  reachable: boolean;
  httpStatus: number | null;
  status: "reachable" | "unreachable" | "blocked" | "invalid";
  reason: string;
}

const PRIVATE_HOST_PATTERNS: RegExp[] = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^169\.254\./,
  /^0\./,
  /^\[?::1\]?$/,
  /\.local$/i,
  /\.internal$/i,
];

export function isSafePublicHttpUrl(rawUrl: string): { ok: true; url: URL } | { ok: false; reason: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, reason: "URL is empty." };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: "Enter a full URL starting with https:// or http://." };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, reason: "Only http:// and https:// links are allowed." };
  }
  if (PRIVATE_HOST_PATTERNS.some((p) => p.test(parsed.hostname))) {
    return { ok: false, reason: "Local or private network URLs are blocked." };
  }
  return { ok: true, url: parsed };
}

/**
 * Verifies whether a public certificate or project URL is actually reachable.
 * Uses a lightweight HEAD request with GET fallback and strict timeout.
 */
export async function checkPublicLinkReachability(
  rawUrl: string,
  timeoutMs = 5000
): Promise<LinkCheckResult> {
  const validated = isSafePublicHttpUrl(rawUrl);
  if (!validated.ok) {
    return {
      validUrl: false,
      reachable: false,
      httpStatus: null,
      status: validated.reason.includes("private") ? "blocked" : "invalid",
      reason: validated.reason,
    };
  }

  const target = validated.url.toString();
  const headers = {
    "User-Agent": "Provena-Link-Verifier/1.0",
    Accept: "*/*",
  };

  try {
    let res = await fetch(target, {
      method: "HEAD",
      redirect: "follow",
      headers,
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (res.status === 405 || res.status === 403 || res.status === 501) {
      res = await fetch(target, {
        method: "GET",
        redirect: "follow",
        headers,
        signal: AbortSignal.timeout(timeoutMs),
      });
    }

    const reachable = res.status >= 200 && res.status < 400;
    return {
      validUrl: true,
      reachable,
      httpStatus: res.status,
      status: reachable ? "reachable" : "unreachable",
      reason: reachable
        ? `Accessible (HTTP ${res.status})`
        : `Link returned HTTP ${res.status}`,
    };
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === "TimeoutError";
    return {
      validUrl: true,
      reachable: false,
      httpStatus: null,
      status: "unreachable",
      reason: isTimeout
        ? "Link timed out while checking accessibility."
        : "Could not reach this URL from the server.",
    };
  }
}
