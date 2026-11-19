export interface AstraWebRuntimeConfig {
  apiBaseUrl: string;
  userUeid: string;
  sessionToken: string;
}

declare global {
  interface Window {
    __ASTRA_RUNTIME_CONFIG__?: Partial<AstraWebRuntimeConfig>;
  }
}

const defaultApiBaseUrl = 'http://localhost:3000/api/v1';

function trimTrailingSlashes(value: string): string {
  return value.replace(/\/+$/, '');
}

/**
 * Read runtime settings injected before Angular bootstraps. Keeping the actor
 * outside the compiled bundle lets each local environment use only identities
 * provisioned for it, rather than sharing a hard-coded development UEID.
 *
 * When a bearer session token is present it takes precedence over the
 * development header. The token is stored in localStorage by the sign-in
 * flow; it is never compiled into the bundle or written to logs.
 */
export function getAstraWebRuntimeConfig(): AstraWebRuntimeConfig {
  const configured = window.__ASTRA_RUNTIME_CONFIG__ ?? {};
  const storedIdentity = window.localStorage.getItem('astra.userUeid') ?? '';
  const storedSessionToken =
    window.localStorage.getItem('astra.sessionToken') ?? '';
  const apiBaseUrl = configured.apiBaseUrl?.trim() || defaultApiBaseUrl;
  const userUeid = configured.userUeid?.trim() || storedIdentity.trim();
  const sessionToken =
    configured.sessionToken?.trim() || storedSessionToken.trim();

  return {
    apiBaseUrl: trimTrailingSlashes(apiBaseUrl),
    userUeid,
    sessionToken,
  };
}
