import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";

const AVATAR_BUCKET = "avatars";
const STORAGE_PAGE_SIZE = 100;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function extractScopedAvatarPath(
  avatarUrl: string | null | undefined,
  userId: string
): string | null {
  if (!avatarUrl || typeof avatarUrl !== "string") return null;
  const marker = `/storage/v1/object/public/${AVATAR_BUCKET}/`;
  const idx = avatarUrl.indexOf(marker);
  if (idx === -1) return null;

  const rawPath = avatarUrl.slice(idx + marker.length).split(/[?#]/)[0] ?? "";
  if (!rawPath || /(?:^|\/)\.\.(?:\/|$)|%2e%2e/i.test(rawPath)) return null;

  try {
    const decoded = decodeURIComponent(rawPath);
    if (!decoded.startsWith(`${userId}/`) || decoded.includes("..")) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

async function collectAvatarPaths(
  admin: SupabaseClient,
  prefix: string
): Promise<string[]> {
  const paths: string[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await admin.storage
      .from(AVATAR_BUCKET)
      .list(prefix, {
        limit: STORAGE_PAGE_SIZE,
        offset,
        sortBy: { column: "name", order: "asc" },
      });

    if (error) {
      throw new Error(`Failed to list avatar files: ${error.message}`);
    }

    const entries = data ?? [];
    if (entries.length === 0) break;

    for (const entry of entries) {
      if (!entry.name) continue;
      const fullPath = `${prefix}/${entry.name}`;
      if (entry.id === null) {
        const nested = await collectAvatarPaths(admin, fullPath);
        paths.push(...nested);
      } else {
        paths.push(fullPath);
      }
    }

    if (entries.length < STORAGE_PAGE_SIZE) break;
    offset += STORAGE_PAGE_SIZE;
  }

  return paths;
}

async function removeAllUserAvatars(
  admin: SupabaseClient,
  userId: string,
  avatarUrl: string | null | undefined
): Promise<number> {
  const pathSet = new Set<string>(await collectAvatarPaths(admin, userId));
  const currentPath = extractScopedAvatarPath(avatarUrl, userId);
  if (currentPath) {
    pathSet.add(currentPath);
  }

  const allPaths = Array.from(pathSet);
  for (let i = 0; i < allPaths.length; i += STORAGE_PAGE_SIZE) {
    const batch = allPaths.slice(i, i + STORAGE_PAGE_SIZE);
    const { error } = await admin.storage.from(AVATAR_BUCKET).remove(batch);
    if (error) {
      throw new Error(`Failed to delete avatar files: ${error.message}`);
    }
  }

  return allPaths.length;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse(
        { error: "Missing Supabase service configuration" },
        500
      );
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!token) {
      return jsonResponse({ error: "Authentication required" }, 401);
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const {
      data: { user },
      error: userError,
    } = await admin.auth.getUser(token);

    if (userError || !user) {
      return jsonResponse({ error: "Invalid or expired session" }, 401);
    }

    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("id, role, avatar_url")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) {
      throw profileError;
    }

    if (!profile) {
      return jsonResponse({ error: "User profile not found" }, 404);
    }

    // Trainers must unlink all clients before deleting their account
    if (profile.role === "trainer") {
      const { data: linkedRows, error: relError } = await admin
        .from("trainer_clients")
        .select("status")
        .eq("trainer_id", user.id)
        .neq("status", "ended");

      if (relError) {
        throw relError;
      }

      const activeCount = (linkedRows ?? []).filter(
        (r) => r.status === "active"
      ).length;
      const pausedCount = (linkedRows ?? []).filter(
        (r) => r.status === "paused"
      ).length;
      const linkedCount = activeCount + pausedCount;

      if (linkedCount > 0) {
        return jsonResponse(
          {
            error: "You must unlink all clients before deleting your account.",
            code: "LINKED_CLIENTS_EXIST",
            linked_client_count: linkedCount,
            active_client_count: activeCount,
            paused_client_count: pausedCount,
          },
          409
        );
      }
    }

    // 1. Wipe all avatar files for this user from Supabase Storage via Storage API
    const removedAvatarFiles = await removeAllUserAvatars(
      admin,
      user.id,
      profile.avatar_url
    );

    // 2. Atomically re-check linked clients guard & wipe all public database data
    const { error: purgeError } = await admin.rpc("purge_user_database_data", {
      p_user_id: user.id,
    });

    if (purgeError) {
      if (
        purgeError.code === "P0001" ||
        purgeError.message.toLowerCase().includes("unlink all clients")
      ) {
        return jsonResponse(
          {
            error: "You must unlink all clients before deleting your account.",
            code: "LINKED_CLIENTS_EXIST",
          },
          409
        );
      }
      throw purgeError;
    }

    // 3. Delete the auth user (wipes credentials, sessions, refresh tokens, identities)
    const { error: authDeleteError } = await admin.auth.admin.deleteUser(
      user.id
    );

    if (authDeleteError) {
      throw authDeleteError;
    }

    return jsonResponse({
      deleted: true,
      deleted_user_id: user.id,
      removed_avatar_files: removedAvatarFiles,
    });
  } catch (err) {
    return jsonResponse(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to delete account. Please try again.",
      },
      500
    );
  }
});
