// Small input checks shared by the API routes.
const OBJECT_ID = /^[a-f\d]{24}$/i;

// True when the value is a 24-character hexadecimal MongoDB ObjectId string.
export function isObjectId(value) {
  return typeof value === 'string' && OBJECT_ID.test(value);
}

export function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function validEmail(value) {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

// Non-empty text, after trimming, of at most maxLength characters.
export function validText(value, maxLength) {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.trim().length <= maxLength
  );
}
