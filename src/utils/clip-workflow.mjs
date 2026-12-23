export const AUTO_TIKTOK_CLIP_COUNT = 3;

export function resolveClipCount(value, automatic = false) {
  if (automatic) return AUTO_TIKTOK_CLIP_COUNT;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return AUTO_TIKTOK_CLIP_COUNT;
  return Math.min(30, Math.max(1, Math.floor(parsed)));
}
