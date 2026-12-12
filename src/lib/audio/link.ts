const MAX_BYTES = 100 * 1024 * 1024;
const TIMEOUT_MS = 60_000;
const PAGE = "This link opens a web page. Paste a direct audio file link or choose System and share the tab with audio.";
const PLAYLIST = "This is a streaming playlist. Use a single audio file or choose System and share the tab with audio.";
const UNAVAILABLE = "The audio host could not be reached or blocks browser downloads (CORS). Download the file and open it locally, or use System for tab audio.";
const TOO_LARGE = "This download exceeds 100 MiB. Choose a smaller audio file.";
const EMPTY = "This link returned an empty file. Try a different audio link.";
const WRONG_FORMAT = "The link did not return a supported audio file. Try a direct MP3, WAV, M4A, FLAC, Ogg or WebM link.";
const INVALID_URL = "Paste a full audio file link beginning with https://.";
const STREAMING_SITES = [
  "spotify.com", "spotify.link", "spoti.fi", "youtube.com", "youtube-nocookie.com",
  "youtu.be", "music.apple.com", "music.amazon.com", "soundcloud.com", "tidal.com",
  "deezer.com", "mixcloud.com",
];

class LinkError extends Error {}

interface AudioLinkOptions {
  signal: AbortSignal;
  onProgress?: (loaded: number, total: number | null) => void;
}

function lastSegment(url: URL): string {
  try {
    return decodeURIComponent(url.pathname.slice(url.pathname.lastIndexOf("/") + 1));
  } catch {
    return "";
  }
}

/** Keep signed parameters intact. Do not forward fragments or URL credentials. */
export function parseAudioLink(input: string): URL {
  const text = input.trim();
  if (!/^https?:\/\/[^/\\\s]/i.test(text) || /[\r\n\t\\]/.test(text)) {
    throw new LinkError(INVALID_URL);
  }
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new LinkError(INVALID_URL);
  }
  if (url.username || url.password) throw new LinkError("Use a link without a username or password.");
  const host = url.hostname.replace(/\.$/, "");
  const loopback = host === "localhost" || host === "[::1]" || /^127\.\d+\.\d+\.\d+$/.test(host);
  if (url.protocol === "http:" && !loopback && globalThis.location?.protocol !== "http:") {
    throw new LinkError("Use an HTTPS link to load audio securely.");
  }
  if (STREAMING_SITES.some((site) => host === site || host.endsWith("." + site))) {
    throw new LinkError(PAGE);
  }
  if (/\.(?:m3u8?|mpd|pls|xspf|asx)$/i.test(lastSegment(url))) throw new LinkError(PLAYLIST);
  url.hash = "";
  return url;
}

// File names and Content-Type on signed download endpoints are unreliable.
// Identify the container from its signature. The studio checks the codec and
// decoded size in the same path as a local file.
function audioFormat(prefix: Uint8Array): [string, string] {
  const start = new TextDecoder().decode(prefix).trimStart();
  if (/^(?:#EXTM3U|\[playlist\]|<MPD\b|<playlist\b)/i.test(start)) throw new LinkError(PLAYLIST);
  if (/^</.test(start)) throw new LinkError(PAGE);
  const tag = String.fromCharCode(...prefix.subarray(0, 12));
  if (/^(?:RIFF|RF64|RIFX)/.test(tag) && tag.slice(8) === "WAVE") return ["wav", "audio/wav"];
  if (tag.startsWith("FORM") && /^AIF[FC]/.test(tag.slice(8))) return ["aiff", "audio/aiff"];
  if (tag.startsWith("fLaC")) return ["flac", "audio/flac"];
  if (tag.startsWith("OggS")) return ["ogg", "audio/ogg"];
  if (tag.startsWith("#!AMR")) return ["amr", "audio/amr"];
  if (tag.startsWith("caff")) return ["caf", "audio/x-caf"];
  if (tag.startsWith("\x1a\x45\xdf\xa3")) return ["webm", "audio/webm"];
  if (tag.slice(4, 8) === "ftyp") return ["m4a", "audio/mp4"];
  if (tag.startsWith("ADIF") || (prefix[0] === 0xff && (prefix[1] & 0xf6) === 0xf0)) {
    return ["aac", "audio/aac"];
  }
  if (tag.startsWith("ID3") || (prefix[0] === 0xff && (prefix[1] & 0xe0) === 0xe0)) {
    return ["mp3", "audio/mpeg"];
  }
  throw new LinkError(WRONG_FORMAT);
}

function fileName(url: URL, extension: string): string {
  const name = lastSegment(url).trim();
  // Only keep a recognizable basename. An opaque path component may itself
  // be an access token. Ignore server-provided filenames and redirect URLs.
  if (name.length <= 160 && !/[\p{Cc}\p{Cf}?#@=;:/\\]/u.test(name)
    && /^.+\.(?:aac|aif|aiff|alac|amr|caf|flac|m4a|m4b|mp3|mp4|oga|ogg|opus|wav|wave|webm)$/i.test(name)) {
    return name;
  }
  return `Linked audio.${extension}`;
}

async function download(url: URL, { signal, onProgress }: AudioLinkOptions): Promise<File> {
  const response = await fetch(url.href, {
    mode: "cors", credentials: "omit", referrer: "", referrerPolicy: "no-referrer", cache: "no-store", signal,
  });
  if (response.url && response.redirected) parseAudioLink(response.url);
  if (!response.ok) {
    throw new LinkError(`The host refused the download (HTTP ${response.status}). Check that the link is current and public.`);
  }
  const mime = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ?? "";
  if (/mpegurl|dash\+xml|scpls|xspf|playlist/.test(mime)) throw new LinkError(PLAYLIST);
  if (/html/.test(mime)) throw new LinkError(PAGE);
  if (mime.startsWith("image/") || mime === "application/json") throw new LinkError(WRONG_FORMAT);
  const length = Number(response.headers.get("content-length"));
  if (length > MAX_BYTES) throw new LinkError(TOO_LARGE);
  const total = length > 0 && Number.isInteger(length) && !response.headers.has("content-encoding")
    ? length : null;
  if (!response.body) throw new LinkError(EMPTY);
  const reader = response.body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener("abort", cancel, { once: true });
  const chunks: BlobPart[] = [];
  const prefix = new Uint8Array(512);
  let loaded = 0;
  let format: [string, string] | undefined;
  try {
    while (!signal.aborted) {
      const { value, done } = await reader.read();
      if (done || signal.aborted) break;
      if (loaded + value.length > MAX_BYTES) throw new LinkError(TOO_LARGE);
      if (loaded < prefix.length) {
        prefix.set(value.subarray(0, prefix.length - loaded), loaded);
        if (loaded + value.length >= prefix.length) format = audioFormat(prefix);
      }
      chunks.push(value);
      loaded += value.length;
      onProgress?.(loaded, total && loaded <= total ? total : null);
    }
    signal.throwIfAborted();
    if (!loaded) throw new LinkError(EMPTY);
    const [extension, type] = format ?? audioFormat(prefix.subarray(0, loaded));
    return new File(chunks, fileName(url, extension), { type });
  } finally {
    signal.removeEventListener("abort", cancel);
    cancel();
    reader.releaseLock();
  }
}

export async function fetchAudioLink(input: string, options: AudioLinkOptions): Promise<File> {
  const { signal } = options;
  const cancelled = () => new DOMException("Audio download cancelled.", "AbortError");
  if (signal.aborted) throw cancelled();
  const url = parseAudioLink(input);
  const controller = new AbortController();
  const stop = () => controller.abort();
  signal.addEventListener("abort", stop, { once: true });
  const timeout = setTimeout(stop, TIMEOUT_MS);
  try {
    const file = await download(url, { ...options, signal: controller.signal });
    controller.signal.throwIfAborted();
    return file;
  } catch (error) {
    if (signal.aborted) throw cancelled();
    if (controller.signal.aborted) throw new LinkError("The download timed out. Try a smaller file or open it locally.");
    stop();
    // Native network errors may contain the complete signed URL.
    if (error instanceof LinkError) throw error;
    throw new LinkError(UNAVAILABLE);
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", stop);
  }
}
