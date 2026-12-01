import { ApiError } from "./api-error.js";

export const coverLimit = 2 * 1024 * 1024;
export type CoverImage = {
  bytes: Buffer;
  contentType: "image/png" | "image/jpeg";
  extension: "png" | "jpg";
};

const pngHeader = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");

function isCompletePng(bytes: Buffer): boolean {
  if (bytes.length < 45 || !bytes.subarray(0, pngHeader.length).equals(pngHeader) ||
      bytes.readUInt32BE(16) === 0 || bytes.readUInt32BE(20) === 0) return false;
  let hasData = false;
  for (let offset = 33; offset + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(offset);
    const next = offset + 12 + length;
    if (next > bytes.length) return false;
    const chunk = bytes.toString("ascii", offset + 4, offset + 8);
    if (chunk === "IEND") return length === 0 && hasData && next === bytes.length;
    if (chunk === "IDAT" && length > 0) hasData = true;
    offset = next;
  }
  return false;
}

export function readCoverImage(bytes: unknown, type: string | false): CoverImage {
  if (type !== "image/png" && type !== "image/jpeg") {
    throw new ApiError(415, "Choose a PNG or JPEG cover.");
  }
  if (Buffer.isBuffer(bytes) && bytes.length > coverLimit) throw new ApiError(413, "Cover must be at most 2 MiB.");
  if (Buffer.isBuffer(bytes) && type === "image/png" && isCompletePng(bytes)) {
    return { bytes, contentType: type, extension: "png" };
  }
  if (Buffer.isBuffer(bytes) && type === "image/jpeg" && bytes.length > 5 &&
      bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) &&
      bytes.subarray(-2).equals(Buffer.from([0xff, 0xd9]))) {
    return { bytes, contentType: type, extension: "jpg" };
  }
  throw new ApiError(400, "The cover bytes do not match the image format.");
}
