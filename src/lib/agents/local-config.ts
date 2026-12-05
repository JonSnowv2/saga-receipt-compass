/** Local mode requires development + loopback, without hosted service credentials. */
export function isLocalAgentRequest(development: boolean, url: string, hasCloudServiceKey = false): boolean {
  return development && !hasCloudServiceKey && ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);
}

/** Production never accepts the local token. */
export function readerToken(local: boolean, serviceKey: string | undefined, localToken: string | undefined): string | undefined {
  return local ? localToken || undefined : serviceKey || undefined;
}