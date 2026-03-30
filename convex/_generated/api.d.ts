/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as auth from "../auth.js";
import type * as authActions from "../authActions.js";
import type * as crons from "../crons.js";
import type * as github from "../github.js";
import type * as githubActions from "../githubActions.js";
import type * as http from "../http.js";
import type * as lib_withSession from "../lib/withSession.js";
import type * as notifications from "../notifications.js";
import type * as queries from "../queries.js";
import type * as setup from "../setup.js";
import type * as sync from "../sync.js";
import type * as vercel from "../vercel.js";
import type * as vercelActions from "../vercelActions.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  auth: typeof auth;
  authActions: typeof authActions;
  crons: typeof crons;
  github: typeof github;
  githubActions: typeof githubActions;
  http: typeof http;
  "lib/withSession": typeof lib_withSession;
  notifications: typeof notifications;
  queries: typeof queries;
  setup: typeof setup;
  sync: typeof sync;
  vercel: typeof vercel;
  vercelActions: typeof vercelActions;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
