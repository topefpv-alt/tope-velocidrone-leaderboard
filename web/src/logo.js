// Team logo rules, shared by both backends (the database and storage bucket enforce the same).
export const LOGO_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
export const LOGO_MAX_BYTES = 512 * 1024;
export function checkLogo(file) {
  if (!file) return 'Pick an image.';
  if (!LOGO_TYPES[file.type]) return 'Use a PNG, JPEG or WebP image.';
  if (file.size > LOGO_MAX_BYTES) return 'The logo must be under 512 KB.';
  return null;
}
