import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { CandidateCard } from "../components/CandidateCard";
import {
  fetchCandidates,
  fetchDashboardShortlisted,
  fetchInterviewRequestedCandidateIds,
  requestCandidateInterview,
  type Candidate,
} from "../lib/dashboard";

export function Browse({
  onOpenCandidate,
}: {
  onOpenCandidate: (id: string) => void;
}) {
  const { user } = useAuth();
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [shortlistedIds, setShortlistedIds] = useState<Set<string>>(
    new Set(),
  );
const [interviewRequestedIds, setInterviewRequestedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const loadCandidates = async () => {
      if (!user) {
        setCandidates([]);
        setShortlistedIds(new Set());
        setInterviewRequestedIds(new Set());
        setLoading(false);
        return;
      }

      setLoading(true);
      setLoadError(false);

      try {
        const [
          candidatesData,
          shortlistedData,
          interviewRequestedData,
        ] = await Promise.all([
          fetchCandidates(),
          fetchDashboardShortlisted(user),
          fetchInterviewRequestedCandidateIds(user),
        ]);

        if (cancelled) return;

        setCandidates(candidatesData);
        setShortlistedIds(
          new Set(shortlistedData.map(({ candidateId }) => candidateId)),
        );
        setInterviewRequestedIds(interviewRequestedData);
      } catch (error) {
        console.error("Failed to load candidates:", error);

        if (cancelled) return;

        setCandidates([]);
        setShortlistedIds(new Set());
        setInterviewRequestedIds(new Set());
        setLoadError(true);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    loadCandidates();

    return () => {
      cancelled = true;
    };
  }, [user]);

  const handleShortlistChanged = (
    candidateId: string,
    shortlisted: boolean,
  ) => {
    setShortlistedIds((current) => {
      const next = new Set(current);

      if (shortlisted) next.add(candidateId);
      else next.delete(candidateId);

      return next;
    });
  };

  const handleInterviewRequested = async (
    candidateId: string,
  ): Promise<boolean> => {
    if (!user) {
      return false;
    }

    const saved = await requestCandidateInterview(user, candidateId);

    if (!saved) {
      return false;
    }

    setInterviewRequestedIds((current) => {
      const next = new Set(current);
      next.add(candidateId);
      return next;
    });

    return true;
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-[28px] tracking-[-0.01em] text-foreground text-balance sm:text-[32px]">
          Candidates
        </h1>
        <p className="mt-2 max-w-xl text-muted-foreground">
          These are people who have trained with one of our partners. Read what
          their trainer saw, then save anyone you'd like to meet.
        </p>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-border bg-card p-10 text-center text-muted-foreground">
          Loading candidates...
        </div>
      ) : loadError ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-5 text-center text-muted-foreground">
          We could not load candidates right now. Please try again shortly.
        </div>
      ) : (
        <div className="space-y-4">
          {candidates.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center text-muted-foreground">
              No candidates available yet - we are vetting more this week.
            </div>
          ) : (
            <div className="grid items-stretch gap-4 grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))]">
              {candidates.map((candidate) => (
                <CandidateCard
                  key={candidate.id}
                  candidate={candidate}
                  isShortlisted={shortlistedIds.has(candidate.id)}
                  isRequested={interviewRequestedIds.has(candidate.id)}
                  onShortlistChanged={handleShortlistChanged}
                  onInterviewRequested={handleInterviewRequested}
                  onOpen={onOpenCandidate}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
