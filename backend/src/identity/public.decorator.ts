import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_ROUTE = 'astra:public-route';

/**
 * Marks a controller or handler as intentionally reachable without an ASTRA
 * identity. Every non-public HTTP route is denied by default when the
 * x-astra-user-ueid header is missing.
 *
 * Public routes must be limited to operational probes and documentation.
 */
export const Public = () => SetMetadata(IS_PUBLIC_ROUTE, true);
