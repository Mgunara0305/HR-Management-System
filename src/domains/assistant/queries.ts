import "server-only";

import { getServerSupabase } from "@/lib/database/server";
import { AppError } from "@/lib/errors";

/**
 * The HR assistant (Phase 8).
 *
 * The assistant is a router over a fixed set of database functions, not a
 * model with a database connection. That is the whole design.
 *
 * A language model can be placed in front of this layer to phrase the question
 * and the answer more naturally, and the architecture leaves room for exactly
 * that — but none of the safety properties depend on it, because the model
 * would only ever be choosing between the same tools this file can see. There
 * is no tool that returns a person's pay, medical detail, disciplinary record,
 * grievance or whistleblowing involvement, so no prompt can produce one.
 *
 * The three properties that matter, and where each is enforced:
 *
 *   1. It cannot see what you cannot see. Every tool is SECURITY INVOKER, so
 *      row level security evaluates as the signed-in user. Enforced in the
 *      database, not here.
 *   2. Restricted categories are absent rather than filtered. `ai_accessible`
 *      is false for pay, medical, discipline, grievance and whistleblowing, so
 *      `ai_available_tools()` never lists them.
 *   3. It does not decide anything about a person. No tool ranks, scores or
 *      recommends an individual, and `ai_check_request` declines the question
 *      as a backstop.
 */

export interface AssistantTool {
  code: string;
  name: string;
  description: string;
  dataCategory: string;
  parameters: Record<string, string>;
}

export interface AssistantFigure {
  measure: string;
  value: number;
  scope: string;
  asOf: string | null;
  definition: string;
}

export interface AssistantAnswer {
  answered: boolean;
  refused: boolean;
  refusalCategory: string | null;
  message: string;
  toolCode: string | null;
  toolName: string | null;
  dataCategory: string | null;
  figures: AssistantFigure[];
}

export async function availableTools(): Promise<AssistantTool[]> {
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.rpc("ai_available_tools");
  if (error) throw new AppError("INTERNAL_ERROR", error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((t) => ({
    code: t.code as string,
    name: t.name as string,
    description: t.description as string,
    dataCategory: t.data_category as string,
    parameters: (t.parameters ?? {}) as Record<string, string>,
  }));
}

export interface ConversationSummary {
  id: string;
  title: string | null;
  startedAt: string;
  lastMessageAt: string | null;
  messageCount: number;
}

export async function listConversations(
  limit = 20,
): Promise<ConversationSummary[]> {
  const supabase = await getServerSupabase();
  const { data, error } = await supabase
    .from("ai_conversations")
    .select("id, title, started_at, last_message_at, ai_messages(count)")
    .eq("is_archived", false)
    .order("started_at", { ascending: false })
    .limit(limit);
  if (error) throw new AppError("INTERNAL_ERROR", error.message);
  return (data ?? []).map((c) => ({
    id: c.id,
    title: c.title,
    startedAt: c.started_at,
    lastMessageAt: c.last_message_at,
    messageCount:
      (c.ai_messages as unknown as { count: number }[] | null)?.[0]?.count ?? 0,
  }));
}

export interface ConversationMessage {
  id: string;
  role: string;
  content: string;
  refused: boolean;
  refusalReason: string | null;
  provenance: Record<string, unknown> | null;
  dataCategories: string[] | null;
  createdAt: string;
}

export async function getConversation(
  id: string,
): Promise<ConversationMessage[]> {
  const supabase = await getServerSupabase();
  const { data, error } = await supabase
    .from("ai_messages")
    .select(
      "id, role, content, refused, refusal_reason, provenance, data_categories, created_at",
    )
    .eq("conversation_id", id)
    .order("created_at");
  if (error) throw new AppError("INTERNAL_ERROR", error.message);
  return (data ?? []).map((m) => ({
    id: m.id,
    role: m.role,
    content: m.content,
    refused: m.refused,
    refusalReason: m.refusal_reason,
    provenance: m.provenance as Record<string, unknown> | null,
    dataCategories: m.data_categories,
    createdAt: m.created_at,
  }));
}
