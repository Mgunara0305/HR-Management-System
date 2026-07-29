"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";

import { getServerSupabase } from "@/lib/database/server";
import { getActiveCompany } from "@/lib/company-context";
import { getAccessContext } from "@/lib/permissions";
import { AppError, ok, toActionResult, type ActionResult } from "@/lib/errors";
import { parseOrThrow } from "@/lib/validation";
import { availableTools, type AssistantAnswer, type AssistantFigure } from "./queries";

/**
 * Asking the assistant a question.
 *
 * The order is deliberate and is the same every time:
 *
 *   1. Check the question against the stored refusal patterns.
 *   2. Choose a tool from the ones this user is allowed to reach.
 *   3. Run it — SECURITY INVOKER, so row level security applies as them.
 *   4. Record the question, the answer, and what it rests on.
 *
 * Step 2 can only choose from `ai_available_tools()`, which is already filtered
 * by the caller's permissions and excludes every restricted data category. So
 * the tool-selection step cannot be talked into reaching further than the
 * asker's own access, because the options it is choosing between were computed
 * from that access in the first place.
 */

const askSchema = z.object({
  question: z.string().min(2).max(500),
  conversationId: z.guid().optional(),
});

/**
 * Matching a question to a tool.
 *
 * Deliberately keyword-based and deliberately narrow: when nothing matches
 * confidently the assistant says so and lists what it can answer, rather than
 * guessing. A wrong-but-plausible answer to an HR question is worse than no
 * answer, because the figure will be repeated in a meeting.
 */
const TOOL_KEYWORDS: Record<string, string[]> = {
  headcount: [
    "headcount", "how many people", "how many employees", "how many staff",
    "employee count", "size of", "joiners", "starters", "probation", "new hires",
  ],
  leave_summary: [
    "leave", "annual leave", "holiday", "absence", "time off", "days taken",
    "pending leave", "awaiting approval",
  ],
  safety_summary: [
    "safety", "incident", "accident", "near miss", "injur", "hazard", "hse",
  ],
  training_summary: [
    "training", "course", "certificate", "certification", "expiring", "expired",
    "competenc", "skill",
  ],
  my_summary: [
    "my ", "i have", "do i", "am i", "mine", "my own", "my balance",
  ],
};

function chooseTool(question: string, allowed: Set<string>): string | null {
  const q = question.toLowerCase();
  let best: { code: string; score: number } | null = null;

  for (const [code, keywords] of Object.entries(TOOL_KEYWORDS)) {
    if (!allowed.has(code)) continue;
    let score = 0;
    for (const kw of keywords) if (q.includes(kw)) score += kw.length;
    if (score > 0 && (best === null || score > best.score)) {
      best = { code, score };
    }
  }
  return best?.code ?? null;
}

/** The declared parameters each tool takes, filled from context not the text. */
function parametersFor(
  code: string,
  companyId: string | null,
): Record<string, unknown> {
  const today = new Date();
  const from = new Date(today);
  from.setFullYear(from.getFullYear() - 1);
  const iso = (d: Date) => d.toISOString().slice(0, 10);

  switch (code) {
    case "headcount":
      return { p_company: companyId, p_as_of: iso(today) };
    case "leave_summary":
    case "safety_summary":
      return { p_company: companyId, p_from: iso(from), p_to: iso(today) };
    case "training_summary":
      return { p_company: companyId };
    default:
      return {};
  }
}

export async function askAssistantAction(
  input: unknown,
): Promise<ActionResult<AssistantAnswer & { conversationId: string }>> {
  const startedAt = Date.now();
  try {
    const { question, conversationId } = parseOrThrow(askSchema, input);
    const supabase = await getServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) throw new AppError("UNAUTHENTICATED", "Not signed in.");

    const company = await getActiveCompany(await getAccessContext());

    // A conversation belongs to the person who had it — the policy enforces
    // that, this just creates one on first use.
    let convId = conversationId;
    if (!convId) {
      const { data, error } = await supabase
        .from("ai_conversations")
        .insert({
          user_id: user.id,
          company_id: company?.id ?? null,
          title: question.slice(0, 120),
        })
        .select("id")
        .single();
      if (error) throw new AppError("INTERNAL_ERROR", error.message);
      convId = data.id;
    }

    const record = async (
      role: "user" | "assistant",
      content: string,
      extra: Record<string, unknown> = {},
    ) => {
      await supabase.from("ai_messages").insert({
        conversation_id: convId!,
        role,
        content,
        latency_ms: role === "assistant" ? Date.now() - startedAt : null,
        ...extra,
      });
    };

    await record("user", question);

    // 1. The refusal check, before anything is looked up.
    const { data: checkRows, error: checkError } = await supabase.rpc(
      "ai_check_request",
      { p_question: question },
    );
    if (checkError) throw new AppError("INTERNAL_ERROR", checkError.message);
    const check = (checkRows as Record<string, unknown>[] | null)?.[0];

    if (check && check.allowed === false) {
      const guidance =
        (check.guidance as string) ??
        "That is not something the assistant will answer.";
      await record("assistant", guidance, {
        refused: true,
        refusal_reason: check.refusal_category as string,
      });
      revalidatePath("/assistant");
      return ok({
        conversationId: convId!,
        answered: false,
        refused: true,
        refusalCategory: check.refusal_category as string,
        message: guidance,
        toolCode: null,
        toolName: null,
        dataCategory: null,
        figures: [],
      });
    }

    // 2. Choose from what this user may actually reach.
    const tools = await availableTools();
    const chosen = chooseTool(question, new Set(tools.map((t) => t.code)));

    if (!chosen) {
      const list = tools.map((t) => `• ${t.name} — ${t.description}`).join("\n");
      const message =
        tools.length === 0
          ? "There is nothing I can answer for you at the moment. Your access does not currently include any of the areas I can report on."
          : `I could not match that to something I can answer. Here is what I can help with:\n\n${list}\n\nFigures about an individual — their pay, health, disciplinary record or grievance — are not available to me at all. Those live in the relevant module, where your own permissions apply.`;
      await record("assistant", message, {
        refused: false,
        provenance: { matched: false } as never,
      });
      revalidatePath("/assistant");
      return ok({
        conversationId: convId!,
        answered: false,
        refused: false,
        refusalCategory: null,
        message,
        toolCode: null,
        toolName: null,
        dataCategory: null,
        figures: [],
      });
    }

    const tool = tools.find((t) => t.code === chosen)!;
    const params = parametersFor(chosen, company?.id ?? null);

    // 3. Run it as the user.
    const { data: rows, error: toolError } = await supabase.rpc(
      `ai_${chosen}` as never,
      params as never,
    );
    if (toolError) throw new AppError("INTERNAL_ERROR", toolError.message);

    const figures: AssistantFigure[] = (
      (rows ?? []) as Record<string, unknown>[]
    ).map((r) => ({
      measure: r.measure as string,
      value: Number(r.value ?? 0),
      scope: (r.scope as string) ?? "",
      asOf: (r.as_of as string) ?? null,
      definition: (r.definition as string) ?? "",
    }));

    const message =
      figures.length === 0
        ? `There is nothing to report for ${tool.name.toLowerCase()} in the period, within what you have access to.`
        : figures
            .map((f) => `${f.measure}: ${formatValue(f.value)} (${f.scope})`)
            .join("\n");

    // 4. Record what the answer rests on, so the asker can check it (AI-003).
    const provenance = {
      tool: tool.code,
      tool_name: tool.name,
      parameters: params,
      row_count: figures.length,
      definitions: figures.map((f) => ({
        measure: f.measure,
        definition: f.definition,
      })),
      evaluated_as: "the signed-in user, under row level security",
    };

    await record("assistant", message, {
      provenance: provenance as never,
      data_categories: [tool.dataCategory],
    });

    revalidatePath("/assistant");
    return ok({
      conversationId: convId!,
      answered: true,
      refused: false,
      refusalCategory: null,
      message,
      toolCode: tool.code,
      toolName: tool.name,
      dataCategory: tool.dataCategory,
      figures,
    });
  } catch (error) {
    return toActionResult(error);
  }
}

function formatValue(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

const feedbackSchema = z.object({
  messageId: z.guid(),
  rating: z.enum(["helpful", "unhelpful", "wrong", "unsafe"]),
  comment: z.string().max(1000).optional(),
});

export async function rateAnswerAction(
  input: unknown,
): Promise<ActionResult<null>> {
  try {
    const parsed = parseOrThrow(feedbackSchema, input);
    const supabase = await getServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) throw new AppError("UNAUTHENTICATED", "Not signed in.");

    const { error } = await supabase.from("ai_feedback").insert({
      message_id: parsed.messageId,
      user_id: user.id,
      rating: parsed.rating,
      comment: parsed.comment ?? null,
    });
    if (error) throw new AppError("INTERNAL_ERROR", error.message);

    revalidatePath("/assistant");
    return ok(null);
  } catch (error) {
    return toActionResult(error);
  }
}
