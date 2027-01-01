export type ProfileType = "avatar" | "name";

/**
 * Build the official Free4Talk profile URL. The id only ever comes from the
 * current session (ME / PARTICIPANT_LIST / forwarded `from`), never storage or
 * a URL parameter, so it is encoded through searchParams here.
 */
export function profileUrl(type: ProfileType, id: string): string {
  const url = new URL("/external-app-client.html", "https://www.free4talk.com");
  url.searchParams.set("type", type);
  url.searchParams.set("id", id);
  return url.toString();
}

export function shortId(id: string): string {
  return id.length > 10 ? `${id.slice(0, 4)}…${id.slice(-4)}` : id;
}