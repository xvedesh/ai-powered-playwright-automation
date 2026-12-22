import { APIRequestContext, APIResponse, expect } from '@playwright/test';

type RequestOptions = {
  data?: Record<string, string | number | boolean>;
  failOnStatusCode?: boolean;
};

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export type SendOptions = {
  json?: unknown;
  form?: Record<string, string | number | boolean>;
};

/** Raw response used by contract/negative tests that must inspect non-2xx outcomes. */
export type RawApiResponse<TBody = unknown> = {
  status: number;
  headers: Record<string, string>;
  body: TBody;
};

export class ApiClient {
  constructor(private readonly request: APIRequestContext) {}

  /**
   * Send a request without asserting success. Returns status, headers and the parsed
   * JSON body (or the raw text when the body is not JSON).
   */
  async send<TBody = unknown>(method: HttpMethod, url: string, options: SendOptions = {}): Promise<RawApiResponse<TBody>> {
    const response = await this.request.fetch(url, {
      method,
      data: options.json,
      form: options.form,
      failOnStatusCode: false
    });
    const text = await response.text();
    let body: unknown = text;
    try {
      body = text ? JSON.parse(text) : undefined;
    } catch {
      body = text;
    }
    return { status: response.status(), headers: response.headers(), body: body as TBody };
  }

  async get<TResponse>(url: string, options?: RequestOptions): Promise<TResponse> {
    const response = await this.request.get(url, {
      failOnStatusCode: options?.failOnStatusCode ?? false
    });

    await this.assertSuccessful(response, url);

    return (await response.json()) as TResponse;
  }

  async post<TResponse>(url: string, options?: RequestOptions): Promise<TResponse> {
    const response = await this.request.post(url, {
      form: options?.data,
      failOnStatusCode: options?.failOnStatusCode ?? false
    });

    await this.assertSuccessful(response, url);

    return (await response.json()) as TResponse;
  }

  private async assertSuccessful(response: APIResponse, url: string): Promise<void> {
    expect.soft(response.ok(), `Expected successful API response from ${url}`).toBeTruthy();

    if (!response.ok()) {
      const responseText = await response.text();
      throw new Error(`API request failed for ${url}: ${response.status()} ${response.statusText()} - ${responseText}`);
    }
  }
}
