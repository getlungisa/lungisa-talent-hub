export function InterviewNextSteps({ isInterviewRequested = false }: { isInterviewRequested?: boolean }) {
  return (
    <>
      <div>
        <h2 className="font-display text-base text-foreground">What happens next</h2>
        <p className="mt-1 text-sm text-foreground">
          {isInterviewRequested
            ? "Interview requested, we'll be in touch within 24 hours."
            : "We'll arrange a time that suits you both, usually within 24 hours. Interviews are free during the pilot."}
        </p>
      </div>
      <p className="text-sm text-foreground">
        R1,000 on hire. R3,000 at day 90, only if they're still with you.
      </p>
    </>
  );
}
