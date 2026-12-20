import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { relativeTime } from "@/lungisa/lib/needs";
import { fetchIsAdmin } from "@/lungisa/lib/business";
import {
  fetchProspects,
  setProspectStatus,
  whatsappLink,
  GMAIL_DRAFTS_URL,
  SECTOR_LABELS,
  type Prospect,
  type ProspectStatus,
} from "@/lungisa/lib/prospects";

// Only http(s) links become clickable; anything else is shown as plain text.
function safeHref(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:gap-3">
      <dt className="text-xs uppercase tracking-wide text-muted-foreground sm:w-24 sm:shrink-0">{label}</dt>
      <dd className="text-sm text-foreground break-words min-w-0">{children}</dd>
    </div>
  );
}

const STATUS_LABELS: Record<ProspectStatus, string> = {
  drafted: "Ready to send",
  contacted: "Contacted",
  replied: "Replied",
  interested: "Interested",
  not_interested: "Not interested",
  opted_out: "Opted out",
  skipped: "Skipped",
};

type NextStatus = Exclude<ProspectStatus, "drafted">;
const ACTIONS: Record<ProspectStatus, { status: NextStatus; label: string }[]> = {
  drafted: [
    { status: "contacted", label: "Mark sent" },
    { status: "skipped", label: "Skip" },
  ],
  contacted: [
    { status: "replied", label: "Replied" },
    { status: "opted_out", label: "Asked to stop" },
  ],
  replied: [
    { status: "interested", label: "Interested" },
    { status: "not_interested", label: "Not interested" },
    { status: "opted_out", label: "Asked to stop" },
  ],
  interested: [{ status: "not_interested", label: "Not interested" }],
  not_interested: [],
  opted_out: [],
  skipped: [],
};
const HIDDEN: ProspectStatus[] = ["not_interested", "opted_out", "skipped"];

export default function AdminProspects() {
  const { user } = useAuth();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [prospects, setProspects] = useState<Prospect[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checkFailed, setCheckFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      setProspects(await fetchProspects());
      setError(null);
    } catch (e) {
      console.error("fetchProspects error", e);
      setError("We couldn't load prospects.");
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void (async () => {
      try {
        const admin = await fetchIsAdmin();
        if (cancelled) return;
        setIsAdmin(admin);
        if (admin) await load();
      } catch (e) {
        console.error("fetchIsAdmin error", e);
        if (!cancelled) setCheckFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, load]);

  const update = async (id: string, status: NextStatus) => {
    setBusyId(id);
    setError(null);
    try {
      await setProspectStatus(id, status);
      setProspects((list) =>
        HIDDEN.includes(status)
          ? list.filter((p) => p.id !== id)
          : list.map((p) => (p.id === id ? { ...p, status } : p)),
      );
    } catch (e) {
      console.error("setProspectStatus error", e);
      setError("That didn't work. Please try again.");
    } finally {
      setBusyId(null);
    }
  };

  if (checkFailed) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-background px-4">
        <p className="text-sm text-destructive">We couldn't check your access. Please refresh and try again.</p>
      </main>
    );
  }
  if (isAdmin === null) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-background">
        <p className="text-muted-foreground text-sm">Loading...</p>
      </main>
    );
  }
  if (!isAdmin) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-background px-4">
        <p className="text-muted-foreground text-sm">Page not found.</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-background px-4 py-6">
      <div className="mx-auto w-full max-w-2xl space-y-4">
        <h1 className="font-serif text-3xl text-foreground">Employer outreach</h1>
        <p className="text-sm text-muted-foreground">
          Each message is sent by you: open the email draft in Gmail or the WhatsApp link, check it, send it,
          then mark it sent.
        </p>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {prospects.length === 0 && !error && (
          <p className="text-sm text-muted-foreground">No prospects yet.</p>
        )}
        <ul className="space-y-4">
          {prospects.map((p) => {
            const site = safeHref(p.website);
            const source = safeHref(p.source_url);
            const wa = whatsappLink(p.whatsapp_number, p.whatsapp_message);
            return (
              <li key={p.id} className="rounded-lg border border-border bg-card p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-display text-xl text-foreground break-words">{p.business_name}</h2>
                  <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
                    {STATUS_LABELS[p.status] ?? p.status}
                  </span>
                </div>
                <dl className="space-y-2">
                  <Row label="Type">{SECTOR_LABELS[p.sector] ?? p.sector} · {p.area}</Row>
                  <Row label="Why">{p.fit_reason}</Row>
                  {p.website && (
                    <Row label="Website">
                      {site ? (
                        <a className="underline" href={site} target="_blank" rel="noopener noreferrer">{p.website}</a>
                      ) : p.website}
                    </Row>
                  )}
                  <Row label="Found on">
                    {source ? (
                      <a className="underline" href={source} target="_blank" rel="noopener noreferrer">{p.source_url}</a>
                    ) : p.source_url}
                  </Row>
                  {p.contact_email && (
                    <Row label="Email">
                      {p.contact_email}
                      {p.email_subject ? ` · “${p.email_subject}”` : ""}
                    </Row>
                  )}
                  {p.whatsapp_number && <Row label="WhatsApp">+{p.whatsapp_number}</Row>}
                  {p.whatsapp_message && (
                    <Row label="Message"><span className="whitespace-pre-line">{p.whatsapp_message}</span></Row>
                  )}
                  <Row label="Found">{relativeTime(p.created_at)}</Row>
                </dl>
                <div className="flex flex-wrap gap-3">
                  {p.gmail_draft_id && (
                    <Button asChild variant="outline" className="flex-1">
                      <a href={GMAIL_DRAFTS_URL} target="_blank" rel="noopener noreferrer">Open email draft</a>
                    </Button>
                  )}
                  {wa && (
                    <Button asChild variant="outline" className="flex-1">
                      <a href={wa} target="_blank" rel="noopener noreferrer">Send on WhatsApp</a>
                    </Button>
                  )}
                </div>
                {ACTIONS[p.status]?.length > 0 && (
                  <div className="flex flex-wrap gap-3">
                    {ACTIONS[p.status].map((a) => (
                      <Button
                        key={a.status}
                        variant={a.status === "contacted" || a.status === "interested" ? "default" : "outline"}
                        className="flex-1"
                        disabled={busyId === p.id}
                        onClick={() => void update(p.id, a.status)}
                      >
                        {a.label}
                      </Button>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </main>
  );
}
