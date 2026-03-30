"use node";

import { v } from "convex/values";
import { action } from "./_generated/server";
import { internal } from "./_generated/api";
import { Octokit } from "@octokit/rest";
import { Vercel } from "@vercel/sdk";
import { authenticatedAction } from "./lib/withSession";

/**
 * Starts the GitHub OAuth device flow.
 * Returns the user code, verification URI, device code, and polling interval.
 */
export const startDeviceFlow = action({
  args: {},
  handler: async () => {
    const clientId = process.env.GITHUB_CLIENT_ID;
    if (!clientId) {
      throw new Error("GITHUB_CLIENT_ID env var is not set");
    }

    const response = await fetch("https://github.com/login/device/code", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: clientId,
        scope: "repo read:org notifications",
      }),
    });

    if (!response.ok) {
      throw new Error(
        `GitHub device code request failed: ${response.status} ${response.statusText}`,
      );
    }

    const data = await response.json();
    return {
      userCode: data.user_code as string,
      verificationUri: data.verification_uri as string,
      deviceCode: data.device_code as string,
      interval: data.interval as number,
    };
  },
});

/**
 * Polls the GitHub OAuth device flow for a token.
 * Returns { status: "pending" } or { status: "slow_down" } while waiting,
 * or { status: "success", sessionToken } on completion.
 */
export const pollDeviceFlow = action({
  args: { deviceCode: v.string() },
  handler: async (ctx, { deviceCode }) => {
    const clientId = process.env.GITHUB_CLIENT_ID;
    if (!clientId) {
      throw new Error("GITHUB_CLIENT_ID env var is not set");
    }

    // Poll for access token (OAuth endpoint, not REST API)
    const tokenResponse = await fetch(
      "https://github.com/login/oauth/access_token",
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          client_id: clientId,
          device_code: deviceCode,
          grant_type: "urn:ietf:params:oauth:grant-type:device_code",
        }),
      },
    );

    if (!tokenResponse.ok) {
      throw new Error(
        `GitHub token poll failed: ${tokenResponse.status} ${tokenResponse.statusText}`,
      );
    }

    const tokenData = await tokenResponse.json();

    if (tokenData.error === "authorization_pending") {
      return { status: "pending" as const };
    }
    if (tokenData.error === "slow_down") {
      return { status: "slow_down" as const };
    }
    if (tokenData.error) {
      throw new Error(`GitHub OAuth error: ${tokenData.error}`);
    }

    const accessToken = tokenData.access_token as string;

    // Fetch GitHub user profile using Octokit
    const octokit = new Octokit({ auth: accessToken });
    const { data: user } = await octokit.users.getAuthenticated();

    // Upsert user, store token, create session
    const { sessionToken } = await ctx.runMutation(
      internal.auth.upsertUserAndCreateSession,
      {
        githubLogin: user.login,
        name: user.name ?? user.login,
        avatarUrl: user.avatar_url,
        accessToken,
        scopes: "repo read:org notifications",
      },
    );

    return { status: "success" as const, sessionToken };
  },
});

/**
 * Connects a Vercel account by validating the provided token.
 * Fetches the user profile and project list, stores the token,
 * and returns the list of projects.
 */
export const connectVercel = authenticatedAction({
  args: { vercelToken: v.string() },
  handler: async (ctx, { userId, vercelToken }) => {
    const vercel = new Vercel({ bearerToken: vercelToken });

    // Validate token by fetching user profile
    const userData = await vercel.user.getAuthUser();
    if (!userData) {
      throw new Error("Vercel token validation failed — check your token");
    }
    const vercelUsername = userData.user.username;
    const teamId = userData.user.defaultTeamId ?? undefined;

    // Store the Vercel account
    await ctx.runMutation(internal.auth.storeVercelAccount, {
      userId,
      accessToken: vercelToken,
      teamId,
      vercelUsername,
    });

    // Fetch projects
    const projectsData = await vercel.projects.getProjects(
      teamId ? { teamId } : {},
    );

    const projects = (projectsData.projects ?? []).map(
      (p: { id?: string; name?: string }) => ({
        id: p.id,
        name: p.name,
      }),
    );

    return { projects, teamId };
  },
});
