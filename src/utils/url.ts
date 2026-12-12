const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F]/;

/**
 * Allows only absolute http:// or https:// URLs.
 * Returns undefined for empty strings, malformed URLs, or unsafe schemes.
 */
export function sanitizeExternalUrl(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || CONTROL_CHAR_REGEX.test(trimmed)) return undefined;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return undefined;
    }
    return parsed.toString();
  } catch {
    return undefined;
  }
}

/**
 * Allows safe internal paths ("/deals"), anchors ("#top"), mailto links,
 * and absolute http:// or https:// URLs. Blocks protocol-relative "//" URLs
 * and script/data schemes.
 */
export function sanitizeLinkUrl(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || CONTROL_CHAR_REGEX.test(trimmed)) return undefined;

  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
      return undefined;
    }
    return trimmed;
  }

  if (trimmed.startsWith('#')) {
    return trimmed;
  }

  if (trimmed.toLowerCase().startsWith('mailto:')) {
    const recipient = trimmed.slice(7).trim();
    if (!recipient || /\s/.test(recipient) || !recipient.includes('@')) {
      return undefined;
    }
    return `mailto:${recipient}`;
  }

  return sanitizeExternalUrl(trimmed);
}

/**
 * Normalizes a user-submitted external URL by prepending https:// for bare
 * domain names while strictly enforcing http:// or https:// output.
 */
export function normalizeSubmittedUrl(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || CONTROL_CHAR_REGEX.test(trimmed) || /\s/.test(trimmed)) {
    return undefined;
  }

  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return sanitizeExternalUrl(trimmed);
  }

  if (trimmed.startsWith('//') || !trimmed.includes('.')) {
    return undefined;
  }

  return sanitizeExternalUrl(`https://${trimmed}`);
}
