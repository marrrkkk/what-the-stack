import {
  SIGNAL_LIMITS,
  isPageSignal,
  type PageSignal,
  type SignalSnapshot
} from "./schema";

const staticPathSegments = new Set([
  "_gatsby", "_next", "_nuxt", "assets", "build", "chunk", "chunks", "css", "dist", "esm",
  "framework", "fonts", "js", "min", "node_modules", "plugins", "polyfills", "production",
  "public", "react", "runtime", "scripts", "static", "styles", "themes", "umd", "vendor",
  "vue", "webpack", "wp-admin", "wp-content", "wp-includes"
]);

export interface NormalizedResource {
  value?: string;
  limited: boolean;
}

export interface NormalizedText {
  value?: string;
  limited: boolean;
}

function isSafeAssetFile(segment: string): boolean {
  if (!/^[A-Za-z0-9._~-]+\.(?:m?js|css)$/i.test(segment)) return false;
  if (/^[a-f0-9]{8,}\./i.test(segment) || /[.-][a-f0-9]{8,}[.-]/i.test(segment)) return false;
  if (/\d{6,}/.test(segment) || /^[a-f0-9]{16,}$/i.test(segment)) return false;
  return !/^[0-9a-f-]{36}$/i.test(segment);
}

function isOpaquePathSegment(segment: string): boolean {
  return segment.length > SIGNAL_LIMITS.maxPathSegmentLength
    || /\d{6,}/.test(segment)
    || /^[a-f0-9]{16,}$/i.test(segment)
    || /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(segment);
}

export function normalizeResourceReference(raw: string, baseUri: string): NormalizedResource {
  if (typeof raw !== "string" || raw.length === 0) return { limited: false };
  if (raw.length > SIGNAL_LIMITS.maxResourceInputLength || baseUri.length > SIGNAL_LIMITS.maxResourceInputLength) {
    return { limited: true };
  }

  let url: URL;
  try {
    url = new URL(raw, baseUri);
  } catch {
    return { limited: true };
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") return { limited: false };
  if (url.username || url.password) return { limited: true };

  let limited = Boolean(url.search || url.hash);
  const pathSegments = url.pathname.split("/").filter(Boolean);
  const safeSegments: string[] = [];

  for (const rawSegment of pathSegments) {
    if (safeSegments.length >= SIGNAL_LIMITS.maxPathSegments) {
      limited = true;
      break;
    }

    let segment: string;
    try {
      segment = decodeURIComponent(rawSegment).toLowerCase();
    } catch {
      limited = true;
      continue;
    }

    if (isOpaquePathSegment(segment) || !/^[a-z0-9._~-]+$/.test(segment)) {
      limited = true;
      continue;
    }
    if (staticPathSegments.has(segment) || isSafeAssetFile(segment)) safeSegments.push(segment);
    else limited = true;
  }

  const hostname = url.hostname.toLowerCase();
  if (!/^[a-z0-9.-]{1,128}$/.test(hostname)) return { limited: true };

  let value = `${hostname}${url.port ? `:${url.port}` : ""}`;
  if (safeSegments.length > 0) value += `/${safeSegments.join("/")}`;
  while (value.length > SIGNAL_LIMITS.maxValueLength && safeSegments.length > 0) {
    safeSegments.pop();
    value = `${hostname}${url.port ? `:${url.port}` : ""}`;
    if (safeSegments.length > 0) value += `/${safeSegments.join("/")}`;
    limited = true;
  }
  if (value.length > SIGNAL_LIMITS.maxValueLength) return { limited: true };

  return { value, limited };
}

export function normalizeGeneratorValue(raw: string): NormalizedText {
  if (typeof raw !== "string" || raw.length === 0) return { limited: false };
  if (raw.length > SIGNAL_LIMITS.maxValueLength
    || /[<>@]/.test(raw)
    || raw.includes("/")
    || raw.includes("\\")
    || /https?:|www\./i.test(raw)) {
    return { limited: true };
  }

  const value = raw
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[^A-Za-z0-9._+() -]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!value) return { limited: true };
  if (value.length > SIGNAL_LIMITS.maxValueLength) return { limited: true };
  return { value, limited: value !== raw };
}

function compareSignals(left: PageSignal, right: PageSignal): number {
  const leftKey = `${left.kind}\0${left.key}\0${left.value}`;
  const rightKey = `${right.kind}\0${right.key}\0${right.value}`;
  return leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : 0;
}

export function collectSignals(document: Document, now: () => number = () => performance.now()): SignalSnapshot {
  if (!document?.documentElement) return { schemaVersion: 1, completeness: "unavailable", signals: [] };

  const startedAt = now();
  let limited = false;
  const signals: PageSignal[] = [];
  const seen = new Set<string>();

  const addSignal = (signal: PageSignal): void => {
    if (!isPageSignal(signal)) {
      limited = true;
      return;
    }
    const identity = `${signal.kind}\0${signal.key}\0${signal.value}`;
    if (seen.has(identity)) return;
    if (signals.length >= SIGNAL_LIMITS.maxSignals) {
      limited = true;
      return;
    }

    const candidate = [...signals, signal];
    const snapshot: SignalSnapshot = { schemaVersion: 1, completeness: "complete", signals: candidate };
    if (new TextEncoder().encode(JSON.stringify(snapshot)).byteLength > SIGNAL_LIMITS.maxSnapshotBytes) {
      limited = true;
      return;
    }
    signals.push(signal);
    seen.add(identity);
  };

  const timeExpired = (): boolean => {
    if (now() - startedAt < SIGNAL_LIMITS.maxCollectionDurationMs) return false;
    limited = true;
    return true;
  };

  const readAttribute = (element: Element, name: string): string | null => {
    try {
      return element.getAttribute(name);
    } catch {
      limited = true;
      return null;
    }
  };

  const markerAttributes = [
    ["data-reactroot", "attribute:data-reactroot"],
    ["data-v-app", "attribute:data-v-app"],
    ["ng-version", "attribute:ng-version"]
  ] as const;
  const markerIds = ["__next", "__nuxt", "__gatsby"];
  const bodyMarker = document.body;
  if (bodyMarker) {
    try {
      if (bodyMarker.hasAttribute("data-sveltekit-preload-data")) {
        addSignal({ kind: "document-marker", key: "body:data-sveltekit-preload-data", value: "present" });
      }
    } catch {
      limited = true;
    }
  }

  let markerElements: HTMLCollectionOf<Element>;
  try {
    markerElements = document.getElementsByTagName("*");
  } catch {
    limited = true;
    markerElements = document.getElementsByTagName("html");
  }
  const markerCount = Math.min(markerElements.length, SIGNAL_LIMITS.maxMarkerElements);
  for (let index = 0; index < markerCount; index += 1) {
    if (timeExpired()) break;
    const element = markerElements.item(index);
    if (!element) {
      limited = true;
      continue;
    }

    for (const [attribute, key] of markerAttributes) {
      try {
        if (!element.hasAttribute(attribute)) continue;
        if (key === "attribute:ng-version") {
          const version = readAttribute(element, attribute);
          if (!version) continue;
          const normalized = normalizeGeneratorValue(version);
          limited ||= normalized.limited;
          if (normalized.value) addSignal({ kind: "document-marker", key, value: normalized.value });
        } else {
          addSignal({ kind: "document-marker", key, value: "present" });
        }
      } catch {
        limited = true;
      }
    }

    if (markerIds.includes(element.id)) {
      addSignal({ kind: "document-marker", key: "root-id", value: element.id });
    }
  }
  if (markerElements.length > SIGNAL_LIMITS.maxMarkerElements) limited = true;

  const collectElements = (tagName: "meta" | "script" | "link", maximum: number, visit: (element: Element) => void): void => {
    if (timeExpired()) return;
    let elements: HTMLCollectionOf<Element>;
    try {
      elements = document.getElementsByTagName(tagName);
    } catch {
      limited = true;
      return;
    }

    const count = Math.min(elements.length, maximum);
    for (let index = 0; index < count; index += 1) {
      if (timeExpired()) break;
      const element = elements.item(index);
      if (!element) {
        limited = true;
        continue;
      }
      try {
        visit(element);
      } catch {
        limited = true;
      }
    }
    if (elements.length > maximum) limited = true;
  };

  collectElements("meta", SIGNAL_LIMITS.maxMetadataElements, (element) => {
    const name = readAttribute(element, "name");
    if (!name) return;
    if (name.length > SIGNAL_LIMITS.maxMetadataNameLength) {
      limited = true;
      return;
    }
    if (name.trim().toLowerCase() !== "generator") return;
    const content = readAttribute(element, "content");
    if (!content) return;
    const normalized = normalizeGeneratorValue(content);
    limited ||= normalized.limited;
    if (normalized.value) addSignal({ kind: "meta", key: "name:generator", value: normalized.value });
  });

  collectElements("script", SIGNAL_LIMITS.maxResourceElementsPerKind, (element) => {
    const source = readAttribute(element, "src");
    if (!source) return;
    const normalized = normalizeResourceReference(source, document.baseURI);
    limited ||= normalized.limited;
    if (normalized.value) addSignal({ kind: "script-resource", key: "src", value: normalized.value });
  });

  collectElements("link", SIGNAL_LIMITS.maxResourceElementsPerKind, (element) => {
    const rel = readAttribute(element, "rel");
    if (rel && rel.length > SIGNAL_LIMITS.maxRelationLength) {
      limited = true;
      return;
    }
    if (!rel?.toLowerCase().split(/\s+/).includes("stylesheet")) return;
    const href = readAttribute(element, "href");
    if (!href) return;
    const normalized = normalizeResourceReference(href, document.baseURI);
    limited ||= normalized.limited;
    if (normalized.value) addSignal({ kind: "stylesheet-resource", key: "href", value: normalized.value });
  });

  signals.sort(compareSignals);
  const snapshot: SignalSnapshot = {
    schemaVersion: 1,
    completeness: limited ? "limited" : "complete",
    signals
  };
  if (new TextEncoder().encode(JSON.stringify(snapshot)).byteLength > SIGNAL_LIMITS.maxSnapshotBytes) {
    return { schemaVersion: 1, completeness: "unavailable", signals: [] };
  }
  return snapshot;
}