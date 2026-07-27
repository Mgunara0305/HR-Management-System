/**
 * Phase 2 live verification, part 4: the employee-creation path end to end
 * as a real company HR session (the same statements the wizard's server
 * actions execute, against the hosted dev project through RLS).
 */
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(/\r?\n/);
const val = (k) => {
  const l = env.find((x) => x.startsWith(k + "="));
  return l ? l.slice(k.length + 1).trim().replace(/^["']|["']$/g, "") : null;
};
const URL_ = val("NEXT_PUBLIC_SUPABASE_URL");
const ANON = val("NEXT_PUBLIC_SUPABASE_ANON_KEY");

const ACACIA = "22222222-2222-2222-2222-222222222211";
const FARAI = "33333333-3333-3333-3333-000000000003";

let passed = 0, failed = 0;
const check = (name, ok, detail = "") => {
  if (ok) { passed++; console.log(`ok - ${name}`); }
  else { failed++; console.log(`NOT OK - ${name}${detail ? ` (${detail})` : ""}`); }
};

const hr = createClient(URL_, ANON, { auth: { persistSession: false } });
const { error: authErr } = await hr.auth.signInWithPassword({
  email: "hr.acacia@zimgroup.example",
  password: "Password!2345",
});
check("HR session established", !authErr);

// 1) Draft (wizard step 1) — id pre-generated, no RETURNING (the SELECT
// policy cannot see the row inside its own statement snapshot; the wizard
// action works the same way).
const empId = crypto.randomUUID();
const { error: draftErr } = await hr.from("employees").insert({
  id: empId,
  company_id: ACACIA,
  record_status: "draft",
  first_name: "Vongai",
  surname: "Testperson",
  gender: "female",
  date_of_birth: "1994-03-03",
  personal_email: "vongai.testperson@example.com",
  phone: "+263 77 555 0100",
  employment_type: "permanent",
});
check("draft employee created through RLS", !draftErr, draftErr?.message);
if (empId) {
  await hr.from("employee_identity_details").upsert({
    employee_id: empId,
    national_id: "63-777001C70",
  });

  // 2) Assignment + draft contract (wizard step 2)
  const { error: assignErr } = await hr.from("employee_assignments").insert({
    employee_id: empId,
    company_id: ACACIA,
    department_id: "22222222-2222-2222-2222-222222222253",
    branch_id: "22222222-2222-2222-2222-222222222232",
    job_title: "Verification Tester",
    manager_employee_id: FARAI,
    assignment_type: "primary",
    effective_from: "2026-07-27",
  });
  check("assignment saved with manager", !assignErr, assignErr?.message);

  const { error: contractErr } = await hr.from("employee_contracts").insert({
    employee_id: empId,
    company_id: ACACIA,
    contract_type: "permanent",
    start_date: "2026-07-27",
    status: "draft",
  });
  check("draft contract saved", !contractErr, contractErr?.message);

  // 3) Finalise atomically (wizard step 6)
  const { data: number, error: finErr } = await hr.rpc("finalize_employee", {
    p_employee_id: empId,
    p_effective_date: "2026-07-27",
    p_reason: "Live verification",
  });
  check("finalisation allocated an employee number", !finErr && !!number, finErr?.message);
  check("number uses the company sequence", typeof number === "string" && number.startsWith("ACA-"));

  const { data: after } = await hr
    .from("employees")
    .select("record_status, employee_number, original_hire_date")
    .eq("id", empId)
    .single();
  check("record is active with the number stored", after?.record_status === "active" && after?.employee_number === number);

  const { data: hired } = await hr
    .from("employee_history")
    .select("id, change_type, new_values")
    .eq("employee_id", empId)
    .eq("change_type", "hired");
  check("hire history written in the same transaction", (hired ?? []).length === 1);

  // 4) Finalise is not repeatable
  const { error: refinErr } = await hr.rpc("finalize_employee", { p_employee_id: empId });
  check("re-finalising an active employee is rejected", !!refinErr);

  // 5) Duplicate detection surfaces the new employee by national ID
  const { data: dupes } = await hr
    .from("employee_identity_details")
    .select("employee_id")
    .eq("national_id", "63-777001C70");
  check("duplicate lookup finds the national ID", (dupes ?? []).some((d) => d.employee_id === empId));

  // 6) Clean up: archive (never delete) the verification employee
  const { error: archErr } = await hr
    .from("employees")
    .update({
      record_status: "archived",
      employment_status: "terminated",
      archive_reason: "Live-verification fixture",
    })
    .eq("id", empId);
  await hr.from("employee_assignments")
    .update({ effective_to: "2026-07-27" })
    .eq("employee_id", empId)
    .is("effective_to", null);
  check("verification employee archived (not deleted)", !archErr);
}

console.log(`\n# Summary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
