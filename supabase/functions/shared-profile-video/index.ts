import { createClient } from "npm:@supabase/supabase-js@2";
import { createHandler } from "./handler.ts";

const url = Deno.env.get("SUPABASE_URL");
const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
if (!url || !key) throw new Error("Missing Supabase configuration");
const admin = createClient(url, key);

Deno.serve(createHandler({
  async getVideoPath(token) {
    const { data, error } = await admin.rpc("get_shared_profile_video_path", { p_token: token });
    if (error) throw error;
    return data;
  },
  async signVideo(path) {
    const { data, error } = await admin.storage.from("candidate-videos").createSignedUrl(path, 600);
    if (error) throw error;
    if (!data?.signedUrl) throw new Error("Missing signed video URL");
    return data.signedUrl;
  },
}));
