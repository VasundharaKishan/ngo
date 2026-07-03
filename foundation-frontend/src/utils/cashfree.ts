/**
 * Cashfree browser SDK (v3) loader.
 *
 * Cashfree does not publish a browser package on npm — the supported
 * integration is their CDN script, which exposes `window.Cashfree`.
 * This module injects the script on first use and returns a ready
 * checkout instance. See https://docs.cashfree.com/docs/pg/checkout/js
 */

export interface CashfreeInstance {
  checkout: (options: {
    paymentSessionId: string;
    redirectTarget?: '_self' | '_blank' | '_modal';
  }) => Promise<unknown>;
}

type CashfreeFactory = (config: { mode: 'sandbox' | 'production' }) => CashfreeInstance;

declare global {
  interface Window {
    Cashfree?: CashfreeFactory;
  }
}

const SDK_URL = 'https://sdk.cashfree.com/js/v3/cashfree.js';

let sdkPromise: Promise<CashfreeFactory> | null = null;

function loadSdk(): Promise<CashfreeFactory> {
  if (window.Cashfree) return Promise.resolve(window.Cashfree);
  if (sdkPromise) return sdkPromise;

  sdkPromise = new Promise<CashfreeFactory>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SDK_URL;
    script.async = true;
    script.onload = () => {
      if (window.Cashfree) {
        resolve(window.Cashfree);
      } else {
        reject(new Error('Cashfree SDK loaded but window.Cashfree is missing'));
      }
    };
    script.onerror = () => {
      sdkPromise = null; // allow a retry on the next attempt
      reject(new Error('Failed to load the Cashfree SDK'));
    };
    document.head.appendChild(script);
  });

  return sdkPromise;
}

/**
 * Open the Cashfree hosted checkout for the given payment session.
 * Navigates away from the page on success (redirectTarget: '_self').
 */
export async function openCashfreeCheckout(
  paymentSessionId: string,
  mode: string | null | undefined
): Promise<void> {
  const factory = await loadSdk();
  const cashfree = factory({ mode: mode === 'production' ? 'production' : 'sandbox' });
  await cashfree.checkout({ paymentSessionId, redirectTarget: '_self' });
}
