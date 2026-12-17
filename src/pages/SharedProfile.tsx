import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { z } from "zod";
import { Logo } from "@/components/Logo";
import { supabase } from "@/integrations/supabase/client";
import { Avatar } from "@/lungisa/components/Avatar";
import { CandidateExtras } from "@/lungisa/components/CandidateExtras";
import { ExperienceBadge } from "@/lungisa/components/ExperienceBadge";
import { InterviewNextSteps } from "@/lungisa/components/InterviewNextSteps";
import { SourceLabel } from "@/lungisa/components/SourceLabel";
import { SHARE_EMAIL, SHARE_WHATSAPP_NUMBER } from "@/lungisa/lib/shareContact";

const responseSchema = z.object({
  status: z.literal("available"),
  expires_at: z.string().datetime({ offset: true }),
  label: z.string().nullable(),
  profile: z.object({
    first_name: z.string().min(1),
    location: z.string().nullable(),
    experience_level: z.enum(["freshly_trained", "experienced"]).nullable(),
    strengths_summary: z.string().nullable(),
    trained_on: z.string().nullable(),
    work_history: z.string().nullable(),
    proud_of: z.string().nullable(),
    training_partner: z.string().nullable(),
  }),
});

type Share = z.infer<typeof responseSchema>;
const videoResponseSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("unavailable") }),
  z.object({ status: z.literal("available"), video_url: z.string().url().nullable() }),
]);
type State = { kind: "loading" | "unavailable" | "error" } | { kind: "ready"; share: Share; videoUrl: string | null };

export default function SharedProfile() {
  const { token } = useParams();
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let active = true;
    setState({ kind: "loading" });
    const load = async () => {
      if (!token) {
        setState({ kind: "unavailable" });
        return;
      }
      const { data, error } = await supabase.rpc("get_shared_profile", { p_token: token });
      if (!active) return;
      if (error) {
        console.error("Could not load shared profile", error.message);
        setState({ kind: "error" });
      } else if (data === null || (typeof data === "object" && !Array.isArray(data) && data.status === "unavailable")) {
        setState({ kind: "unavailable" });
      } else {
        const result = responseSchema.safeParse(data);
        if (!result.success) {
          console.error("Invalid shared profile response");
          setState({ kind: "error" });
        } else {
          let videoUrl: string | null = null;
          try {
            const video = await supabase.functions.invoke("shared-profile-video", { body: { token } });
            if (!active) return;
            if (video.error) throw video.error;
            const parsed = videoResponseSchema.safeParse(video.data);
            if (!parsed.success) throw new Error("Invalid shared video response");
            if (parsed.data.status === "unavailable") {
              setState({ kind: "unavailable" });
              return;
            }
            videoUrl = parsed.data.video_url;
          } catch (videoError) {
            console.error("Could not load shared profile video", videoError);
          }
          if (active) setState({ kind: "ready", share: result.data, videoUrl });
        }
      }
    };
    void load();
    return () => { active = false; };
  }, [token]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto max-w-6xl px-5 py-6">
          <Logo className="h-[22px] w-auto" />
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-8">
        {state.kind === "loading" && <p>Loading profile...</p>}
        {state.kind === "error" && (
          <p>We could not load this profile right now. Please try again or email <a className="underline" href={`mailto:${SHARE_EMAIL}`}>Neil at Lungisa</a>.</p>
        )}
        {state.kind === "unavailable" && (
          <p>This link is no longer available. Please contact <a className="underline" href={`mailto:${SHARE_EMAIL}`}>Neil at Lungisa</a>.</p>
        )}
        {state.kind === "ready" && <Profile share={state.share} videoUrl={state.videoUrl} />}
      </main>
    </div>
  );
}

function Profile({ share, videoUrl }: { share: Share; videoUrl: string | null }) {
  const { profile, label, expires_at } = share;
  const message = `Hi Neil, I'd like to interview ${profile.first_name}${label ? ` (shared with ${label})` : ""}.`;
  const whatsappUrl = `https://wa.me/${SHARE_WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
  const expiry = new Intl.DateTimeFormat("en-ZA", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Johannesburg" }).format(new Date(expires_at));

  return (
    <div className="space-y-8">
      <div className="space-y-1 text-sm text-muted-foreground">
        <p>Shared privately. This link is available until {expiry}.</p>
        {label && <p>Shared with {label}</p>}
      </div>
      <header className="space-y-1.5">
        <div className="flex items-center gap-3">
          <Avatar name={profile.first_name} size={48} />
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h1 className="break-words font-serif text-[28px] tracking-[-0.01em] sm:text-[32px]">{profile.first_name}</h1>
            <ExperienceBadge level={profile.experience_level} />
          </div>
        </div>
        <p className="pl-[60px] text-sm text-muted-foreground">{profile.location ?? "Location not provided"}</p>
      </header>
      {videoUrl && (
        <div className="max-w-sm overflow-hidden rounded-2xl bg-black">
          <video aria-label={`${profile.first_name}'s introduction video`} className="h-auto max-h-[60vh] w-full object-contain" controls playsInline preload="metadata" src={videoUrl} />
        </div>
      )}
      <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
        <div className="space-y-8">
          {profile.strengths_summary?.trim() && (
            <section>
              <SourceLabel>Their trainer saw</SourceLabel>
              <p className="mt-2 break-words text-[15px] leading-7">{profile.strengths_summary}</p>
              {profile.training_partner && <p className="mt-2 text-sm text-muted-foreground">Based on {profile.training_partner}'s trainer assessment</p>}
            </section>
          )}
          <CandidateExtras candidate={profile} fields={["trained_on"]} />
          <CandidateExtras candidate={profile} fields={["work_history", "proud_of"]} sourceLabel="They told us" />
        </div>
        <aside className="self-start space-y-3 rounded-2xl border border-border bg-card p-5">
          <a className="inline-flex w-full items-center justify-center bg-primary px-4 py-3 text-center text-sm font-medium text-primary-foreground hover:bg-primary-hover hover:text-secondary" href={whatsappUrl} rel="noreferrer">
            I'd like to interview {profile.first_name}
          </a>
          <InterviewNextSteps />
          <p className="text-center text-sm"><a className="underline" href={`mailto:${SHARE_EMAIL}?subject=${encodeURIComponent(`Interview ${profile.first_name}`)}&body=${encodeURIComponent(message)}`}>or email</a></p>
        </aside>
      </div>
    </div>
  );
}
