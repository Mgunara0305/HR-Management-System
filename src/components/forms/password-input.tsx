"use client";

import { Eye, EyeOff } from "lucide-react";
import * as React from "react";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * A password field with a reveal toggle.
 *
 * Typing a password you cannot see is the main reason people get locked out,
 * and on a phone it is most of the reason. Revealing it is a deliberate act by
 * the person already holding the password, on their own screen.
 *
 * Three details that matter:
 *
 * `type="button"` — inside a form, a button with no type submits it. Without
 * this, revealing the password attempts a sign-in with whatever is typed so far.
 *
 * The toggle is not in the tab order (`tabIndex={-1}`). Tabbing from the
 * password field should reach the submit button, which is what someone typing a
 * password expects next. It stays reachable by pointer, and by keyboard through
 * the browser's own controls.
 *
 * The state is announced rather than implied by the icon: `aria-pressed` for
 * the toggle's state and a label that says what the button will do.
 */
function PasswordInput({
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "type">) {
  const [revealed, setRevealed] = React.useState(false);
  const Icon = revealed ? EyeOff : Eye;

  return (
    <div className="relative">
      <Input
        {...props}
        type={revealed ? "text" : "password"}
        // Room for the button, so a long password does not run underneath it.
        className={cn("pr-9", className)}
      />
      <button
        type="button"
        tabIndex={-1}
        onClick={() => setRevealed((v) => !v)}
        aria-pressed={revealed}
        aria-label={revealed ? "Hide password" : "Show password"}
        title={revealed ? "Hide password" : "Show password"}
        className="absolute inset-y-0 right-0 flex w-9 items-center justify-center rounded-r-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <Icon className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}

export { PasswordInput };
