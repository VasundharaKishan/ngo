import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { CashfreeInstance } from './cashfree';

const SDK_URL = 'https://sdk.cashfree.com/js/v3/cashfree.js';

type Factory = (config: { mode: 'sandbox' | 'production' }) => CashfreeInstance;

function getInjectedScripts(): HTMLScriptElement[] {
  return Array.from(document.querySelectorAll<HTMLScriptElement>(`script[src="${SDK_URL}"]`));
}

function makeFactory(checkout = vi.fn().mockResolvedValue(undefined)) {
  const factory = vi.fn((_config: { mode: 'sandbox' | 'production' }) => ({ checkout }));
  return { factory: factory as unknown as Factory, factoryMock: factory, checkout };
}

async function importModule() {
  return await import('./cashfree');
}

describe('openCashfreeCheckout', () => {
  beforeEach(() => {
    // Reset the module-level sdkPromise cache and the injected global.
    vi.resetModules();
    delete (window as { Cashfree?: unknown }).Cashfree;
    getInjectedScripts().forEach((s) => s.remove());
  });

  it('injects the CDN script once and calls checkout with the session id (sandbox default)', async () => {
    const { openCashfreeCheckout } = await importModule();

    const pending = openCashfreeCheckout('session_abc', null);

    const scripts = getInjectedScripts();
    expect(scripts).toHaveLength(1);
    expect(scripts[0].async).toBe(true);

    const { factory, factoryMock, checkout } = makeFactory();
    window.Cashfree = factory;
    scripts[0].onload?.(new Event('load'));

    await pending;

    expect(factoryMock).toHaveBeenCalledWith({ mode: 'sandbox' });
    expect(checkout).toHaveBeenCalledWith({
      paymentSessionId: 'session_abc',
      redirectTarget: '_self',
    });
  });

  it('maps mode "production" to the production SDK config', async () => {
    const { openCashfreeCheckout } = await importModule();
    const { factory, factoryMock, checkout } = makeFactory();
    window.Cashfree = factory;

    await openCashfreeCheckout('session_prod', 'production');

    // SDK already present on window — no script injection needed.
    expect(getInjectedScripts()).toHaveLength(0);
    expect(factoryMock).toHaveBeenCalledWith({ mode: 'production' });
    expect(checkout).toHaveBeenCalledWith({
      paymentSessionId: 'session_prod',
      redirectTarget: '_self',
    });
  });

  it('treats unknown modes as sandbox', async () => {
    const { openCashfreeCheckout } = await importModule();
    const { factory, factoryMock } = makeFactory();
    window.Cashfree = factory;

    await openCashfreeCheckout('session_x', 'staging');
    await openCashfreeCheckout('session_y', undefined);

    expect(factoryMock).toHaveBeenNthCalledWith(1, { mode: 'sandbox' });
    expect(factoryMock).toHaveBeenNthCalledWith(2, { mode: 'sandbox' });
  });

  it('reuses the loaded SDK on a second call instead of injecting again', async () => {
    const { openCashfreeCheckout } = await importModule();

    const first = openCashfreeCheckout('session_1', null);
    const { factory, factoryMock } = makeFactory();
    window.Cashfree = factory;
    getInjectedScripts()[0].onload?.(new Event('load'));
    await first;

    await openCashfreeCheckout('session_2', null);

    expect(getInjectedScripts()).toHaveLength(1);
    expect(factoryMock).toHaveBeenCalledTimes(2);
  });

  it('shares one in-flight script load between concurrent calls', async () => {
    const { openCashfreeCheckout } = await importModule();

    const p1 = openCashfreeCheckout('session_1', null);
    const p2 = openCashfreeCheckout('session_2', null);

    const scripts = getInjectedScripts();
    expect(scripts).toHaveLength(1);

    const { factory, checkout } = makeFactory();
    window.Cashfree = factory;
    scripts[0].onload?.(new Event('load'));

    await Promise.all([p1, p2]);
    expect(checkout).toHaveBeenCalledTimes(2);
  });

  it('rejects when the script fails to load, and allows a retry afterwards', async () => {
    const { openCashfreeCheckout } = await importModule();

    const failing = openCashfreeCheckout('session_1', null);
    const firstScript = getInjectedScripts()[0];
    firstScript.onerror?.(new Event('error'));

    await expect(failing).rejects.toThrow('Failed to load the Cashfree SDK');

    // onerror clears the cached promise, so the next call injects a fresh script.
    const retry = openCashfreeCheckout('session_2', null);
    const scripts = getInjectedScripts();
    expect(scripts).toHaveLength(2);

    const { factory, checkout } = makeFactory();
    window.Cashfree = factory;
    scripts[1].onload?.(new Event('load'));
    await retry;
    expect(checkout).toHaveBeenCalledWith(
      expect.objectContaining({ paymentSessionId: 'session_2' })
    );
  });

  it('rejects when the script loads but window.Cashfree is missing', async () => {
    const { openCashfreeCheckout } = await importModule();

    const pending = openCashfreeCheckout('session_1', null);
    // Fire onload WITHOUT setting window.Cashfree.
    getInjectedScripts()[0].onload?.(new Event('load'));

    await expect(pending).rejects.toThrow(
      'Cashfree SDK loaded but window.Cashfree is missing'
    );
  });

  it('propagates checkout failures from the SDK', async () => {
    const { openCashfreeCheckout } = await importModule();
    const checkout = vi.fn().mockRejectedValue(new Error('payment window blocked'));
    const { factory } = makeFactory(checkout);
    window.Cashfree = factory;

    await expect(openCashfreeCheckout('session_1', null)).rejects.toThrow(
      'payment window blocked'
    );
  });
});
