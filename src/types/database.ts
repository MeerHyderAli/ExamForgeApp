/**
 * Supabase `Database` type — the TypeScript mirror of `supabase/migrations/`.
 *
 * This is the SINGLE SOURCE OF TRUTH for table shapes on the client. The
 * domain types in `./academic`, `./user`, `./answer`, `./quiz` are derived
 * from it via the `Tables<>` / `TablesInsert<>` / `TablesUpdate<>` helpers,
 * so a schema change only needs to be reflected here (and in a migration).
 *
 * It follows the exact structure produced by `supabase gen types typescript`,
 * so once the Supabase CLI is linked to the project you can regenerate it:
 *
 *   npx supabase gen types typescript --linked > src/types/database.ts
 *
 * (After regenerating, keep the `QuizData` / `QuizAttemptAnswer` narrowing in
 * `./quiz` — generated JSON columns are typed as the loose `Json`.)
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      schemes: {
        Row: {
          id: string;
          name: string;
          year: number | null;
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          year?: number | null;
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          year?: number | null;
          is_active?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      branches: {
        Row: {
          id: string;
          name: string;
          code: string;
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          code: string;
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          code?: string;
          is_active?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      semesters: {
        Row: {
          id: string;
          number: number;
          scheme_id: string;
          branch_id: string;
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          number: number;
          scheme_id: string;
          branch_id: string;
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          number?: number;
          scheme_id?: string;
          branch_id?: string;
          is_active?: boolean;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "semesters_scheme_id_fkey";
            columns: ["scheme_id"];
            isOneToOne: false;
            referencedRelation: "schemes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "semesters_branch_id_fkey";
            columns: ["branch_id"];
            isOneToOne: false;
            referencedRelation: "branches";
            referencedColumns: ["id"];
          },
        ];
      };
      subjects: {
        Row: {
          id: string;
          name: string;
          code: string | null;
          credits: number | null;
          scheme_id: string;
          branch_id: string;
          semester_id: string;
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          code?: string | null;
          credits?: number | null;
          scheme_id: string;
          branch_id: string;
          semester_id: string;
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          code?: string | null;
          credits?: number | null;
          scheme_id?: string;
          branch_id?: string;
          semester_id?: string;
          is_active?: boolean;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "subjects_scheme_id_fkey";
            columns: ["scheme_id"];
            isOneToOne: false;
            referencedRelation: "schemes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "subjects_branch_id_fkey";
            columns: ["branch_id"];
            isOneToOne: false;
            referencedRelation: "branches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "subjects_semester_id_fkey";
            columns: ["semester_id"];
            isOneToOne: false;
            referencedRelation: "semesters";
            referencedColumns: ["id"];
          },
        ];
      };
      modules: {
        Row: {
          id: string;
          name: string;
          number: number;
          subject_id: string;
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          number: number;
          subject_id: string;
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          number?: number;
          subject_id?: string;
          is_active?: boolean;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "modules_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          id: string;
          full_name: string | null;
          email: string | null;
          scheme_id: string | null;
          branch_id: string | null;
          semester_id: string | null;
          onboarding_completed: boolean;
          role: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          full_name?: string | null;
          email?: string | null;
          scheme_id?: string | null;
          branch_id?: string | null;
          semester_id?: string | null;
          onboarding_completed?: boolean;
          role?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          full_name?: string | null;
          email?: string | null;
          scheme_id?: string | null;
          branch_id?: string | null;
          semester_id?: string | null;
          onboarding_completed?: boolean;
          role?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "profiles_scheme_id_fkey";
            columns: ["scheme_id"];
            isOneToOne: false;
            referencedRelation: "schemes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "profiles_branch_id_fkey";
            columns: ["branch_id"];
            isOneToOne: false;
            referencedRelation: "branches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "profiles_semester_id_fkey";
            columns: ["semester_id"];
            isOneToOne: false;
            referencedRelation: "semesters";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_usage: {
        Row: {
          id: string;
          user_id: string;
          operation: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          operation: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          operation?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ai_usage_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      study_progress: {
        Row: {
          id: string;
          user_id: string;
          activity_type: string;
          task_type: string | null;
          task_key: string;
          subject_id: string | null;
          module_id: string | null;
          completed_at: string;
          completed_on: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          activity_type: string;
          task_type?: string | null;
          task_key: string;
          subject_id?: string | null;
          module_id?: string | null;
          completed_at?: string;
          completed_on?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          activity_type?: string;
          task_type?: string | null;
          task_key?: string;
          subject_id?: string | null;
          module_id?: string | null;
          completed_at?: string;
          completed_on?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "study_progress_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "study_progress_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "study_progress_module_id_fkey";
            columns: ["module_id"];
            isOneToOne: false;
            referencedRelation: "modules";
            referencedColumns: ["id"];
          },
        ];
      };
      academic_results: {
        Row: {
          id: string;
          user_id: string;
          scheme_id: string;
          semester_number: number;
          source: string;
          status: string;
          version: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          scheme_id: string;
          semester_number: number;
          source?: string;
          status?: string;
          version?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          scheme_id?: string;
          semester_number?: number;
          source?: string;
          status?: string;
          version?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "academic_results_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "academic_results_scheme_id_fkey";
            columns: ["scheme_id"];
            isOneToOne: false;
            referencedRelation: "schemes";
            referencedColumns: ["id"];
          },
        ];
      };
      academic_result_subjects: {
        Row: {
          id: string;
          result_id: string;
          position: number;
          course_code: string | null;
          course_name: string;
          credits: number;
          grade: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          result_id: string;
          position: number;
          course_code?: string | null;
          course_name: string;
          credits: number;
          grade: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          result_id?: string;
          position?: number;
          course_code?: string | null;
          course_name?: string;
          credits?: number;
          grade?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "academic_result_subjects_result_id_fkey";
            columns: ["result_id"];
            isOneToOne: false;
            referencedRelation: "academic_results";
            referencedColumns: ["id"];
          },
        ];
      };
      support_requests: {
        Row: {
          id: string;
          user_id: string;
          request_type: string;
          title: string;
          description: string;
          status: string;
          priority: string;
          student_visible_response: string | null;
          internal_note: string | null;
          bug_expected_behavior: string | null;
          bug_reproduction_details: string | null;
          feature_why_useful: string | null;
          resource_type: string | null;
          scheme_id: string | null;
          branch_id: string | null;
          semester_id: string | null;
          subject_id: string | null;
          module_id: string | null;
          requested_session: string | null;
          requested_year: number | null;
          resolved_at: string | null;
          closed_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          request_type: string;
          title: string;
          description: string;
          status?: string;
          priority?: string;
          student_visible_response?: string | null;
          internal_note?: string | null;
          bug_expected_behavior?: string | null;
          bug_reproduction_details?: string | null;
          feature_why_useful?: string | null;
          resource_type?: string | null;
          scheme_id?: string | null;
          branch_id?: string | null;
          semester_id?: string | null;
          subject_id?: string | null;
          module_id?: string | null;
          requested_session?: string | null;
          requested_year?: number | null;
          resolved_at?: string | null;
          closed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          request_type?: string;
          title?: string;
          description?: string;
          status?: string;
          priority?: string;
          student_visible_response?: string | null;
          internal_note?: string | null;
          bug_expected_behavior?: string | null;
          bug_reproduction_details?: string | null;
          feature_why_useful?: string | null;
          resource_type?: string | null;
          scheme_id?: string | null;
          branch_id?: string | null;
          semester_id?: string | null;
          subject_id?: string | null;
          module_id?: string | null;
          requested_session?: string | null;
          requested_year?: number | null;
          resolved_at?: string | null;
          closed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "support_requests_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "support_requests_scheme_id_fkey";
            columns: ["scheme_id"];
            isOneToOne: false;
            referencedRelation: "schemes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "support_requests_branch_id_fkey";
            columns: ["branch_id"];
            isOneToOne: false;
            referencedRelation: "branches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "support_requests_semester_id_fkey";
            columns: ["semester_id"];
            isOneToOne: false;
            referencedRelation: "semesters";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "support_requests_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "support_requests_module_id_fkey";
            columns: ["module_id"];
            isOneToOne: false;
            referencedRelation: "modules";
            referencedColumns: ["id"];
          },
        ];
      };
      subscriptions: {
        Row: {
          id: string;
          user_id: string;
          plan: string;
          status: string;
          provider: string;
          provider_subscription_id: string;
          starts_at: string;
          ends_at: string;
          cancel_at_period_end: boolean;
          cancelled_at: string | null;
          billing_interval: string | null;
          provider_plan_id: string | null;
          checkout_session_id: string | null;
          provider_status: string | null;
          checkout_verified_at: string | null;
          last_provider_event_id: string | null;
          last_provider_event_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          plan: string;
          status: string;
          provider: string;
          provider_subscription_id: string;
          starts_at: string;
          ends_at: string;
          cancel_at_period_end?: boolean;
          cancelled_at?: string | null;
          billing_interval?: string | null;
          provider_plan_id?: string | null;
          checkout_session_id?: string | null;
          provider_status?: string | null;
          checkout_verified_at?: string | null;
          last_provider_event_id?: string | null;
          last_provider_event_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          plan?: string;
          status?: string;
          provider?: string;
          provider_subscription_id?: string;
          starts_at?: string;
          ends_at?: string;
          cancel_at_period_end?: boolean;
          cancelled_at?: string | null;
          billing_interval?: string | null;
          provider_plan_id?: string | null;
          checkout_session_id?: string | null;
          provider_status?: string | null;
          checkout_verified_at?: string | null;
          last_provider_event_id?: string | null;
          last_provider_event_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "subscriptions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      billing_checkout_sessions: {
        Row: {
          id: string;
          user_id: string;
          billing_interval: string;
          provider: string;
          provider_plan_id: string | null;
          provider_subscription_id: string | null;
          state: string;
          expires_at: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          billing_interval: string;
          provider?: string;
          provider_plan_id?: string | null;
          provider_subscription_id?: string | null;
          state?: string;
          expires_at?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          billing_interval?: string;
          provider?: string;
          provider_plan_id?: string | null;
          provider_subscription_id?: string | null;
          state?: string;
          expires_at?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "billing_checkout_sessions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      billing_webhook_events: {
        Row: {
          id: string;
          provider: string;
          provider_event_id: string;
          event_type: string;
          provider_subscription_id: string | null;
          subscription_id: string | null;
          occurred_at: string | null;
          payload_fingerprint: string;
          outcome: string;
          outcome_reason: string | null;
          received_at: string;
          processed_at: string | null;
        };
        Insert: {
          id?: string;
          provider: string;
          provider_event_id: string;
          event_type: string;
          provider_subscription_id?: string | null;
          subscription_id?: string | null;
          occurred_at?: string | null;
          payload_fingerprint: string;
          outcome: string;
          outcome_reason?: string | null;
          received_at?: string;
          processed_at?: string | null;
        };
        Update: {
          id?: string;
          provider?: string;
          provider_event_id?: string;
          event_type?: string;
          provider_subscription_id?: string | null;
          subscription_id?: string | null;
          occurred_at?: string | null;
          payload_fingerprint?: string;
          outcome?: string;
          outcome_reason?: string | null;
          received_at?: string;
          processed_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "billing_webhook_events_subscription_id_fkey";
            columns: ["subscription_id"];
            isOneToOne: false;
            referencedRelation: "subscriptions";
            referencedColumns: ["id"];
          },
        ];
      };
      billing_mutation_token_config: {
        Row: { singleton: boolean; token_value: string; configured_at: string };
        Insert: {
          singleton?: boolean;
          token_value: string;
          configured_at?: string;
        };
        Update: {
          singleton?: boolean;
          token_value?: string;
          configured_at?: string;
        };
        Relationships: [];
      };
      generated_answers: {
        Row: {
          id: string;
          user_id: string;
          subject_id: string;
          module_id: string;
          question: string;
          answer: string;
          marks: number | null;
          mode: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          subject_id: string;
          module_id: string;
          question: string;
          answer: string;
          marks?: number | null;
          mode: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          subject_id?: string;
          module_id?: string;
          question?: string;
          answer?: string;
          marks?: number | null;
          mode?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "generated_answers_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "generated_answers_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "generated_answers_module_id_fkey";
            columns: ["module_id"];
            isOneToOne: false;
            referencedRelation: "modules";
            referencedColumns: ["id"];
          },
        ];
      };
      quizzes: {
        Row: {
          id: string;
          user_id: string;
          subject_id: string;
          module_id: string;
          difficulty: string;
          question_count: number;
          quiz_data: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          subject_id: string;
          module_id: string;
          difficulty: string;
          question_count: number;
          quiz_data?: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          subject_id?: string;
          module_id?: string;
          difficulty?: string;
          question_count?: number;
          quiz_data?: Json;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "quizzes_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quizzes_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quizzes_module_id_fkey";
            columns: ["module_id"];
            isOneToOne: false;
            referencedRelation: "modules";
            referencedColumns: ["id"];
          },
        ];
      };
      quiz_attempts: {
        Row: {
          id: string;
          quiz_id: string;
          user_id: string;
          score: number;
          total_questions: number;
          answers: Json;
          completed_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          quiz_id: string;
          user_id: string;
          score?: number;
          total_questions: number;
          answers?: Json;
          completed_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          quiz_id?: string;
          user_id?: string;
          score?: number;
          total_questions?: number;
          answers?: Json;
          completed_at?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "quiz_attempts_quiz_id_fkey";
            columns: ["quiz_id"];
            isOneToOne: false;
            referencedRelation: "quizzes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quiz_attempts_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      saved_answers: {
        Row: {
          id: string;
          user_id: string;
          generated_answer_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          generated_answer_id: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          generated_answer_id?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "saved_answers_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "saved_answers_generated_answer_id_fkey";
            columns: ["generated_answer_id"];
            isOneToOne: false;
            referencedRelation: "generated_answers";
            referencedColumns: ["id"];
          },
        ];
      };
      document_sources: {
        Row: {
          id: string;
          scheme_id: string;
          branch_id: string;
          semester_id: string;
          subject_id: string | null;
          module_id: string | null;
          document_type: string;
          title: string;
          original_filename: string;
          description: string | null;
          admin_notes: string | null;
          storage_provider: string;
          storage_key: string;
          file_size: number;
          mime_type: string;
          sha256: string | null;
          exam_session: string | null;
          exam_year: number | null;
          source_type: string;
          source_name: string | null;
          source_url: string | null;
          publication_status: string;
          processing_status: string;
          analysis_enabled: boolean;
          resource_access: string;
          error_message: string | null;
          uploaded_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          scheme_id: string;
          branch_id: string;
          semester_id: string;
          subject_id?: string | null;
          module_id?: string | null;
          document_type: string;
          title: string;
          original_filename: string;
          description?: string | null;
          admin_notes?: string | null;
          storage_provider?: string;
          storage_key: string;
          file_size: number;
          mime_type?: string;
          sha256?: string | null;
          exam_session?: string | null;
          exam_year?: number | null;
          source_type?: string;
          source_name?: string | null;
          source_url?: string | null;
          publication_status?: string;
          processing_status?: string;
          analysis_enabled?: boolean;
          resource_access?: string;
          error_message?: string | null;
          uploaded_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          scheme_id?: string;
          branch_id?: string;
          semester_id?: string;
          subject_id?: string | null;
          module_id?: string | null;
          document_type?: string;
          title?: string;
          original_filename?: string;
          description?: string | null;
          admin_notes?: string | null;
          storage_provider?: string;
          storage_key?: string;
          file_size?: number;
          mime_type?: string;
          sha256?: string | null;
          exam_session?: string | null;
          exam_year?: number | null;
          source_type?: string;
          source_name?: string | null;
          source_url?: string | null;
          publication_status?: string;
          processing_status?: string;
          analysis_enabled?: boolean;
          resource_access?: string;
          error_message?: string | null;
          uploaded_by?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "document_sources_scheme_id_fkey";
            columns: ["scheme_id"];
            isOneToOne: false;
            referencedRelation: "schemes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "document_sources_branch_id_fkey";
            columns: ["branch_id"];
            isOneToOne: false;
            referencedRelation: "branches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "document_sources_semester_id_fkey";
            columns: ["semester_id"];
            isOneToOne: false;
            referencedRelation: "semesters";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "document_sources_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "document_sources_module_id_fkey";
            columns: ["module_id"];
            isOneToOne: false;
            referencedRelation: "modules";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "document_sources_uploaded_by_fkey";
            columns: ["uploaded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      document_extractions: {
        Row: {
          id: string;
          document_id: string;
          extraction_status: string;
          extraction_method: string | null;
          extracted_text: string | null;
          page_count: number | null;
          character_count: number;
          word_count: number;
          language: string | null;
          text_quality_score: number | null;
          ocr_pages: number | null;
          source_sha256: string | null;
          error_code: string | null;
          error_message: string | null;
          processed_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          document_id: string;
          extraction_status?: string;
          extraction_method?: string | null;
          extracted_text?: string | null;
          page_count?: number | null;
          character_count?: number;
          word_count?: number;
          language?: string | null;
          text_quality_score?: number | null;
          ocr_pages?: number | null;
          source_sha256?: string | null;
          error_code?: string | null;
          error_message?: string | null;
          processed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          document_id?: string;
          extraction_status?: string;
          extraction_method?: string | null;
          extracted_text?: string | null;
          page_count?: number | null;
          character_count?: number;
          word_count?: number;
          language?: string | null;
          text_quality_score?: number | null;
          ocr_pages?: number | null;
          source_sha256?: string | null;
          error_code?: string | null;
          error_message?: string | null;
          processed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "document_extractions_document_id_fkey";
            columns: ["document_id"];
            isOneToOne: true;
            referencedRelation: "document_sources";
            referencedColumns: ["id"];
          },
        ];
      };
      important_question_generations: {
        Row: {
          id: string;
          scheme_id: string;
          branch_id: string;
          semester_id: string;
          subject_id: string;
          requested_by: string | null;
          status: string;
          model_provider: string | null;
          model_name: string | null;
          source_document_count: number;
          syllabus_document_count: number;
          pyq_document_count: number;
          question_count: number;
          skipped_duplicate_count: number;
          input_hash: string;
          prompt_version: string;
          analysis_summary: string | null;
          error_code: string | null;
          created_at: string;
          completed_at: string | null;
        };
        Insert: {
          id?: string;
          scheme_id: string;
          branch_id: string;
          semester_id: string;
          subject_id: string;
          requested_by?: string | null;
          status?: string;
          model_provider?: string | null;
          model_name?: string | null;
          source_document_count?: number;
          syllabus_document_count?: number;
          pyq_document_count?: number;
          question_count?: number;
          skipped_duplicate_count?: number;
          input_hash: string;
          prompt_version: string;
          analysis_summary?: string | null;
          error_code?: string | null;
          created_at?: string;
          completed_at?: string | null;
        };
        Update: {
          status?: string;
          model_provider?: string | null;
          model_name?: string | null;
          source_document_count?: number;
          syllabus_document_count?: number;
          pyq_document_count?: number;
          question_count?: number;
          skipped_duplicate_count?: number;
          analysis_summary?: string | null;
          error_code?: string | null;
          completed_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "important_question_generations_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id"];
          },
        ];
      };
      important_questions: {
        Row: {
          id: string;
          scheme_id: string;
          branch_id: string;
          semester_id: string;
          subject_id: string;
          module_id: string;
          question: string;
          marks: number | null;
          priority: string;
          source_type: string;
          source_document_id: string | null;
          generation_run_id: string | null;
          ai_confidence: number | null;
          evidence: string | null;
          admin_notes: string | null;
          publication_status: string;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          scheme_id: string;
          branch_id: string;
          semester_id: string;
          subject_id: string;
          module_id: string;
          question: string;
          marks?: number | null;
          priority: string;
          source_type: string;
          source_document_id?: string | null;
          generation_run_id?: string | null;
          ai_confidence?: number | null;
          evidence?: string | null;
          admin_notes?: string | null;
          publication_status?: string;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          module_id?: string;
          question?: string;
          marks?: number | null;
          priority?: string;
          admin_notes?: string | null;
          publication_status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "important_questions_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "important_questions_module_id_fkey";
            columns: ["module_id"];
            isOneToOne: false;
            referencedRelation: "modules";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "important_questions_generation_run_id_fkey";
            columns: ["generation_run_id"];
            isOneToOne: false;
            referencedRelation: "important_question_generations";
            referencedColumns: ["id"];
          },
        ];
      };
      pyq_collections: {
        Row: {
          id: string;
          branch_id: string;
          exam_year: number;
          exam_session: string;
          title: string;
          description: string | null;
          publication_status: string;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          branch_id: string;
          exam_year: number;
          exam_session: string;
          title: string;
          description?: string | null;
          publication_status?: string;
          created_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          branch_id?: string;
          exam_year?: number;
          exam_session?: string;
          title?: string;
          description?: string | null;
          publication_status?: string;
          created_by?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pyq_collections_branch_id_fkey";
            columns: ["branch_id"];
            isOneToOne: false;
            referencedRelation: "branches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pyq_collections_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      pyq_extraction_jobs: {
        Row: {
          id: string;
          pyq_file_id: string;
          status: string;
          attempt_count: number;
          started_at: string | null;
          completed_at: string | null;
          error_code: string | null;
          error_message: string | null;
          extractor_version: string;
          source_checksum: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          pyq_file_id: string;
          status?: string;
          attempt_count?: number;
          started_at?: string | null;
          completed_at?: string | null;
          error_code?: string | null;
          error_message?: string | null;
          extractor_version: string;
          source_checksum?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          pyq_file_id?: string;
          status?: string;
          attempt_count?: number;
          started_at?: string | null;
          completed_at?: string | null;
          error_code?: string | null;
          error_message?: string | null;
          extractor_version?: string;
          source_checksum?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pyq_extraction_jobs_pyq_file_id_fkey";
            columns: ["pyq_file_id"];
            isOneToOne: false;
            referencedRelation: "pyq_files";
            referencedColumns: ["id"];
          },
        ];
      };
      pyq_questions: {
        Row: {
          id: string;
          pyq_file_id: string;
          extraction_job_id: string;
          question_number: number | null;
          section: string | null;
          question_label: string;
          question_text: string;
          marks: number | null;
          page_start: number | null;
          page_end: number | null;
          extraction_state: string;
          extraction_confidence: number;
          source_text_hash: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          pyq_file_id: string;
          extraction_job_id: string;
          question_number?: number | null;
          section?: string | null;
          question_label: string;
          question_text: string;
          marks?: number | null;
          page_start?: number | null;
          page_end?: number | null;
          extraction_state?: string;
          extraction_confidence?: number;
          source_text_hash: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          pyq_file_id?: string;
          extraction_job_id?: string;
          question_number?: number | null;
          section?: string | null;
          question_label?: string;
          question_text?: string;
          marks?: number | null;
          page_start?: number | null;
          page_end?: number | null;
          extraction_state?: string;
          extraction_confidence?: number;
          source_text_hash?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pyq_questions_pyq_file_id_fkey";
            columns: ["pyq_file_id"];
            isOneToOne: false;
            referencedRelation: "pyq_files";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pyq_questions_extraction_job_id_fkey";
            columns: ["extraction_job_id"];
            isOneToOne: false;
            referencedRelation: "pyq_extraction_jobs";
            referencedColumns: ["id"];
          },
        ];
      };
      pyq_files: {
        Row: {
          id: string;
          collection_id: string;
          original_filename: string;
          title: string | null;
          storage_provider: string;
          storage_key: string;
          mime_type: string;
          file_size: number;
          checksum: string;
          publication_status: string;
          scheme_id: string | null;
          semester_id: string | null;
          subject_id: string | null;
          subject_code: string | null;
          source_name: string | null;
          description: string | null;
          uploaded_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          collection_id: string;
          original_filename: string;
          title?: string | null;
          storage_provider?: string;
          storage_key: string;
          mime_type?: string;
          file_size: number;
          checksum: string;
          publication_status?: string;
          scheme_id?: string | null;
          semester_id?: string | null;
          subject_id?: string | null;
          subject_code?: string | null;
          source_name?: string | null;
          description?: string | null;
          uploaded_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          collection_id?: string;
          original_filename?: string;
          title?: string | null;
          storage_provider?: string;
          storage_key?: string;
          mime_type?: string;
          file_size?: number;
          checksum?: string;
          publication_status?: string;
          scheme_id?: string | null;
          semester_id?: string | null;
          subject_id?: string | null;
          subject_code?: string | null;
          source_name?: string | null;
          description?: string | null;
          uploaded_by?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pyq_files_collection_id_fkey";
            columns: ["collection_id"];
            isOneToOne: false;
            referencedRelation: "pyq_collections";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pyq_files_scheme_id_fkey";
            columns: ["scheme_id"];
            isOneToOne: false;
            referencedRelation: "schemes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pyq_files_semester_id_fkey";
            columns: ["semester_id"];
            isOneToOne: false;
            referencedRelation: "semesters";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pyq_files_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pyq_files_uploaded_by_fkey";
            columns: ["uploaded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      /** Phase 26 — safe projection of the caller's subscription lifecycle. */
      my_subscription_status: {
        Row: {
          plan: string;
          billing_interval: string | null;
          status: string;
          starts_at: string;
          ends_at: string;
          cancel_at_period_end: boolean;
          cancelled_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Relationships: [];
      };
      /** Phase 27 — database-role-gated subscription diagnostics; no mutation path. */
      admin_billing_subscriptions: {
        Row: {
          id: string;
          user_id: string;
          user_name: string | null;
          user_email: string | null;
          plan: string;
          billing_interval: string | null;
          provider: string;
          provider_subscription_id: string;
          provider_plan_id: string | null;
          status: string;
          provider_status: string | null;
          starts_at: string;
          ends_at: string;
          cancel_at_period_end: boolean;
          cancelled_at: string | null;
          checkout_verified_at: string | null;
          last_provider_event_id: string | null;
          last_provider_event_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Relationships: [];
      };
      /** Phase 25 — safe projection for the request owner; no internal notes. */
      student_support_requests: {
        Row: {
          id: string;
          request_type: string;
          title: string;
          description: string;
          status: string;
          priority: string;
          student_visible_response: string | null;
          bug_expected_behavior: string | null;
          bug_reproduction_details: string | null;
          feature_why_useful: string | null;
          resource_type: string | null;
          requested_session: string | null;
          requested_year: number | null;
          resolved_at: string | null;
          closed_at: string | null;
          created_at: string;
          updated_at: string;
          scheme_name: string | null;
          branch_name: string | null;
          semester_number: number | null;
          subject_name: string | null;
          subject_code: string | null;
          module_name: string | null;
          module_number: number | null;
        };
        Relationships: [];
      };
      /** Phase 25 — admin-only projection, including internal working notes. */
      admin_support_requests: {
        Row: {
          id: string;
          user_id: string;
          request_type: string;
          title: string;
          description: string;
          status: string;
          priority: string;
          student_visible_response: string | null;
          internal_note: string | null;
          bug_expected_behavior: string | null;
          bug_reproduction_details: string | null;
          feature_why_useful: string | null;
          resource_type: string | null;
          scheme_id: string | null;
          branch_id: string | null;
          semester_id: string | null;
          subject_id: string | null;
          module_id: string | null;
          requested_session: string | null;
          requested_year: number | null;
          resolved_at: string | null;
          closed_at: string | null;
          created_at: string;
          updated_at: string;
          requester_name: string | null;
          requester_email: string | null;
          scheme_name: string | null;
          branch_name: string | null;
          semester_number: number | null;
          subject_name: string | null;
          subject_code: string | null;
          module_name: string | null;
          module_number: number | null;
        };
        Relationships: [];
      };
      /** Phase 11A.1 — student-safe, self-authorizing projection of document_sources. */
      student_documents: {
        Row: {
          id: string;
          scheme_id: string;
          branch_id: string;
          semester_id: string;
          subject_id: string | null;
          module_id: string | null;
          document_type: string;
          title: string;
          description: string | null;
          mime_type: string;
          file_size: number;
          exam_session: string | null;
          exam_year: number | null;
          source_type: string;
          source_name: string | null;
          created_at: string;
          updated_at: string;
          resource_access: string;
        };
        Relationships: [
          {
            foreignKeyName: "document_sources_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "document_sources_module_id_fkey";
            columns: ["module_id"];
            isOneToOne: false;
            referencedRelation: "modules";
            referencedColumns: ["id"];
          },
        ];
      };

      /** Phase 33 — student-safe PYQ collections; all active branches are browseable. */
      student_pyq_collections: {
        Row: {
          id: string;
          branch_id: string;
          branch_code: string;
          branch_name: string;
          exam_year: number;
          exam_session: string;
          title: string;
          description: string | null;
          created_at: string;
          updated_at: string;
          file_count: number;
        };
        Relationships: [];
      };
      /** Phase 33 — student-safe PYQ files; no private storage keys or checksums. */
      student_pyq_files: {
        Row: {
          id: string;
          collection_id: string;
          branch_id: string;
          branch_code: string;
          branch_name: string;
          exam_year: number;
          exam_session: string;
          collection_title: string;
          original_filename: string;
          title: string | null;
          mime_type: string;
          file_size: number;
          scheme_id: string | null;
          scheme_name: string | null;
          semester_id: string | null;
          semester_number: number | null;
          subject_id: string | null;
          subject_name: string | null;
          subject_code: string | null;
          source_name: string | null;
          description: string | null;
          created_at: string;
          updated_at: string;
        };
        Relationships: [];
      };
      /** Phase 36 — student-safe verified extracted PYQ questions; no storage keys or extraction errors. */
      student_pyq_questions: {
        Row: {
          id: string;
          pyq_file_id: string;
          question_number: number | null;
          section: string | null;
          question_label: string;
          question_text: string;
          marks: number | null;
          page_start: number | null;
          page_end: number | null;
          source_text_hash: string;
          created_at: string;
          updated_at: string;
          collection_id: string;
          branch_id: string;
          branch_code: string;
          branch_name: string;
          exam_year: number;
          exam_session: string;
          collection_title: string;
          scheme_id: string | null;
          scheme_name: string | null;
          semester_id: string | null;
          semester_number: number | null;
          subject_id: string | null;
          subject_name: string | null;
          subject_code: string | null;
        };
        Relationships: [];
      };
      /** Phase 11C — student-safe, self-authorizing projection of important_questions. */
      student_important_questions: {
        Row: {
          id: string;
          scheme_id: string;
          branch_id: string;
          semester_id: string;
          subject_id: string;
          module_id: string;
          question: string;
          marks: number | null;
          priority: string;
          created_at: string;
          updated_at: string;
        };
        Relationships: [
          {
            foreignKeyName: "important_questions_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "important_questions_module_id_fkey";
            columns: ["module_id"];
            isOneToOne: false;
            referencedRelation: "modules";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Functions: {
      is_admin: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      get_my_entitlement_state: {
        Args: Record<PropertyKey, never>;
        Returns: {
          subscription_plan: string | null;
          subscription_status: string | null;
          subscription_starts_at: string | null;
          subscription_ends_at: string | null;
        }[];
      };
      billing_claim_checkout: {
        Args: { p_billing_interval: string };
        Returns: {
          checkout_session_id: string;
          checkout_state: string;
          provider_subscription_id: string | null;
          subscription_status: string | null;
        }[];
      };
      billing_abandon_unprepared_checkout: {
        Args: { p_checkout_session_id: string };
        Returns: boolean;
      };
      billing_set_checkout_plan: {
        Args: { p_checkout_session_id: string; p_provider_plan_id: string };
        Returns: boolean;
      };
      billing_attach_checkout_subscription: {
        Args: {
          p_checkout_session_id: string;
          p_provider_subscription_id: string;
          p_provider_plan_id: string;
        };
        Returns: {
          provider_subscription_id: string;
          subscription_status: string;
        }[];
      };
      billing_get_checkout_subscription: {
        Args: { p_checkout_session_id: string };
        Returns: {
          provider_subscription_id: string;
          provider_plan_id: string;
          billing_interval: string;
          subscription_status: string;
        }[];
      };
      billing_get_manageable_subscription: {
        Args: Record<PropertyKey, never>;
        Returns: {
          provider_subscription_id: string;
          provider_plan_id: string;
          billing_interval: string;
          subscription_status: string;
        }[];
      };
      billing_mutation_token_is_configured: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      billing_apply_razorpay_event: {
        Args: {
          p_provider_event_id: string;
          p_raw_body: string;
          p_mutation_token: string;
        };
        Returns: string;
      };
      get_student_document_key: {
        Args: { doc_id: string };
        Returns: string | null;
      };

      get_student_pyq_file_key: {
        Args: { p_file_id: string };
        Returns: string | null;
      };
      current_pyq_extractor_version: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      claim_pyq_extraction_job: {
        Args: { p_file_id: string; p_extractor_version: string; p_source_checksum: string; p_force_replace?: boolean };
        Returns: (Database["public"]["Tables"]["pyq_extraction_jobs"]["Row"] & { claim_result: string })[];
      };
      complete_pyq_extraction_job: {
        Args: { p_job_id: string; p_status: string; p_error_code?: string | null; p_error_message?: string | null; p_source_checksum: string; p_questions?: Json };
        Returns: Database["public"]["Tables"]["pyq_extraction_jobs"]["Row"];
      };
      get_student_pyq_filter_counts: {
        Args: {
          p_branch_id?: string | null;
          p_exam_year?: number | null;
          p_exam_session?: string | null;
          p_scheme_id?: string | null;
          p_semester_id?: string | null;
          p_subject_id?: string | null;
          p_subject_code?: string | null;
        };
        Returns: { facet: string; value: string; label: string; count: number }[];
      };
      get_student_pyq_analytics: {
        Args: {
          p_branch_id?: string | null;
          p_scheme_id?: string | null;
          p_semester_id?: string | null;
          p_subject_id?: string | null;
        };
        Returns: { facet: string; value: string; label: string; count: number }[];
      };
      get_student_pyq_question_analytics: {
        Args: {
          p_branch_id?: string | null;
          p_scheme_id?: string | null;
          p_semester_id?: string | null;
          p_subject_id?: string | null;
        };
        Returns: { facet: string; value: string; label: string; count: number }[];
      };
      get_admin_pyq_analytics: {
        Args: Record<PropertyKey, never>;
        Returns: { facet: string; value: string; label: string; count: number }[];
      };
      pyq_entity_dependents: {
        Args: { p_kind: string; p_id: string };
        Returns: { dependent: string; count: number }[];
      };
      delete_pyq_collection: {
        Args: { p_collection_id: string };
        Returns: undefined;
      };
      delete_pyq_file: {
        Args: { p_file_id: string };
        Returns: { storage_key: string; original_filename: string }[];
      };
      create_academic_result: {
        Args: {
          p_scheme_id: string;
          p_semester_number: number;
          p_subjects: Json;
        };
        Returns: Database["public"]["Tables"]["academic_results"]["Row"];
      };
      update_academic_result: {
        Args: {
          p_result_id: string;
          p_expected_version: number;
          p_scheme_id: string;
          p_semester_number: number;
          p_subjects: Json;
        };
        Returns: Database["public"]["Tables"]["academic_results"]["Row"] | null;
      };
      reorder_subject_modules: {
        Args: { p_subject_id: string; p_ordered_ids: string[] };
        Returns: undefined;
      };
      academic_entity_dependents: {
        Args: { p_kind: string; p_id: string };
        Returns: { dependent: string; count: number }[];
      };
      delete_academic_entity: {
        Args: { p_kind: string; p_id: string };
        Returns: undefined;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

// ---------------------------------------------------------------------------
// Helpers (same names / semantics as the Supabase CLI output)
// ---------------------------------------------------------------------------

type PublicSchema = Database["public"];

export type Tables<T extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][T]["Row"];

export type TablesInsert<T extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][T]["Insert"];

export type TablesUpdate<T extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][T]["Update"];
