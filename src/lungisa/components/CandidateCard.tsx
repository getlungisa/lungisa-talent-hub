import { useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Avatar } from "./Avatar";
import { RatingDots } from "./RatingDots";
import { PartnerBadge } from "./PartnerBadge";
import { CandidateExtras } from "./CandidateExtras";
import { CandidateVideo } from "./CandidateVideo";
import { SourceLabel } from "./SourceLabel";
import { ExperienceBadge } from "./ExperienceBadge";
import { toggleCandidateShortlist } from "../lib/dashboard";
import { Check, Heart, Video } from "lucide-react";
import type { Candidate as MockCandidate } from "../data";
import type { Candidate as SupabaseCandidate } from "../lib/dashboard";

type Candidate = MockCandidate | SupabaseCandidate;

const shortlistConflictTitle = "Candidate no longer available";
const shortlistConflictDescription =
  "The candidate is no longer available and was not added to your shortlist.";
const shortlistErrorTitle = "Couldn't update shortlist";
const shortlistErrorDescription = "Please try again.";

export function CandidateCard({
  candidate,
  isShortlisted,
  isRequested,
  onShortlistChanged,
  onInterviewRequested,
  onOpen,
}: {
  candidate: Candidate;
  isShortlisted: boolean;
  isRequested: boolean;
  onShortlistChanged: (candidateId: string, shortlisted: boolean) => void;
  onInterviewRequested: (candidateId: string) => Promise<boolean>;
  onOpen: (id: string) => void;
}) {
  const { user } = useAuth();
  const shortlistRequestInFlight = useRef(false);
  const cardRef = useRef<HTMLElement>(null);
  const [isUpdatingShortlist, setIsUpdatingShortlist] = useState(false);
  const [hasClampedText, setHasClampedText] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [triggerFocused, setTriggerFocused] = useState(false);

  const isSaved = isShortlisted;
  const name = "firstName" in candidate ? candidate.firstName : candidate.name;
  const summary =
    "role" in candidate
      ? candidate.role
      : (candidate.location ?? "Location not provided");
  const cardSummary = "role" in candidate ? candidate.role : candidate.location?.trim() ? candidate.location : "";
  const strengthsSummary =
    "strengths_summary" in candidate &&
    typeof candidate.strengths_summary === "string"
      ? candidate.strengths_summary.trim()
      : "";
  const attributes = "attributes" in candidate ? candidate.attributes : [];
  const partnerName =
    "training_partner" in candidate
      ? (candidate.training_partner?.name?.trim() ?? "")
      : "";
  const referenceNote = "reference_note" in candidate ? candidate.reference_note?.trim() ?? "" : "";
  const videoPath = "video_path" in candidate ? candidate.video_path ?? "" : "";
  const hasHiddenExtras = ("trained_on" in candidate && !!candidate.trained_on?.trim())
    || ("proud_of" in candidate && !!candidate.proud_of?.trim());

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;

    const texts = Array.from(card.querySelectorAll<HTMLElement>("[data-clamped-profile-text]"));
    let active = true;
    const measure = () => {
      if (active) setHasClampedText(texts.some((text) => text.scrollHeight > text.clientHeight));
    };
    measure();

    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(card);
    texts.forEach((text) => observer?.observe(text));
    window.addEventListener("resize", measure);
    document.fonts?.addEventListener("loadingdone", measure);
    void document.fonts?.ready.then(measure);
    return () => {
      active = false;
      observer?.disconnect();
      window.removeEventListener("resize", measure);
      document.fonts?.removeEventListener("loadingdone", measure);
    };
  }, [candidate]);

  const handleShortlistClick = async (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();

    if (shortlistRequestInFlight.current) {
      return;
    }

    if (!user) {
      toast.error(shortlistErrorTitle, {
        description: shortlistErrorDescription,
      });
      return;
    }

    shortlistRequestInFlight.current = true;
    setIsUpdatingShortlist(true);

    try {
      const nextShortlisted = await toggleCandidateShortlist(
        user,
        candidate.id,
        isSaved,
      );

      onShortlistChanged(candidate.id, nextShortlisted);
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === "candidate_already_claimed"
      ) {
        toast.error(shortlistConflictTitle, {
          description: shortlistConflictDescription,
        });
      } else {
        toast.error(shortlistErrorTitle, {
          description: shortlistErrorDescription,
        });
      }
    } finally {
      shortlistRequestInFlight.current = false;
      setIsUpdatingShortlist(false);
    }
  };

  const actions = (reserveNoticeSpace = false, showShortlist = true) => (
    <div>
      <button
        onClick={async (event) => {
          event.stopPropagation();
          if (!isRequested) {
            await onInterviewRequested(candidate.id);
          }
        }}
        disabled={isRequested}
        className={`mt-5 inline-flex w-full items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium transition ${
          isRequested
            ? "bg-primary-tint text-foreground"
            : "border border-input bg-transparent text-foreground hover:bg-primary-tint"
        }`}
      >
        {isRequested ? (
          <>
            <Check className="h-4 w-4" strokeWidth={3} />
            Interview requested
          </>
        ) : (
          "Request interview"
        )}
      </button>

      {(isRequested || reserveNoticeSpace) && (
        <p aria-hidden={!isRequested} className={`mt-2 text-center text-xs text-muted-foreground ${isRequested ? "" : "invisible"}`}>
          We'll be in touch within 24 hours.
        </p>
      )}

      {showShortlist && <div className="mt-3 flex justify-center">
        <button
          onClick={handleShortlistClick}
          disabled={isUpdatingShortlist}
          aria-label={isSaved ? "Remove from shortlist" : "Save to shortlist"}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs transition hover:opacity-70 ${
            isSaved ? "text-foreground" : "text-muted-foreground"
          }`}
        >
          <Heart
            className="h-4 w-4"
            strokeWidth={2}
            fill={isSaved ? "currentColor" : "none"}
          />
          {isSaved ? "Saved to shortlist" : "Save to shortlist"}
        </button>
      </div>}
    </div>
  );

  return (
    <Dialog open={profileOpen} onOpenChange={setProfileOpen}>
    <article
      ref={cardRef}
      onClick={() => onOpen(candidate.id)}
      aria-label={cardSummary ? `${name} — ${cardSummary}` : name}
      className="group flex h-full min-w-0 cursor-pointer flex-col rounded-2xl border border-border bg-card p-5 transition hover:border-primary"
    >
      <div className="flex w-full min-w-0 items-start gap-3">
        <Avatar name={name} />

        <div className="min-w-0 flex-1">
          <h3 className="break-words font-display text-xl leading-tight text-foreground">
            {name}
          </h3>
          {cardSummary && <p className="text-sm text-muted-foreground">{cardSummary}</p>}

          {"experience_level" in candidate && candidate.experience_level && (
            <div className="mt-1.5">
              <ExperienceBadge level={candidate.experience_level} />
            </div>
          )}
          {partnerName && (
            <div className="mt-1.5">
              <PartnerBadge partner={partnerName} />
            </div>
          )}
          {videoPath && (
            <span className="mt-1.5 inline-flex items-center gap-1 text-xs text-muted-foreground">
              <Video aria-hidden="true" className="h-4 w-4" />
              Video
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={handleShortlistClick}
          disabled={isUpdatingShortlist}
          aria-label={isSaved ? "Remove from shortlist" : "Save to shortlist"}
          aria-pressed={isSaved}
          className={`inline-flex shrink-0 items-center justify-center p-2 transition hover:opacity-70 ${
            isSaved ? "text-foreground" : "text-muted-foreground"
          }`}
        >
          <Heart aria-hidden="true" className="h-4 w-4" strokeWidth={2} fill={isSaved ? "currentColor" : "none"} />
        </button>
      </div>

      {attributes.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {attributes.map((attribute) => (
            <span
              key={attribute.label}
              className="rounded-full border border-border bg-background px-2.5 py-1 text-xs text-muted-foreground"
            >
              {attribute.label}
            </span>
          ))}
        </div>
      )}

      {strengthsSummary && (
        <p data-clamped-profile-text="" className="demo-blur mt-4 line-clamp-2 break-words text-sm leading-6 text-muted-foreground">
          {strengthsSummary}
        </p>
      )}

      <CandidateExtras candidate={candidate} className="mt-4" fields={["work_history"]} clamp />

      {"rating" in candidate && (
        <div className="mt-4">
          <RatingDots value={candidate.rating} />
        </div>
      )}

      <div className="mt-auto pt-4">
        {(hasClampedText || hasHiddenExtras || referenceNote || videoPath || profileOpen || triggerFocused) ? (
          <DialogTrigger asChild>
            <button
              type="button"
              onClick={(event) => event.stopPropagation()}
              onFocus={() => setTriggerFocused(true)}
              onBlur={() => setTriggerFocused(false)}
              className="block text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              Read full profile
            </button>
          </DialogTrigger>
        ) : (
          <button type="button" disabled aria-hidden="true" className="invisible block text-sm font-medium">
            Read full profile
          </button>
        )}
        {actions(true, false)}
      </div>
    </article>
    <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-lg">
      <DialogHeader className="pr-6">
        <DialogTitle className="font-display text-xl">{name}</DialogTitle>
        <DialogDescription>{summary}</DialogDescription>
      </DialogHeader>
      <div className="min-w-0 space-y-5">
        {strengthsSummary && (
          <div>
            <h2 className="font-display text-xl text-foreground">What stood out</h2>
            <p className="demo-blur mt-2 break-words text-[15px] leading-7 text-foreground">{strengthsSummary}</p>
          </div>
        )}
        <CandidateExtras candidate={candidate} />
        {referenceNote && (
          <div className="space-y-2">
            <SourceLabel>Their reference said</SourceLabel>
            <p className="demo-blur break-words text-sm text-foreground">{referenceNote}</p>
          </div>
        )}
        {videoPath && <CandidateVideo candidate={{ video_path: videoPath }} />}
        {actions()}
      </div>
    </DialogContent>
    </Dialog>
  );
}
