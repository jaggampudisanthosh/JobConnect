const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(value) {
  if (!value || !value.trim()) return 'Email address is required.';
  if (!EMAIL_REGEX.test(value.trim())) return 'Enter a valid email address.';
  return '';
}

export function validatePassword(value, { minLength = 8 } = {}) {
  if (!value) return 'Password is required.';
  if (value.length < minLength) return `Password must be at least ${minLength} characters.`;
  if (!/[A-Z]/.test(value) || !/[a-z]/.test(value) || !/\d/.test(value)) {
    return 'Include uppercase, lowercase, and at least one number.';
  }
  return '';
}

export function validateRequired(value, label) {
  if (!value || !value.trim()) return `${label} is required.`;
  return '';
}

export function validateOptionalUrl(value) {
  if (!value || !value.trim()) return '';
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return 'URL must start with http:// or https://';
    }
    return '';
  } catch {
    return 'Enter a valid URL (e.g. https://company.com).';
  }
}
