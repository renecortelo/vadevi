/**
 * The API's version, as `package.json` gives it: what `/openapi.json` and the
 * generated contract say, and what `/health` answers when the deployment sets
 * no `APP_VERSION`. Both said 0.1.0 at 0.5.0 (P32, R-15); a test keeps this
 * the same as `apps/api/package.json`.
 */
export const apiVersion = "0.5.0";
