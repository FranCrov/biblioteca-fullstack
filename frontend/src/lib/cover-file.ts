export const coverFileLimit = 2 * 1024 * 1024;
export const coverFileTypes = ["image/png", "image/jpeg"];

export function coverFileError(file: File): string | undefined {
  if (!coverFileTypes.includes(file.type) || file.size === 0 || file.size > coverFileLimit) {
    return "Choose a non-empty PNG or JPEG image up to 2 MiB.";
  }
  return undefined;
}
