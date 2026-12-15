export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type UserRole = "voter" | "moderator" | "admin";
export type PollStatus = "open" | "closed" | "under_review" | "removed";
export type PollType = "single_choice" | "multiple_choice";
export type ReportStatus = "open" | "resolved" | "dismissed";
export type ModerationActionType =
  | "flag_under_review"
  | "restore_poll"
  | "remove_poll"
  | "suspend_user"
  | "unsuspend_user";

export interface Database {
  public: {
    Tables: {
      users: {
        Row: {
          id: string;
          role: UserRole;
          is_suspended: boolean;
          created_at: string;
        };
        Insert: {
          id: string;
          role?: UserRole;
          is_suspended?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          role?: UserRole;
          is_suspended?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      categories: {
        Row: {
          id: number;
          slug: string;
          name: string;
          description: string | null;
          sort_order: number;
        };
        Insert: {
          id?: number;
          slug: string;
          name: string;
          description?: string | null;
          sort_order?: number;
        };
        Update: {
          id?: number;
          slug?: string;
          name?: string;
          description?: string | null;
          sort_order?: number;
        };
        Relationships: [];
      };
      polls: {
        Row: {
          id: string;
          slug: string;
          creator_id: string;
          category_id: number;
          question: string;
          description: string | null;
          poll_type: PollType;
          max_choices: number;
          status: PollStatus;
          opens_at: string;
          closes_at: string;
          closed_at: string | null;
          total_ballots: number | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          creator_id: string;
          category_id: number;
          question: string;
          description?: string | null;
          poll_type?: PollType;
          max_choices?: number;
          status?: PollStatus;
          opens_at?: string;
          closes_at: string;
          closed_at?: string | null;
          total_ballots?: number | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          slug?: string;
          creator_id?: string;
          category_id?: number;
          question?: string;
          description?: string | null;
          poll_type?: PollType;
          max_choices?: number;
          status?: PollStatus;
          opens_at?: string;
          closes_at?: string;
          closed_at?: string | null;
          total_ballots?: number | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "polls_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "polls_creator_id_fkey";
            columns: ["creator_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      poll_options: {
        Row: {
          id: string;
          poll_id: string;
          label: string;
          position: number;
        };
        Insert: {
          id?: string;
          poll_id: string;
          label: string;
          position: number;
        };
        Update: {
          id?: string;
          poll_id?: string;
          label?: string;
          position?: number;
        };
        Relationships: [
          {
            foreignKeyName: "poll_options_poll_id_fkey";
            columns: ["poll_id"];
            isOneToOne: false;
            referencedRelation: "polls";
            referencedColumns: ["id"];
          },
        ];
      };
      voting_eligibility: {
        Row: {
          id: string;
          poll_id: string;
          user_id: string;
          voted_at: string;
        };
        Insert: {
          id?: string;
          poll_id: string;
          user_id: string;
          voted_at?: string;
        };
        Update: {
          id?: string;
          poll_id?: string;
          user_id?: string;
          voted_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "voting_eligibility_poll_id_fkey";
            columns: ["poll_id"];
            isOneToOne: false;
            referencedRelation: "polls";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "voting_eligibility_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      ballots: {
        Row: {
          id: string;
          poll_id: string;
          country_code: string;
          cast_bucket: string;
        };
        Insert: {
          id?: string;
          poll_id: string;
          country_code?: string;
          cast_bucket?: string;
        };
        Update: {
          id?: string;
          poll_id?: string;
          country_code?: string;
          cast_bucket?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ballots_poll_id_fkey";
            columns: ["poll_id"];
            isOneToOne: false;
            referencedRelation: "polls";
            referencedColumns: ["id"];
          },
        ];
      };
      ballot_choices: {
        Row: {
          ballot_id: string;
          poll_id: string;
          option_id: string;
        };
        Insert: {
          ballot_id: string;
          poll_id: string;
          option_id: string;
        };
        Update: {
          ballot_id?: string;
          poll_id?: string;
          option_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ballot_choices_ballot_fk";
            columns: ["poll_id", "ballot_id"];
            isOneToOne: false;
            referencedRelation: "ballots";
            referencedColumns: ["poll_id", "id"];
          },
          {
            foreignKeyName: "ballot_choices_option_fk";
            columns: ["poll_id", "option_id"];
            isOneToOne: false;
            referencedRelation: "poll_options";
            referencedColumns: ["poll_id", "id"];
          },
        ];
      };
      poll_option_tallies: {
        Row: {
          poll_id: string;
          option_id: string;
          vote_count: number;
        };
        Insert: {
          poll_id: string;
          option_id: string;
          vote_count?: number;
        };
        Update: {
          poll_id?: string;
          option_id?: string;
          vote_count?: number;
        };
        Relationships: [
          {
            foreignKeyName: "poll_option_tallies_option_id_fkey";
            columns: ["option_id"];
            isOneToOne: false;
            referencedRelation: "poll_options";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "poll_option_tallies_poll_id_fkey";
            columns: ["poll_id"];
            isOneToOne: false;
            referencedRelation: "polls";
            referencedColumns: ["id"];
          },
        ];
      };
      poll_country_tallies: {
        Row: {
          poll_id: string;
          country_code: string;
          ballot_count: number;
        };
        Insert: {
          poll_id: string;
          country_code: string;
          ballot_count?: number;
        };
        Update: {
          poll_id?: string;
          country_code?: string;
          ballot_count?: number;
        };
        Relationships: [
          {
            foreignKeyName: "poll_country_tallies_poll_id_fkey";
            columns: ["poll_id"];
            isOneToOne: false;
            referencedRelation: "polls";
            referencedColumns: ["id"];
          },
        ];
      };
      reports: {
        Row: {
          id: string;
          poll_id: string;
          reporter_id: string;
          reason: string;
          status: ReportStatus;
          created_at: string;
        };
        Insert: {
          id?: string;
          poll_id: string;
          reporter_id: string;
          reason: string;
          status?: ReportStatus;
          created_at?: string;
        };
        Update: {
          id?: string;
          poll_id?: string;
          reporter_id?: string;
          reason?: string;
          status?: ReportStatus;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reports_poll_id_fkey";
            columns: ["poll_id"];
            isOneToOne: false;
            referencedRelation: "polls";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reports_reporter_id_fkey";
            columns: ["reporter_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      moderation_actions: {
        Row: {
          id: string;
          moderator_id: string;
          target_poll_id: string | null;
          target_user_id: string | null;
          action: ModerationActionType;
          notes: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          moderator_id: string;
          target_poll_id?: string | null;
          target_user_id?: string | null;
          action: ModerationActionType;
          notes: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          moderator_id?: string;
          target_poll_id?: string | null;
          target_user_id?: string | null;
          action?: ModerationActionType;
          notes?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "moderation_actions_moderator_id_fkey";
            columns: ["moderator_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "moderation_actions_target_poll_id_fkey";
            columns: ["target_poll_id"];
            isOneToOne: false;
            referencedRelation: "polls";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "moderation_actions_target_user_id_fkey";
            columns: ["target_user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      is_moderator: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      is_active_voter: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      create_poll_with_options: {
        Args: {
          p_category_id: number;
          p_question: string;
          p_description: string | null;
          p_poll_type: PollType;
          p_max_choices: number;
          p_closes_at: string;
          p_options: string[];
        };
        Returns: {
          poll_id: string;
          slug: string;
        }[];
      };
      cast_vote: {
        Args: {
          p_poll_id: string;
          p_option_ids: string[];
          p_country_code?: string;
        };
        Returns: Json;
      };
      close_poll_and_publish: {
        Args: {
          p_poll_id: string;
          p_min_country_threshold?: number;
        };
        Returns: Json;
      };
      close_expired_polls: {
        Args: {
          p_batch_limit?: number;
        };
        Returns: number;
      };
      apply_moderation_action: {
        Args: {
          p_action: ModerationActionType;
          p_notes: string;
          p_target_poll_id?: string | null;
          p_target_user_id?: string | null;
          p_resolve_reports?: boolean;
        };
        Returns: Json;
      };
      dismiss_report: {
        Args: {
          p_report_id: string;
          p_notes: string;
        };
        Returns: Json;
      };
    };
    Enums: {
      user_role: UserRole;
      poll_status: PollStatus;
      poll_type: PollType;
      report_status: ReportStatus;
      moderation_action_type: ModerationActionType;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
}

export type PublicSchema = Database["public"];
export type TableRow<T extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][T]["Row"];
export type TableInsert<T extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][T]["Insert"];
export type TableUpdate<T extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][T]["Update"];
