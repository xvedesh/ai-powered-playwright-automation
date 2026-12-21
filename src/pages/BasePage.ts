import { expect, test, type Page } from '@playwright/test';

export abstract class BasePage {
  /**
   * Interstitial recovery exists for the live practice site, which sometimes lands on "/" or a
   * google_vignette ad page instead of the requested one. It is a test-integrity risk: the
   * recovery navigates to a fixed page, so a real wrong-page bug can be masked. The offline
   * local-shop lane turns it off (see src/fixtures/local-shop.ts); when it does fire on the live
   * lane, the test gets a `navigation-recovery` annotation so the report shows it.
   */
  private navigationRecovery = true;

  protected constructor(protected readonly page: Page) {}

  /** Turn off interstitial recovery for this page object (one way: there is no re-enable). */
  disableNavigationRecovery(): this {
    this.navigationRecovery = false;
    return this;
  }

  protected async gotoPath(pathname: string): Promise<void> {
    await this.page.goto(pathname, { waitUntil: 'domcontentloaded' });
  }

  protected isGoogleVignetteUrl(url: string): boolean {
    return url.includes('google_vignette');
  }

  protected async recoverFromVignetteIfNeeded(recoveryPath: string): Promise<boolean> {
    const currentUrl = this.page.url();
    const currentPath = new URL(currentUrl).pathname;
    const appearsInterstitial = this.isGoogleVignetteUrl(currentUrl) || currentPath === '/';

    if (!appearsInterstitial || !this.navigationRecovery) {
      return false;
    }

    const description = `${this.constructor.name}: landed on ${currentPath}${this.isGoogleVignetteUrl(currentUrl) ? ' (google_vignette)' : ''}; navigated to ${recoveryPath}`;
    try {
      test.info().annotations.push({ type: 'navigation-recovery', description });
    } catch {
      // Not inside a running test (e.g. a helper script): nothing to annotate.
    }
    console.warn(`[navigation-recovery] ${description}`);
    await this.gotoPath(recoveryPath);
    return true;
  }

  protected async expectPath(pathPattern: RegExp, recoveryPath?: string): Promise<void> {
    try {
      await expect
        .poll(
          () => new URL(this.page.url()).pathname,
          { message: `Expected the browser to reach a URL matching ${pathPattern}.`, timeout: 8000 }
        )
        .toMatch(pathPattern);
    } catch (error) {
      if (!recoveryPath || !(await this.recoverFromVignetteIfNeeded(recoveryPath))) {
        throw error;
      }

      await expect
        .poll(
          () => new URL(this.page.url()).pathname,
          { message: `Expected the browser to recover to a URL matching ${pathPattern}.`, timeout: 10000 }
        )
        .toMatch(pathPattern);
    }
  }

  protected async scrollToBottom(): Promise<void> {
    await this.page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  }

  protected async scrollToTop(): Promise<void> {
    await this.page.evaluate(() => window.scrollTo(0, 0));
  }
}
