import { supabase } from "@/integrations/supabase/client";
import type { User } from "@supabase/supabase-js";
import { demoCandidate } from "./demo";
import { pickBusinessRow } from "./needs";
import type { ExperienceLevel } from "./experience";

export type DashboardPlacement = {
  candidateId: string;
  candidateName: string;
  location: string | null;
  startedDaysAgo: number;
  totalDays: number;
  startedAt: string;
  status: string;
};

export type DashboardShortlistedCandidate = {
  candidateId: string;
  candidateName: string | null;
  location: string | null;
  isAvailable: boolean;
  createdAt: string | null;
};

type Business = {
  id: string;
  status?: string;
  user_id?: string | null;
  is_training_partner: boolean;
};

export type Candidate = {
  id: string;
  name: string;
  created_at?: string;
  location: string | null;
  experience_level: ExperienceLevel | null;
  strengths_summary: string | null;
  training_partner_id: string | null;
  training_partner: {
    name: string;
  } | null;
  reference_note: string | null;
  trained_on?: string | null;
  work_history?: string | null;
  proud_of?: string | null;
  video_path?: string | null;
};

export type TrainingPartnerCandidate = {
  id: string;
  name: string;
  location: string | null;
  status: "available" | "placed" | "confirmed";
  businessName: string | null;
};

type TrainingPartnerAllocationRecord = {
  status: string;
  businesses: {
    name: string;
  } | null;
};

type TrainingPartnerCandidateRecord = Candidate & {
  candidate_allocations:
    | TrainingPartnerAllocationRecord
    | TrainingPartnerAllocationRecord[]
    | null;
};

type PlacementRecord = {
  candidate_id: string;
  placement_date: string;
  status: string;
  candidates: Candidate | Candidate[] | null;
};

type ShortlistCandidateRecord = Pick<Candidate, "id" | "name" | "location">;

type ShortlistRecord = {
  candidate_id: string;
  created_at: string | null;
  candidates: ShortlistCandidateRecord | ShortlistCandidateRecord[] | null;
};

type ActivityRow = {
  candidate_id: string;
  action_type: string;
  action_date: string;
  candidates: Candidate | Candidate[] | null;
};

type BrowsedActivityRow = {
  candidate_id: string;
};

type QueryResult<T> = Promise<{
  data: T | null;
  error: unknown;
}>;

type RpcResult<T> = Promise<{
  data: T | null;
  error: { message?: string } | null;
}>;

type UntypedSelectQuery<T> = {
  eq: (column: string, value: string) => UntypedSelectQuery<T>;
  gte: (column: string, value: string) => QueryResult<T[]>;
  order: (column: string, options: { ascending: boolean }) => QueryResult<T[]>;
  maybeSingle: () => QueryResult<T>;
  or: (filters: string) => QueryResult<T[]>;
  then: Promise<{ data: T[] | null; error: unknown }>['then'];
};

type UntypedTableQuery = {
  select: <T = Record<string, unknown>>(columns: string) => UntypedSelectQuery<T>;
  insert: (values: Record<string, unknown>) => Promise<{ error: unknown }>;
};

type UntypedDb = {
  from: (table: string) => UntypedTableQuery;
  rpc: <T = unknown>(fn: string, args: Record<string, unknown>) => RpcResult<T>;
};

// The generated Supabase types have not yet been regenerated for the allocation
// tables, so keep the runtime queries typed locally until they are included.
const db = supabase as unknown as UntypedDb;

export async function fetchCandidates(): Promise<Candidate[]> {
  const { data, error } = await db
    .from("candidates")
    .select<Candidate>("id, name, created_at, location, experience_level, strengths_summary, trained_on, work_history, proud_of, video_path")
    .order("name", { ascending: true });

  if (error) {
    console.error("fetchCandidates error", error);
    throw error;
  }

  return (data ?? []).map(demoCandidate);
}

export async function fetchNewCandidatesThisWeekCount(): Promise<number> {
  const cutoff = new Date(
    Date.now() - 7 * 24 * 60 * 60 * 1000,
  ).toISOString();

  const { data, error } = await db
    .from("candidates")
    .select<{ id: string }>("id")
    .gte("created_at", cutoff);

  if (error) {
    console.error("fetchNewCandidatesThisWeekCount error", error);
    return 0;
  }

  return data?.length ?? 0;
}

export async function fetchCandidate(id: string): Promise<Candidate | null> {
  const { data, error } = await db
    .from("candidates")
    .select<Candidate>(
  "id, name, location, experience_level, strengths_summary, training_partner_id, training_partner:businesses!candidates_training_partner_id_fkey(name), reference_note, trained_on, work_history, proud_of, video_path",
)
    .eq("id", id)
    .maybeSingle();

  if (error) {
    console.error("fetchCandidate error", error);
    throw error;
  }

  return data ? demoCandidate(data) : null;
}

export async function toggleCandidateShortlist(
  user: User,
  candidateId: string,
  currentlyShortlisted: boolean,
): Promise<boolean> {
  const business = await fetchBusiness(user);

  if (!business) {
    throw new Error("business_not_found");
  }

  const { data, error } = await db.rpc<boolean>("toggle_candidate_shortlist", {
    p_business_id: business.id,
    p_candidate_id: candidateId,
    p_currently_shortlisted: currentlyShortlisted,
  });

  if (error) {
    if (error.message === "candidate_already_claimed") {
      throw new Error("candidate_already_claimed");
    }

    console.error("toggleCandidateShortlist error", error);
    throw error;
  }

  if (typeof data !== "boolean") {
    const invalidResponseError = new Error("invalid_shortlist_toggle_response");
    console.error("toggleCandidateShortlist error", invalidResponseError);
    throw invalidResponseError;
  }

  return data;
}

export async function fetchBusiness(
  user: User,
  throwOnError = false,
): Promise<Business | null> {
  const { data, error } = await db
    .from("businesses")
    .select<Business>("id, status, user_id, is_training_partner")
    .or(`user_id.eq.${user.id},secondary_user_id.eq.${user.id}`);

  if (error) {
    console.error("fetchDashboard business error", error);
    if (throwOnError) throw error;
    return null;
  }

  const chosen = pickBusinessRow(data ?? [], user.id);
  if (!chosen) return null;
  const { status: _status, user_id: _userId, ...business } = chosen;
  return business;
}

function oneAllocation(
  allocation:
    | TrainingPartnerAllocationRecord
    | TrainingPartnerAllocationRecord[]
    | null,
): TrainingPartnerAllocationRecord | null {
  return Array.isArray(allocation) ? allocation[0] ?? null : allocation;
}

export async function fetchTrainingPartnerCandidates(
  user: User,
): Promise<TrainingPartnerCandidate[]> {
  const business = await fetchBusiness(user);

  if (!business || !business.is_training_partner) {
    return [];
  }

  const { data, error } = await db
    .from("candidates")
    .select<TrainingPartnerCandidateRecord>(
      "id, name, location, candidate_allocations!candidate_allocations_candidate_id_fkey(status, businesses!candidate_allocations_business_id_fkey(name))",
    )
    .eq("training_partner_id", business.id)
    .order("name", { ascending: true });

  if (error) {
    console.error("fetchTrainingPartnerCandidates error", error);
    return [];
  }

  return (data ?? []).map((candidate) => {
    const allocation = oneAllocation(candidate.candidate_allocations);
    const status =
      allocation?.status === "placed" || allocation?.status === "confirmed"
        ? allocation.status
        : "available";
    const showBusinessName = status === "placed" || status === "confirmed";

    return demoCandidate({
      id: candidate.id,
      name: candidate.name,
      location: candidate.location,
      status: status as TrainingPartnerCandidate["status"],
      businessName: showBusinessName
        ? allocation?.businesses?.name ?? null
        : null,
    });
  });
}

function oneCandidate<T>(candidate: T | T[] | null): T | null {
  return Array.isArray(candidate) ? candidate[0] ?? null : candidate;
}

function daysSince(iso: string): number {
  const startedAt = new Date(iso).getTime();
  if (!Number.isFinite(startedAt)) return 0;
  return Math.max(0, Math.floor((Date.now() - startedAt) / 86_400_000));
}

export async function fetchDashboardPlacements(
  user: User,
  throwOnError = false,
): Promise<DashboardPlacement[]> {
  const business = await fetchBusiness(user, throwOnError);
  if (!business) {
    if (throwOnError) throw new Error("business_not_found");
    return [];
  }

  const { data, error } = await db
    .from("placements")
    .select<PlacementRecord>(
      "candidate_id, placement_date, status, candidates!placements_candidate_id_fkey(id, name, location)",
    )
    .eq("business_id", business.id)
    .eq("status", "active")
    .order("placement_date", { ascending: false });

  if (error) {
    console.error("fetchDashboardPlacements error", error);
    if (throwOnError) throw error;
    return [];
  }

  return (data ?? []).flatMap((placement) => {
    const candidate = oneCandidate(placement.candidates);
    if (!candidate) return [];

    return [
      demoCandidate({
        candidateId: placement.candidate_id,
        candidateName: candidate.name,
        location: candidate.location,
        startedDaysAgo: daysSince(placement.placement_date),
        totalDays: 90,
        startedAt: placement.placement_date,
        status: placement.status,
      }),
    ];
  });
}

export async function fetchDashboardShortlisted(
  user: User,
  throwOnError = false,
): Promise<DashboardShortlistedCandidate[]> {
  const business = await fetchBusiness(user, throwOnError);
  if (!business) {
    if (throwOnError) throw new Error("business_not_found");
    return [];
  }

  const { data, error } = await db
    .from("shortlists")
    .select<ShortlistRecord>(
      "candidate_id, created_at, candidates!shortlists_candidate_id_fkey(id, name, location)",
    )
    .eq("business_id", business.id)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("fetchDashboardShortlisted error", error);
    if (throwOnError) throw error;
    return [];
  }

  return (data ?? []).flatMap((allocation) => {
    const candidate = oneCandidate(allocation.candidates);
    return [demoCandidate({
      candidateId: allocation.candidate_id,
      candidateName: candidate?.name ?? null,
      location: candidate?.location ?? null,
      isAvailable: candidate !== null,
      createdAt: allocation.created_at,
    })];
  });
}

export async function fetchInterviewRequestedCandidateIds(
  user: User,
  throwOnError = false,
): Promise<Set<string>> {
  const business = await fetchBusiness(user, throwOnError);
  if (!business) {
    if (throwOnError) throw new Error("business_not_found");
    return new Set();
  }

  const { data, error } = await db
    .from("business_activity")
    .select<BrowsedActivityRow>("candidate_id")
    .eq("business_id", business.id)
    .eq("action_type", "interview_requested");

  if (error) {
    console.error("fetchInterviewRequestedCandidateIds error", error);
    if (throwOnError) throw error;
    return new Set();
  }

  return new Set((data ?? []).map(({ candidate_id }) => candidate_id));
}
export type ActivityRecord = {
  candidateId: string;
  candidateName: string;
  candidateLocation: string | null;
  actionType: string;
  actionDate: string;
};

export async function fetchRecentActivity(user: User): Promise<ActivityRecord[]> {
  const business = await fetchBusiness(user);
  if (!business) return [];

  const { data, error } = await db
    .from("business_activity")
    .select<ActivityRow>(
      "candidate_id, action_type, action_date, candidates!business_activity_candidate_id_fkey(id, name, location)",
    )
    .eq("business_id", business.id)
    .eq("action_type", "interview_requested")
    .order("action_date", { ascending: false });

  if (error) {
    console.error("fetchRecentActivity error", error);
    return [];
  }

  return (data ?? []).flatMap((activity) => {
    const candidate = oneCandidate(activity.candidates);
    if (!candidate) return [];

    return [
      demoCandidate({
        candidateId: activity.candidate_id,
        candidateName: candidate.name,
        candidateLocation: candidate.location,
        actionType: activity.action_type,
        actionDate: activity.action_date,
      }),
    ];
  });
}

export async function fetchBrowsedCount(user: User): Promise<number> {
  const business = await fetchBusiness(user);
  if (!business) return 0;

  const { data, error } = await db
    .from("business_activity")
    .select<BrowsedActivityRow>("candidate_id")
    .eq("business_id", business.id)
    .eq("action_type", "candidate_viewed");

  if (error) {
    console.error("fetchBrowsedCount error", error);
    return 0;
  }

  return new Set((data ?? []).map((activity) => activity.candidate_id)).size;
}

export async function insertBusinessActivity(
  user: User,
  candidateId: string,
  actionType: string,
): Promise<boolean> {
  const business = await fetchBusiness(user);
  if (!business) return false;

  const { error } = await db.from("business_activity").insert({
    business_id: business.id,
    candidate_id: candidateId,
    action_type: actionType,
    action_date: new Date().toISOString(),
  });

  if (error) {
    console.error("insertBusinessActivity error", error);
    return false;
  }

  return true;
}

export async function requestCandidateInterview(
  user: User,
  candidateId: string,
): Promise<boolean> {
  return insertBusinessActivity(user, candidateId, "interview_requested");
}
