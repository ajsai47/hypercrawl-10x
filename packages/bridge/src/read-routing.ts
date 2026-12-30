/** Same policy before a Collector handoff and on the hosted MCP server. */
export const READ_INSTRUCTIONS =
  "Use hypercrawl_read on the server (VM when hosted) for ordinary public pages, public:true for a single anonymous GET. " +
  "Use the on-device Collector for approved signed-in LinkedIn pages. Its normal network is visible. " +
  "Keep existing tabs, local files, native UI, MFA and device-bound logins on device with an authorized local tool or user handoff. " +
  "Never move a current-profile request or its cookies to a server browser. Use a separate VM login only with explicit approval. " +
  "Use protectIp:true on hypercrawl_read for repeated reads, directories, job boards, previously limited hosts or requested IP protection. " +
  "Site and known social reads require the configured metered proxy (such as IPRoyal). Other tools do not inherit this guarantee. " +
  "Stop on denial, checkpoint, login wall, rate limit or unavailable protection. Never retry through another route.";

const protectedDomains = [
  "instagram.com", "facebook.com", "tiktok.com", "x.com", "twitter.com", "reddit.com",
  "indeed.com", "glassdoor.com", "ziprecruiter.com", "crunchbase.com", "zoominfo.com",
];

export function readRoute(args: Record<string, unknown>): "device" | "server" | "protected" {
  let host = "";
  try { host = new URL(String(args.url)).hostname.toLowerCase().replace(/\.$/, ""); }
  catch { /* The tool schema rejects missing or invalid URLs. */ }
  const matches = (domain: string) => host === domain || host.endsWith(`.${domain}`);
  if (matches("linkedin.com")) return "device";
  if (args.protectIp === true || args.mode === "site" || protectedDomains.some(matches)) return "protected";
  return "server";
}
