"use client";

import { useState, useTransition } from "react";
import { Send, ShieldAlert, Info } from "lucide-react";
import { toast } from "sonner";

import { askAssistantAction } from "@/domains/assistant/actions";
import type { AssistantFigure } from "@/domains/assistant/queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

interface Turn {
  question: string;
  message: string;
  refused: boolean;
  refusalCategory: string | null;
  toolName: string | null;
  dataCategory: string | null;
  figures: AssistantFigure[];
}

/**
 * The assistant console.
 *
 * Every answer is shown with the tool that produced it and the definition of
 * each figure. That is not decoration — a headcount is meaningless until you
 * know whether it counts people or full-time equivalents, and an answer whose
 * derivation is hidden cannot be challenged by the person it is about.
 */
export function AssistantConsole({
  suggestions,
  hasTools,
}: {
  suggestions: string[];
  hasTools: boolean;
}) {
  const [question, setQuestion] = useState("");
  const [conversationId, setConversationId] = useState<string | undefined>();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, startTransition] = useTransition();

  const ask = (text: string) => {
    const q = text.trim();
    if (q.length < 2) return;

    startTransition(async () => {
      const result = await askAssistantAction({
        question: q,
        conversationId,
      });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setConversationId(result.data.conversationId);
      setTurns((prev) => [
        ...prev,
        {
          question: q,
          message: result.data.message,
          refused: result.data.refused,
          refusalCategory: result.data.refusalCategory,
          toolName: result.data.toolName,
          dataCategory: result.data.dataCategory,
          figures: result.data.figures,
        },
      ]);
      setQuestion("");
    });
  };

  return (
    <div className="flex min-h-[28rem] flex-col">
      <div className="flex-1 space-y-6">
        {turns.length === 0 ? (
          <div className="rounded-lg border border-dashed p-6">
            <p className="text-sm text-muted-foreground">
              {hasTools
                ? "Ask about headcount, leave, safety or training — within what you already have access to."
                : "There is nothing the assistant can answer for you at the moment."}
            </p>
            {hasTools && suggestions.length > 0 ? (
              <div className="mt-4 flex flex-wrap gap-2">
                {EXAMPLES.map((example) => (
                  <Button
                    key={example}
                    variant="outline"
                    size="sm"
                    onClick={() => ask(example)}
                    disabled={pending}
                  >
                    {example}
                  </Button>
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          turns.map((turn, i) => (
            <div key={i} className="space-y-3">
              <p className="font-medium">{turn.question}</p>

              <div
                className={
                  turn.refused
                    ? "rounded-lg border border-[var(--status-warn)]/40 bg-[var(--status-warn-surface)] p-4"
                    : "rounded-lg border p-4"
                }
              >
                {turn.refused ? (
                  <div className="mb-2 flex items-center gap-2 text-sm font-medium text-[var(--status-warn)]">
                    <ShieldAlert className="size-4" />
                    Declined — {turn.refusalCategory?.replaceAll("_", " ")}
                  </div>
                ) : null}

                <p className="whitespace-pre-wrap text-sm">{turn.message}</p>

                {turn.figures.length > 0 ? (
                  <dl className="mt-4 space-y-3 border-t pt-4">
                    {turn.figures.map((f) => (
                      <div key={f.measure}>
                        <dt className="flex items-baseline justify-between gap-3 text-sm">
                          <span>{f.measure}</span>
                          <span className="font-semibold tabular-nums">
                            {Number.isInteger(f.value)
                              ? f.value
                              : f.value.toFixed(2)}
                          </span>
                        </dt>
                        <dd className="mt-1 flex gap-1.5 text-xs text-muted-foreground">
                          <Info className="mt-0.5 size-3 shrink-0" />
                          <span>{f.definition}</span>
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : null}

                {turn.toolName ? (
                  <p className="mt-4 flex flex-wrap items-center gap-2 border-t pt-3 text-xs text-muted-foreground">
                    <span>Answered using</span>
                    <Badge variant="secondary" className="font-normal">
                      {turn.toolName}
                    </Badge>
                    {turn.dataCategory ? (
                      <Badge variant="outline" className="font-normal">
                        {turn.dataCategory}
                      </Badge>
                    ) : null}
                    <span>— evaluated as you, under your own access.</span>
                  </p>
                ) : null}
              </div>
            </div>
          ))
        )}
      </div>

      <form
        className="mt-6 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
        }}
      >
        <Input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask a question…"
          disabled={pending || !hasTools}
          aria-label="Ask the assistant"
          maxLength={500}
        />
        <Button type="submit" disabled={pending || !hasTools}>
          <Send className="mr-2 size-4" />
          {pending ? "Asking…" : "Ask"}
        </Button>
      </form>
    </div>
  );
}

const EXAMPLES = [
  "How many people work here?",
  "How much leave has been taken this year?",
  "Any safety incidents recently?",
  "What certificates are expiring?",
];
