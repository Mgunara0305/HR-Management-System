/**
 * Stand-in for the `server-only` package under test.
 *
 * The real module throws on import so that a server module cannot be pulled
 * into a client bundle. Under Vitest there is no client bundle, and the modules
 * carrying that marker — the report renderers, the storage service — are among
 * the most worth testing directly.
 */
export {};
