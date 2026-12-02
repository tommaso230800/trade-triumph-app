// Delivery outcome rules for Web Push responses (pure, shared with app tests).
export function retryDelayMinutes(attempts: number): number {
  return Math.min(60, Math.max(1, attempts * attempts));
}

/** Classifies a push-service response: accepted, expired subscription, retryable or permanent failure. */
export function classifyPushStatus(status: number): 'accettata' | 'scaduta' | 'riprova' | 'fallita' {
  if (status >= 200 && status < 300) return 'accettata';
  if (status === 404 || status === 410) return 'scaduta';
  if (status === 429 || status >= 500) return 'riprova';
  return 'fallita';
}

const ALLOWED_PUSH_HOST_RE = /^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)$/i;

/** Allows only official browser Web Push endpoints over standard HTTPS (prevents SSRF / arbitrary outbound requests). */
export function isAllowedPushEndpoint(endpoint: string): boolean {
  if (!endpoint || endpoint.length > 2000) return false;
  try {
    const u = new URL(endpoint);
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return false;
    return ALLOWED_PUSH_HOST_RE.test(u.hostname);
  } catch {
    return false;
  }
}

