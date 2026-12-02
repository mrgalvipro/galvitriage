// The care document, including inlined adapters, must remain free of marketing tags.
const marketingTransport = /googletagmanager\.com|google-analytics\.com|analytics\.google\.com|clarity\.ms|\b(?:dataLayer|gtag)\b|window\s*\.\s*clarity\b/i;

export function assertTagFreeCare(html) {
  if (marketingTransport.test(html)) {
    throw new Error('Marketing analytics transport detected in the shared GalviCare care document.');
  }
}
