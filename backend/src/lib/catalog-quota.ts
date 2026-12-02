import { ApiError } from "./api-error.js";

export function createCatalogQuota(now = Date.now) {
  let minute = -1;
  let day = -1;
  let minuteCount = 0;
  let dayCount = 0;
  const perUser = new Map<string, number>();
  let running = 0;
  return async function run<T>(userId: string, generate: () => Promise<T>): Promise<T> {
    const time = now();
    const currentMinute = Math.floor(time / 60_000);
    const currentDay = Math.floor(time / 86_400_000);
    if (currentMinute !== minute) {
      minute = currentMinute;
      minuteCount = 0;
      perUser.clear();
    }
    if (currentDay !== day) {
      day = currentDay;
      dayCount = 0;
    }
    const userCount = perUser.get(userId) ?? 0;
    if (userCount >= 3 || minuteCount >= 8 || dayCount >= 100 || running >= 2) {
      throw new ApiError(429, "Catalog chat usage limit reached. Try again later.");
    }
    perUser.set(userId, userCount + 1);
    minuteCount++;
    dayCount++;
    running++;
    try {
      return await generate();
    } finally {
      running--;
    }
  };
}
