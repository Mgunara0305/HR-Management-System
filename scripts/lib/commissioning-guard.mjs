/**
 * Evidence mode for the worked-example scripts.
 *
 * The five worked examples exist in two different roles, and conflating them
 * would be dangerous.
 *
 * In development they *construct* the conditions they test — commissioning
 * fictional rates inside a transaction that is rolled back — so the engine can
 * be exercised before any real figure exists. That is what they do today.
 *
 * As commissioning evidence they must do the opposite: assert that the rules
 * are genuinely commissioned and refuse to run otherwise. A worked example that
 * quietly fabricated an approved rate and then reported a pass would be the
 * single most misleading artefact in the sign-off pack — it would look exactly
 * like proof, and prove nothing.
 *
 * `--evidence` selects the second role. It refuses on any rule that is a
 * placeholder, a test record, still draft, verified but not approved, expired,
 * missing its source document, tampered with since approval, or overlapping
 * another rule of the same type.
 */

/**
 * @returns {Promise<{ok: boolean, problems: string[], rules: object[]}>}
 */
export async function checkCommissioned(client, ruleCodes = null) {
  const problems = [];

  const { rows: rules } = await client.query(
    `select r.code, r.rule_type, r.status, r.is_placeholder, r.is_test,
            r.environment_scope, r.effective_from, r.effective_to,
            r.source_document_id, r.source_reference, r.source_published_date,
            r.entered_by, r.verified_by, r.approved_by, r.approved_at,
            r.version, r.checksum,
            app.statutory_rule_tampered(r.id) as tampered,
            app.override_in_force(r.id) as override_in_force
     from public.statutory_rule_sets r
     where r.is_active
       and ($1::text[] is null or r.code = any($1))
     order by r.rule_type, r.code`,
    [ruleCodes],
  );

  if (rules.length === 0) {
    problems.push("No active statutory rules exist at all.");
  }

  for (const r of rules) {
    const at = `${r.code} (${r.rule_type})`;
    if (r.is_test) problems.push(`${at} is a test record — fictional configuration is not evidence.`);
    if (r.is_placeholder) problems.push(`${at} is still marked as a placeholder.`);
    if (r.status !== "approved") problems.push(`${at} is "${r.status}", not approved.`);
    if (r.tampered) problems.push(`${at} was edited after approval — its checksum no longer matches.`);
    if (!r.source_document_id) problems.push(`${at} has no source instrument attached.`);
    if (!r.source_published_date) problems.push(`${at} has no source publication date.`);
    if (!r.approved_at) problems.push(`${at} has no approval timestamp.`);
    if (r.override_in_force) {
      problems.push(
        `${at} was commissioned under an emergency override of separation of duties — ` +
          `permitted, but it must be stated on the evidence rather than passed over.`,
      );
    }
    if (r.effective_to !== null && new Date(r.effective_to) < new Date()) {
      problems.push(`${at} expired on ${r.effective_to}.`);
    }
    if (new Date(r.effective_from) > new Date()) {
      problems.push(`${at} does not take effect until ${r.effective_from}.`);
    }
  }

  // Two rules of the same type in force at once would both resolve, and the
  // engine would apply whichever it saw first.
  const { rows: overlaps } = await client.query(
    `select a.code as a_code, b.code as b_code, a.rule_type,
            coalesce(a.company_id::text, 'group') as scope
     from public.statutory_rule_sets a
     join public.statutory_rule_sets b
       on b.rule_type = a.rule_type
      and coalesce(b.company_id, '00000000-0000-0000-0000-000000000000')
          = coalesce(a.company_id, '00000000-0000-0000-0000-000000000000')
      and b.id > a.id
     where a.is_active and b.is_active
       and a.effective_from <= coalesce(b.effective_to, 'infinity'::date)
       and b.effective_from <= coalesce(a.effective_to, 'infinity'::date)`,
  );
  for (const o of overlaps) {
    problems.push(
      `${o.a_code} and ${o.b_code} are both ${o.rule_type} rules in force at the ` +
        `same time for the same scope — both would resolve.`,
    );
  }

  return { ok: problems.length === 0, problems, rules };
}

/**
 * Call at the top of a worked example when --evidence is passed. Exits non-zero
 * with the reasons rather than proceeding on fabricated configuration.
 */
export async function requireCommissioned(client, ruleCodes = null) {
  const { ok, problems, rules } = await checkCommissioned(client, ruleCodes);

  if (!ok) {
    console.error(
      "\nEVIDENCE MODE — refusing to run.\n\n" +
        "These scripts construct fictional rates when run normally, which is how\n" +
        "the engine is exercised before commissioning. As commissioning evidence\n" +
        "they must instead prove the real rules behave correctly, so they refuse\n" +
        "while anything is uncommissioned:\n",
    );
    for (const p of problems) console.error(`  • ${p}`);
    console.error(
      `\n${problems.length} problem(s). See docs/PAYROLL_COMMISSIONING_CHECKLIST.md.\n`,
    );
    await client.end();
    process.exit(1);
  }

  console.log("# Evidence mode — commissioned rules in force\n");
  console.log(
    "  Rule                 Type                  Effective    Version  Checksum",
  );
  console.log(
    "  --------------------------------------------------------------------------",
  );
  for (const r of rules) {
    console.log(
      `  ${r.code.padEnd(20)} ${r.rule_type.padEnd(21)} ${String(r.effective_from).slice(0, 10)}` +
        `   ${String(r.version).padStart(6)}  ${(r.checksum ?? "").slice(0, 12)}`,
    );
  }
  console.log();
  return rules;
}

export const EVIDENCE_MODE = process.argv.includes("--evidence");
