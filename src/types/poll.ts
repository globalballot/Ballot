import type {
  ModerationActionType,
  PollStatus as DbPollStatus,
  PollType as DbPollType,
  ReportStatus,
  TableRow,
  UserRole,
} from "@/types/database";

export type PollStatus = DbPollStatus;
export type PollType = DbPollType;
export type { UserRole, ReportStatus, ModerationActionType };

export type CategoryRecord = TableRow<"categories">;
export type PollRow = TableRow<"polls">;
export type PollOptionRow = TableRow<"poll_options">;
export type PollOptionTallyRow = TableRow<"poll_option_tallies">;
export type PollCountryTallyRecord = TableRow<"poll_country_tallies">;

export interface PollOptionWithTally extends PollOptionRow {
  // Strictly undefined while poll status is not 'closed'
  vote_count?: number;
}

export interface PollSummary
  extends Omit<PollRow, "creator_id" | "total_ballots"> {
  category: CategoryRecord;
  // Strictly null while poll status is not 'closed'
  total_ballots: number | null;
}

export interface PollRecord extends PollSummary {
  options: PollOptionWithTally[];
  // Strictly undefined while poll status is not 'closed'
  country_tallies?: PollCountryTallyRecord[];
  has_voted?: boolean;
}

export type PollDetail = PollRecord;
