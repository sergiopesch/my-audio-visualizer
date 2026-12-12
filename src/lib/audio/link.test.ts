import { afterEach, describe, expect, it, vi } from "vitest";
import { encodeScienceFixture } from "./fixtures.mjs";
import { fetchAudioLink, parseAudioLink } from "./link";

const signed = "https://cdn.example.test/users/private/Twin%20Peaks.wav?signature=a%2Bb&key=secret";
const url = signed + "#fragment";
const wav = new Uint8Array(encodeScienceFixture("tone-375hz-rms025"));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("direct audio URLs", () => {
  it("accepts absolute HTTPS addresses and preserves signed queries but strips fragments", () => {
    expect(parseAudioLink("  " + url + "  ").href).toBe(signed);
    expect(parseAudioLink("https://cdn.example.test?id=1").pathname).toBe("/");
  });

  it("rejects relative links, embedded credentials, unsafe protocols and insecure external hosts", () => {
    vi.stubGlobal("location", { protocol: "https:" });
    for (const input of [
      "", "/song.mp3", "//host.test/a.wav", "file:///file.wav", "https:host.test", "https://a:bogus/",
      "blob:https://host.test/sound", "data:audio/wav,RIFF", "javascript:void(0)",
      "https://secret:password@host.test/file.mp3", "http://localhost.example.test/file",
      "http://127.example.test/", "http://cdn.example.test/file.mp3",
    ]) {
      expect(() => parseAudioLink(input)).toThrow(Error);
      expect(() => parseAudioLink(input)).not.toThrow(/secret|host\.test/);
    }
    for (const host of ["localhost", "127.0.0.1", "[::1]"]) {
      expect(parseAudioLink("http://" + host + ":3100/a.wav").port).toBe("3100");
    }
    vi.stubGlobal("location", { protocol: "http:" });
    expect(parseAudioLink("http://cdn.example.test/a.wav").protocol).toBe("http:");
  });

  it("points streaming pages and playlists to System before sending a request", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    for (const domainPath of [
      "open.spotify.com/track/123", "music.youtube.com/watch?v=123", "youtu.be/abcd",
      "soundcloud.com/artist/music", "music.apple.com/album/song",
      "cdn.example.test/radio.M3U8?sig=secret", "cdn.example.test/video.mpd",
    ]) {
      await expect(fetchAudioLink("https://" + domainPath, new AbortController())).rejects.toThrow(/System/);
    }
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("anonymous audio download", () => {
  it("streams real PCM across split headers, preserves bytes and keeps the basename private", async () => {
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(wav.subarray(0, 2));
        controller.enqueue(wav.subarray(2, 32));
        controller.enqueue(wav.subarray(32));
        controller.close();
      },
    });
    const fetch = vi.fn().mockResolvedValue(new Response(stream, {
      headers: { "Content-Type": "application/octet-stream", "Content-Length": String(wav.length) },
    }));
    vi.stubGlobal("fetch", fetch);
    const onProgress = vi.fn();
    const file = await fetchAudioLink(url, { signal: new AbortController().signal, onProgress });
    expect(fetch).toHaveBeenCalledWith(signed, expect.objectContaining({
      credentials: "omit", cache: "no-store", mode: "cors", referrer: "", referrerPolicy: "no-referrer",
    }));
    expect(file.name).toBe("Twin Peaks.wav");
    expect(file.type).toBe("audio/wav");
    expect(Buffer.from(await file.arrayBuffer()).equals(wav)).toBe(true);
    expect(onProgress.mock.calls).toEqual([[2, wav.length], [32, wav.length], [wav.length, wav.length]]);
  });

  it("uses the audio signature for opaque or unsafe filenames without a known download size", async () => {
    const fetch = vi.fn(async () => new Response(wav));
    vi.stubGlobal("fetch", fetch);
    for (const suffix of ["opaque-token", "clip%3Fkey%3Dsecret.wav", "dir%2Ffile.wav", "bad%ZZ.wav"]) {
      const onProgress = vi.fn();
      const file = await fetchAudioLink("https://cdn.example.test/" + suffix + "?sig=secret", {
        signal: new AbortController().signal, onProgress,
      });
      expect(file.name).toBe("Linked audio.wav");
      expect(onProgress).toHaveBeenLastCalledWith(wav.length, null);
    }
  });

  it("recognizes signed links to common containers even without a server MIME type", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    for (const [header, name, type] of [
      ["ID3\x04", "mp3", "mpeg"], ["\xff\xfb\x90\x44", "mp3", "mpeg"],
      ["\xff\xf1\x50\x80", "aac", "aac"], ["\0\0\0\x20ftypM4A ", "m4a", "mp4"],
      ["fLaC", "flac", "flac"], ["OggS", "ogg", "ogg"], ["\x1a\x45\xdf\xa3", "webm", "webm"],
    ]) {
      fetch.mockResolvedValueOnce(new Response(Buffer.from(header, "latin1")));
      const file = await fetchAudioLink("https://cdn.example.test/stream?signature=secret", new AbortController());
      expect(file.name).toBe("Linked audio." + name);
      expect(file.type).toBe("audio/" + type);
    }
  });

  it("distinguishes web pages, stream playlists, empty bodies and non-audio, even on .wav links", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    for (const [body, type, expected] of [
      ["<html>login</html>", "text/html", /System/],
      ["  <!DOCTYPE html><html>", "audio/wav", /web page/],
      ["#EXTM3U\nsong.mp3", "text/plain", /playlist/],
      ["manifest", "application/vnd.apple.mpegurl", /playlist/],
      ["", "audio/mpeg", /empty/],
      [null, "audio/mpeg", /empty/],
      ["This is a text file", "audio/wav", /supported audio file/],
      ["{}", "application/json", /supported audio file/],
    ] as const) {
      fetch.mockResolvedValueOnce(new Response(body, { headers: { "Content-Type": type } }));
      await expect(fetchAudioLink(url, new AbortController())).rejects.toThrow(expected);
    }
  });

  it("redacts signed links and arbitrary server text from network and HTTP errors", async () => {
    const fetch = vi.fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch " + url))
      .mockResolvedValueOnce(new Response("secret", { status: 403, statusText: "secret" }));
    vi.stubGlobal("fetch", fetch);
    for (const expected of [/CORS/, /403/]) {
      const result = fetchAudioLink(url, new AbortController());
      await expect(result).rejects.toThrow(expected);
      await expect(result).rejects.not.toThrow(/secret|signature|private|fragment/);
    }
  });

  it("enforces the 100 MiB cap both before streaming and when headers understate the size", async () => {
    const block = new Uint8Array(1024 * 1024);
    block.set(wav);
    const cancel = vi.fn();
    const stream = new ReadableStream({
      pull(controller) { controller.enqueue(block); },
      cancel,
    });
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(new Response(wav, { headers: { "Content-Length": "104857601" } }))
      .mockResolvedValueOnce(new Response(stream, { headers: { "Content-Length": "1" } })));
    const onProgress = vi.fn();
    const options = { signal: new AbortController().signal, onProgress };
    await expect(fetchAudioLink(url, options)).rejects.toThrow(/100 MiB/);
    expect(onProgress).not.toHaveBeenCalled();
    await expect(fetchAudioLink(url, options)).rejects.toThrow(/100 MiB/);
    expect(onProgress).toHaveBeenLastCalledWith(100 * 1024 * 1024, null);
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("supports cancelling before the request and while a response body is stalled", async () => {
    const cancel = vi.fn();
    const stream = new ReadableStream({ cancel });
    const fetch = vi.fn().mockResolvedValue(new Response(stream));
    vi.stubGlobal("fetch", fetch);
    const early = new AbortController();
    early.abort();
    await expect(fetchAudioLink(url, early)).rejects.toMatchObject({ name: "AbortError" });
    expect(fetch).not.toHaveBeenCalled();
    const controller = new AbortController();
    const result = fetchAudioLink(url, controller);
    await Promise.resolve();
    controller.abort(new Error(url));
    await expect(result).rejects.toMatchObject({ name: "AbortError", message: "Audio download cancelled." });
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("times out a stalled body even after the headers have arrived", async () => {
    vi.useFakeTimers();
    const cancel = vi.fn();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(new ReadableStream({ cancel }))));
    const result = fetchAudioLink(url, new AbortController());
    const failed = expect(result).rejects.toThrow(/timed out/);
    await vi.advanceTimersByTimeAsync(60_000);
    await failed;
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("also aborts a connection that stalls before the headers arrive", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn((_: string, { signal }: { signal: AbortSignal }) => new Promise((_, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason));
    }));
    vi.stubGlobal("fetch", fetch);
    const failed = expect(fetchAudioLink(url, new AbortController())).rejects.toThrow(/timed out/);
    await vi.advanceTimersByTimeAsync(60_000);
    await failed;
  });
});
