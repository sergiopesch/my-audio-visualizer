import { expect, it } from "vitest";
import { createWebMStore, MAX_BYTES, PAGE_SIZE } from "./webm-store";

it("keeps muxer backpatches across page boundaries without growing or truncating the WebM", async () => {
  const store = createWebMStore();
  const data = new Uint8Array(PAGE_SIZE).fill(1);
  store.write({ position: 0, data });
  data.fill(2); // The muxer may reuse or release its original buffer.
  store.write({ position: PAGE_SIZE, data: data.subarray(0, 4) });
  store.write({ position: PAGE_SIZE - 1, data: Uint8Array.of(3, 4) });
  store.write({ position: 0, data: Uint8Array.of(5) });
  const file = store.file();
  expect(file.type).toBe("video/webm");
  expect(file.size).toBe(PAGE_SIZE + 4);
  expect(Array.from(await file.slice(0, 2).bytes())).toEqual([5, 1]);
  expect(Array.from(await file.slice(-6).bytes())).toEqual([1, 3, 4, 2, 2, 2]);
});

it("zero-fills reserved ranges and rejects oversize writes before committing bytes", async () => {
  const store = createWebMStore();
  store.write({ position: 2 * PAGE_SIZE + 1, data: Uint8Array.of(7) });
  expect(() => store.write({ position: MAX_BYTES - 1, data: Uint8Array.of(8, 9) })).toThrow(/256 MB/);
  const file = store.file();
  expect(file.size).toBe(2 * PAGE_SIZE + 2);
  expect(Array.from(await file.slice(-3).bytes())).toEqual([0, 0, 7]);
});
