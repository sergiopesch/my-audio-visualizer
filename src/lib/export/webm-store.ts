export const MAX_BYTES = 256 * 1024 * 1024;
export const PAGE_SIZE = 1024 * 1024;

// StreamTarget writes aligned pages, then seeks back to patch WebM headers
// and cues. Hand each page to Blob storage as it arrives. Slicing existing
// blobs lets the final file reuse them instead of copying 256 MiB in one go.
export function createWebMStore() {
  const pages: Blob[] = [];
  const blank = new Blob([new Uint8Array(PAGE_SIZE)]);
  let size = 0;

  function write({ data, position }: { data: Uint8Array<ArrayBuffer>; position: number }) {
    const end = position + data.length;
    if (end > MAX_BYTES) throw new Error("This render exceeds 256 MB. Choose a shorter track.");
    size = Math.max(size, end);
    for (let cursor = position; cursor < end;) {
      const index = Math.floor(cursor / PAGE_SIZE);
      const offset = cursor % PAGE_SIZE;
      const count = Math.min(PAGE_SIZE - offset, end - cursor);
      const bytes = data.subarray(cursor - position, cursor - position + count);
      while (pages.length <= index) pages.push(blank);
      const page = pages[index];
      pages[index] = count === PAGE_SIZE
        ? new Blob([bytes])
        : new Blob([page.slice(0, offset), bytes, page.slice(offset + count)]);
      cursor += count;
    }
  }

  return { write, file: () => new Blob(pages).slice(0, size, "video/webm") };
}
