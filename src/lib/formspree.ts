export const FORMSPREE_ENDPOINT = 'https://formspree.io/f/xoedjpob';

export interface FormspreeResult {
  ok: boolean;
  error?: string;
}

export async function submitToFormspree(
  payload: Record<string, string | number | boolean | undefined>
): Promise<FormspreeResult> {
  try {
    const cleanPayload: Record<string, string | number | boolean> = {};
    for (const [key, value] of Object.entries(payload)) {
      if (value !== undefined && value !== '') {
        cleanPayload[key] = value;
      }
    }

    const response = await fetch(FORMSPREE_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(cleanPayload),
    });

    if (response.ok) {
      return { ok: true };
    }

    const data = await response.json().catch(() => null);
    const errorMessage =
      data?.errors?.map((err: { message?: string }) => err.message).filter(Boolean).join(', ') ||
      data?.error ||
      'Unable to submit form right now. Please try again.';

    return { ok: false, error: errorMessage };
  } catch {
    return {
      ok: false,
      error: 'Network error while sending submission. Please check your connection and try again.',
    };
  }
}
