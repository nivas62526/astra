export type AuthorizationAction =
  'READ' | 'WRITE' | 'EXECUTE' | 'AUTOMATE' | 'TRADE' | 'ADMIN';

export interface RequiredPermission {
  resource: string;
  action: AuthorizationAction;
}

export interface AuthenticatedIdentity {
  ueid: string;
  username: string;
  displayName: string;
  permissions: string[];
}
