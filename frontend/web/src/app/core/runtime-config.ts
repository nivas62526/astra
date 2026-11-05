export interface AstraWebRuntimeConfig {
  apiBaseUrl: string;
  userUeid: string;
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
 */
export function getAstraWebRuntimeConfig(): AstraWebRuntimeConfig {
  const configured = window.__ASTRA_RUNTIME_CONFIG__ ?? {};
  const storedIdentity = window.localStorage.getItem('astra.userUeid') ?? '';
  const apiBaseUrl = configured.apiBaseUrl?.trim() || defaultApiBaseUrl;
  const userUeid = configured.userUeid?.trim() || storedIdentity.trim();

  return {
    apiBaseUrl: trimTrailingSlashes(apiBaseUrl),
    userUeid,
  };
}
