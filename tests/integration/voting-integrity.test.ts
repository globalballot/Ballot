import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/types/database";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "";
const SUPABASE_SERVICE_ROLE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";

const SHOULD_RUN =
  process.env.RUN_DB_INTEGRATION_TESTS === "true" &&
  Boolean(SUPABASE_URL && SUPABASE_ANON_KEY && SUPABASE_SERVICE_ROLE_KEY);

function createEphemeralClient(apiKey: string): SupabaseClient<Database> {
  return createClient<Database>(SUPABASE_URL, apiKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

describe.skipIf(!SHOULD_RUN)("Ballot PostgreSQL RLS, anonymity, and concurrency", () => {
  const runId = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  const password = `Ballot-Test-${runId}!Aa1`;

  let supabaseAdmin: SupabaseClient<Database>;
  let anonClient: SupabaseClient<Database>;
  let voter1Client: SupabaseClient<Database>;
  let voter2Client: SupabaseClient<Database>;
  let unverifiedClient: SupabaseClient<Database>;
  let moderatorClient: SupabaseClient<Database>;

  let voter1Id = "";
  let voter2Id = "";
  let unverifiedUserId = "";
  let moderatorId = "";
  let unverifiedSessionObtained = false;

  let testPollId = "";
  let option1Id = "";
  let categoryId = 1;

  const createdUserIds: string[] = [];
  const createdPollIds: string[] = [];

  beforeAll(async () => {
    supabaseAdmin = createEphemeralClient(SUPABASE_SERVICE_ROLE_KEY);
    anonClient = createEphemeralClient(SUPABASE_ANON_KEY);
    voter1Client = createEphemeralClient(SUPABASE_ANON_KEY);
    voter2Client = createEphemeralClient(SUPABASE_ANON_KEY);
    unverifiedClient = createEphemeralClient(SUPABASE_ANON_KEY);
    moderatorClient = createEphemeralClient(SUPABASE_ANON_KEY);

    const { data: catData, error: catError } = await supabaseAdmin
      .from("categories")
      .select("id")
      .order("id", { ascending: true })
      .limit(1)
      .single();

    if (catError || !catData) {
      throw new Error("Seed categories missing; run Stage 2 migrations first.");
    }
    categoryId = catData.id;

    const createTestUser = async (tag: string, emailConfirm: boolean) => {
      const email = `ballot-${tag}-${runId}@example.com`;
      const { data, error } = await supabaseAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: emailConfirm,
      });
      if (error || !data.user) {
        throw new Error(
          `Failed to create ${tag} user: ${error?.message ?? "unknown"}`
        );
      }
      createdUserIds.push(data.user.id);
      return { id: data.user.id, email };
    };

    const [v1, v2, unv, mod] = await Promise.all([
      createTestUser("voter1", true),
      createTestUser("voter2", true),
      createTestUser("unverified", false),
      createTestUser("moderator", true),
    ]);

    voter1Id = v1.id;
    voter2Id = v2.id;
    unverifiedUserId = unv.id;
    moderatorId = mod.id;

    const { error: modPromoError } = await supabaseAdmin
      .from("users")
      .update({ role: "moderator" })
      .eq("id", moderatorId);
    if (modPromoError) {
      throw new Error(`Failed to promote moderator: ${modPromoError.message}`);
    }

    const [s1, s2, sMod] = await Promise.all([
      voter1Client.auth.signInWithPassword({ email: v1.email, password }),
      voter2Client.auth.signInWithPassword({ email: v2.email, password }),
      moderatorClient.auth.signInWithPassword({
        email: mod.email,
        password,
      }),
    ]);

    if (s1.error || s2.error || sMod.error) {
      throw new Error("Failed to sign in verified integration test users.");
    }

    const sUnv = await unverifiedClient.auth.signInWithPassword({
      email: unv.email,
      password,
    });
    unverifiedSessionObtained = Boolean(!sUnv.error && sUnv.data.session);

    const closesAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const { data: createdPoll, error: createPollError } =
      await voter1Client.rpc("create_poll_with_options", {
        p_category_id: categoryId,
        p_question: `Integration test poll ${runId}?`,
        p_description: "Ephemeral automated integration test poll.",
        p_poll_type: "single_choice",
        p_max_choices: 1,
        p_closes_at: closesAt,
        p_options: ["Option Alpha", "Option Beta"],
      });

    if (createPollError || !createdPoll || !createdPoll[0]) {
      throw new Error(
        `Failed to create test poll: ${createPollError?.message ?? "unknown"}`
      );
    }

    testPollId = createdPoll[0].poll_id;
    createdPollIds.push(testPollId);

    const { data: opts, error: optsError } = await supabaseAdmin
      .from("poll_options")
      .select("id")
      .eq("poll_id", testPollId)
      .order("position", { ascending: true });

    if (optsError || !opts || opts.length < 2) {
      throw new Error("Failed to fetch created poll options.");
    }

    option1Id = opts[0].id;
  });

  afterAll(async () => {
    if (!supabaseAdmin) return;

    try {
      for (const pollId of createdPollIds) {
        await supabaseAdmin
          .from("moderation_actions")
          .delete()
          .eq("target_poll_id", pollId);
        await supabaseAdmin.from("polls").delete().eq("id", pollId);
      }
    } finally {
      for (const uid of createdUserIds) {
        try {
          await supabaseAdmin.auth.admin.deleteUser(uid);
        } catch {
          // Continue deleting remaining ephemeral users
        }
      }
    }
  });

  it("1. blocks unverified user from creating polls or casting votes", async () => {
    expect(unverifiedUserId).toBeTruthy();

    if (!unverifiedSessionObtained) {
      // Supabase Auth email confirmation prevented login before reaching RPC
      const retrySignIn = await unverifiedClient.auth.signInWithPassword({
        email: `ballot-unverified-${runId}@example.com`,
        password,
      });
      expect(retrySignIn.error).not.toBeNull();
      return;
    }

    const closesAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const createRes = await unverifiedClient.rpc("create_poll_with_options", {
      p_category_id: categoryId,
      p_question: `Unverified attempt ${runId}?`,
      p_description: null,
      p_poll_type: "single_choice",
      p_max_choices: 1,
      p_closes_at: closesAt,
      p_options: ["Yes", "No"],
    });
    expect(createRes.error?.message).toContain("EMAIL_NOT_VERIFIED");

    const voteRes = await unverifiedClient.rpc("cast_vote", {
      p_poll_id: testPollId,
      p_option_ids: [option1Id],
      p_country_code: "US",
    });
    expect(voteRes.error?.message).toContain("EMAIL_NOT_VERIFIED");
  });

  it("2. enforces 1-vote-per-account under 10 concurrent cast_vote calls", async () => {
    const settled = await Promise.allSettled(
      Array.from({ length: 10 }, () =>
        voter1Client.rpc("cast_vote", {
          p_poll_id: testPollId,
          p_option_ids: [option1Id],
          p_country_code: "IN",
        })
      )
    );

    const successes = settled.filter(
      (res) => res.status === "fulfilled" && !res.value.error
    );
    const failures = settled.filter(
      (res) =>
        res.status === "fulfilled" &&
        res.value.error?.message.includes("ALREADY_VOTED")
    );

    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(9);

    if (successes[0]?.status === "fulfilled") {
      expect(successes[0].value.data).toEqual({
        status: "recorded",
        poll_id: testPollId,
      });
    }

    const [{ count: ballotCount }, { count: eligibilityCount }] =
      await Promise.all([
        supabaseAdmin
          .from("ballots")
          .select("id", { count: "exact", head: true })
          .eq("poll_id", testPollId),
        supabaseAdmin
          .from("voting_eligibility")
          .select("id", { count: "exact", head: true })
          .eq("poll_id", testPollId),
      ]);

    expect(ballotCount).toBe(1);
    expect(eligibilityCount).toBe(1);
  });

  it("3. locks ballots, ballot_choices, and active poll tallies from anon and voters", async () => {
    for (const client of [anonClient, voter1Client]) {
      const ballotsRes = await client
        .from("ballots")
        .select("id")
        .eq("poll_id", testPollId);
      expect(
        Boolean(ballotsRes.error) || (ballotsRes.data?.length ?? 0) === 0
      ).toBe(true);

      const choicesRes = await client
        .from("ballot_choices")
        .select("ballot_id")
        .eq("poll_id", testPollId);
      expect(
        Boolean(choicesRes.error) || (choicesRes.data?.length ?? 0) === 0
      ).toBe(true);

      const optTalliesRes = await client
        .from("poll_option_tallies")
        .select("option_id, vote_count")
        .eq("poll_id", testPollId);
      expect(
        Boolean(optTalliesRes.error) ||
          (optTalliesRes.data?.length ?? 0) === 0
      ).toBe(true);

      const countryTalliesRes = await client
        .from("poll_country_tallies")
        .select("country_code, ballot_count")
        .eq("poll_id", testPollId);
      expect(
        Boolean(countryTalliesRes.error) ||
          (countryTalliesRes.data?.length ?? 0) === 0
      ).toBe(true);
    }
  });

  it("4. isolates voting_eligibility rows per user", async () => {
    const { data, error } = await voter2Client
      .from("voting_eligibility")
      .select("id, user_id")
      .eq("poll_id", testPollId);

    expect(error).toBeNull();
    expect(data).toEqual([]);
    expect(voter2Id).not.toBe(voter1Id);
  });

  it("5. blocks privilege escalation on users and tampering on polls", async () => {
    const roleUpdate = await voter1Client
      .from("users")
      .update({ role: "admin" })
      .eq("id", voter1Id);
    expect(roleUpdate.error).not.toBeNull();

    const pollTamper = await voter1Client
      .from("polls")
      .update({
        question: "Tampered question?",
        closes_at: new Date(Date.now() + 86_400_000).toISOString(),
      })
      .eq("id", testPollId);
    expect(pollTamper.error).not.toBeNull();
  });

  it("6. locks out non-moderators and prevents self-suspension", async () => {
    const nonModRes = await voter1Client.rpc("apply_moderation_action", {
      p_action: "remove_poll",
      p_notes: "Unauthorized attempt",
      p_target_poll_id: testPollId,
    });
    expect(nonModRes.error?.message).toContain("FORBIDDEN");

    const selfSuspendRes = await moderatorClient.rpc("apply_moderation_action", {
      p_action: "suspend_user",
      p_notes: "Self suspension test",
      p_target_user_id: moderatorId,
    });
    expect(selfSuspendRes.error?.message).toContain("CANNOT_MODERATE_SELF");
  });

  it("7. blocks voting when under_review and logs moderation audit actions", async () => {
    const flagRes = await moderatorClient.rpc("apply_moderation_action", {
      p_action: "flag_under_review",
      p_notes: "Reviewing reported wording",
      p_target_poll_id: testPollId,
    });
    expect(flagRes.error).toBeNull();

    const blockedVote = await voter2Client.rpc("cast_vote", {
      p_poll_id: testPollId,
      p_option_ids: [option1Id],
      p_country_code: "US",
    });
    expect(blockedVote.error?.message).toContain("POLL_CLOSED");

    const restoreRes = await moderatorClient.rpc("apply_moderation_action", {
      p_action: "restore_poll",
      p_notes: "Confirmed valid poll",
      p_target_poll_id: testPollId,
    });
    expect(restoreRes.error).toBeNull();

    const { data: actions, error: actionsError } = await moderatorClient
      .from("moderation_actions")
      .select("action, target_poll_id")
      .eq("target_poll_id", testPollId);

    expect(actionsError).toBeNull();
    const actionNames = (actions ?? []).map((a) => a.action);
    expect(actionNames).toContain("flag_under_review");
    expect(actionNames).toContain("restore_poll");
  });

  it("8. closes expired polls and enforces country k-anonymity threshold", async () => {
    const opensAt = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
    const closesAt = new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString();

    const { data: closurePoll, error: closurePollErr } = await supabaseAdmin
      .from("polls")
      .insert({
        slug: `closure-kanon-${runId}`,
        creator_id: voter1Id,
        category_id: categoryId,
        question: `Closure k-anonymity test ${runId}?`,
        poll_type: "single_choice",
        max_choices: 1,
        status: "open",
        opens_at: opensAt,
        closes_at: closesAt,
      })
      .select("id")
      .single();

    if (closurePollErr || !closurePoll) {
      throw new Error(
        `Failed to seed closure poll: ${closurePollErr?.message ?? "unknown"}`
      );
    }

    const closurePollId = closurePoll.id;
    createdPollIds.push(closurePollId);

    const { data: seededOptionsRaw, error: optInsertErr } = await supabaseAdmin
      .from("poll_options")
      .insert([
        { poll_id: closurePollId, label: "Choice 1", position: 0 },
        { poll_id: closurePollId, label: "Choice 2", position: 1 },
      ])
      .select("id, position");

    if (optInsertErr || !seededOptionsRaw || seededOptionsRaw.length < 2) {
      throw new Error(
        `Failed to seed closure poll options: ${optInsertErr?.message ?? "unknown"}`
      );
    }

    const seededOptions = [...seededOptionsRaw].sort(
      (a, b) => a.position - b.position
    );

    const ballotInputs = [
      ...Array.from({ length: 12 }, () => ({
        poll_id: closurePollId,
        country_code: "US",
      })),
      ...Array.from({ length: 3 }, () => ({
        poll_id: closurePollId,
        country_code: "IN",
      })),
    ];

    const { data: insertedBallots, error: ballotErr } = await supabaseAdmin
      .from("ballots")
      .insert(ballotInputs)
      .select("id");

    if (ballotErr || !insertedBallots || insertedBallots.length !== 15) {
      throw new Error("Failed to seed closure ballots.");
    }

    const { error: choicesErr } = await supabaseAdmin
      .from("ballot_choices")
      .insert(
        insertedBallots.map((b, idx) => ({
          ballot_id: b.id,
          poll_id: closurePollId,
          option_id: idx < 10 ? seededOptions[0].id : seededOptions[1].id,
        }))
      );

    if (choicesErr) {
      throw new Error(`Failed to seed ballot choices: ${choicesErr.message}`);
    }

    const { data: closedCount, error: closeRpcErr } = await supabaseAdmin.rpc(
      "close_expired_polls",
      { p_batch_limit: 50 }
    );
    expect(closeRpcErr).toBeNull();
    expect(closedCount).toBeGreaterThanOrEqual(1);

    const [{ data: pubOptionTallies, error: pubOptErr }, { data: pubCountryTallies, error: pubCountryErr }] =
      await Promise.all([
        anonClient
          .from("poll_option_tallies")
          .select("option_id, vote_count")
          .eq("poll_id", closurePollId),
        anonClient
          .from("poll_country_tallies")
          .select("country_code, ballot_count")
          .eq("poll_id", closurePollId),
      ]);

    expect(pubOptErr).toBeNull();
    expect(pubCountryErr).toBeNull();
    expect(pubOptionTallies).toHaveLength(2);

    const totalVotes = (pubOptionTallies ?? []).reduce(
      (sum, row) => sum + row.vote_count,
      0
    );
    expect(totalVotes).toBe(15);

    const usRow = (pubCountryTallies ?? []).find(
      (row) => row.country_code === "US"
    );
    const inRow = (pubCountryTallies ?? []).find(
      (row) => row.country_code === "IN"
    );

    expect(usRow?.ballot_count).toBe(12);
    expect(inRow).toBeUndefined();
  });
});
