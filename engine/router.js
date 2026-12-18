// Cheap topic -> Stack Exchange site routing (no model). English keywords: SE content is English.
// TECH DEBT: keyword map. Replace by measured routing once real queries are logged.
import { stem, stemTokens } from "./text.js";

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
  [/travel|visa|flight|airport|hotel|luggage/, ["travel"]],
  [/camera|lens|photo|lighting|exposure/, ["photo"]],
  [/wood|saw|joint|furniture|sanding/, ["woodworking"]],
  [/circuit|arduino|resistor|soldering|esp32|raspberry/, ["electronics"]],
  [/motorcycle|scooter/, ["motorcycles"]],
];
export const DEFAULT_SITES = ["lifehacks", "diy"];

const GENERIC = new Set(["people", "who", "professional", "enthusiast", "serious", "hobby", "question", "answer", "about", "using", "user", "anyone", "want", "stack", "exchange", "site", "community"].map(stem));

/** priors (keyword map) first, then dynamic overlap with every Stack Exchange site's name + audience. */
export function routeSites(query, max = 3, sites = []) {
  const q = String(query || "").toLowerCase(), out = [];
  for (const [re, ss] of ROUTES) if (re.test(q)) for (const x of ss) if (!out.includes(x)) out.push(x);
  if (sites.length && out.length < max) {
    const qt = new Set(stemTokens(query));
    const scored = sites.map((s) => ({ p: s.param, sc: [...new Set(stemTokens(`${s.name} ${s.audience}`))].filter((w) => qt.has(w) && !GENERIC.has(w)).length }))
      .filter((x) => x.sc > 0).sort((a, b) => b.sc - a.sc);
    for (const x of scored) if (!out.includes(x.p) && out.length < max) out.push(x.p);
  }
  return (out.length ? out : DEFAULT_SITES).slice(0, max);
}
