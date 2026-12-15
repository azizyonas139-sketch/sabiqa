// Cheap topic -> Stack Exchange site routing (no model). English keywords: SE content is English.
// TECH DEBT: keyword map. Replace by measured routing once real queries are logged.
const ROUTES = [
  [/android|samsung|pixel|play store|apk/, ["android"]],
  [/iphone|ipad|\bios\b|macos|macbook|icloud|apple/, ["apple"]],
  [/windows|wi-?fi|router|internet|network|laptop|printer|bluetooth|usb|browser|chrome|excel|\bword\b|outlook/, ["superuser"]],
  [/ubuntu|linux|terminal/, ["askubuntu", "unix"]],
  [/\bcar\b|engine|brake|tire|battery|oil change|mechanic|starter/, ["mechanics"]],
  [/stain|laundry|clean|mold|leak|faucet|drywall|paint|tile|plumb|\bwall\b|floor|door|window|roof|grease/, ["diy", "lifehacks"]],
  [/cook|bake|dough|recipe|sauce|bread|cake|\brice\b|\bmeat\b/, ["cooking"]],
  [/garden|plant|soil|weed|lawn|tomato/, ["gardening"]],
  [/\bdog\b|\bcat\b|\bpet\b|puppy|kitten/, ["pets"]],
  [/\bbike\b|bicycle|derailleur/, ["bicycles"]],
];
export const DEFAULT_SITES = ["lifehacks", "diy"];

export function routeSites(query, max = 3) {
  const q = String(query || "").toLowerCase(), out = [];
  for (const [re, sites] of ROUTES) if (re.test(q)) for (const s of sites) if (!out.includes(s)) out.push(s);
  return (out.length ? out : DEFAULT_SITES).slice(0, max);
}
