// Checks Paystack's x-paystack-signature: HMAC-SHA512 of the raw request body,
// keyed with the secret key, as lowercase hex. Uses Web Crypto so it runs in
// Node and in Cloudflare Workers.
export async function isValidSignature(rawBody, signatureHex, secretKey) {
  if (typeof rawBody !== 'string' || !signatureHex || !secretKey) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secretKey),
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign']
  );
  const mac = await crypto.subtle.sign('HMAC', key, enc.encode(rawBody));
  const expected = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return constantTimeEqual(expected, String(signatureHex).toLowerCase());
}

export function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
