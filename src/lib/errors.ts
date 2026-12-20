/* Reading errors from Firebase (and its test stand-in): each carries a string `code` such as 'permission-denied'. */

/** the code an error carries, '' when it has none */
export const errorCode = (error: unknown): string => {
  const code = (error as {code?: unknown} | null | undefined)?.code;
  return typeof code === 'string' ? code : '';
};

/** A server call given up on after waiting too long (with no connection a Firestore write waits forever). */
export class ServerTimeout extends Error {
  constructor() {
    super('timeout');
    this.name = 'ServerTimeout';
  }
}
export const isTimeout = (error: unknown): boolean => error instanceof ServerTimeout;

// Firestore with no connection, a slow one, and Firebase Auth's network failure
const CONNECTION_ERROR_CODES = ['unavailable', 'deadline-exceeded', 'auth/network-request-failed'];
/** the connection failed, not the request: the same call may work later */
export const isConnectionError = (error: unknown): boolean =>
  isTimeout(error) || CONNECTION_ERROR_CODES.includes(errorCode(error));

/** For background work no screen waits on: a connection failure is tried again later anyway; anything else is a
    bug or a refusal worth seeing in the console. */
export function reportUnlessConnectionError(whatFailed: string, error: unknown) {
  if (!isConnectionError(error)) console.error(whatFailed, error);
}
