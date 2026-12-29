import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  RECIPIENTS_MAX,
  ROLES_MAX,
  addRecipient,
  audienceCreateFields,
  audienceProblem,
  audienceUpdateFields,
  cleanNames,
  cleanRecipients,
  removeRecipient,
  sameIdSet,
  sameNameSet,
  sortRecipients,
  toggleName,
} from "./audience";
import { normalizeAnnouncement, normalizeAudienceRoles, normalizeAudienceStores } from "./normalize";
import {
  buildCreatePayload,
  buildUpdatePayload,
  emptyFormState,
  formStateFromAnnouncement,
} from "./payload";

const person = (id: number, name = `Person ${id}`) => ({ id, name });

/** A stored post, through the same normalizer the app uses. */
const post = (over: Record<string, unknown> = {}) =>
  normalizeAnnouncement({
    id: 5,
    title: "Hello",
    body: "<p>Body</p>",
    author: { id: 9, name: "Dana" },
    created_at: "2026-12-28T10:00:00Z",
    updated_at: "2026-12-28T10:00:00Z",
    ...over,
  });

describe("audience on the wire", () => {
  it("a post with none of the new fields reads as everyone, unlocked, 0 people", () => {
    const a = post();
    assert.equal(a.audience, "everyone");
    assert.equal(a.audience_locked, false);
    assert.equal(a.recipients_count, 0);
  });

  it("reads users, the lock and the count", () => {
    const a = post({ audience: "users", audience_locked: true, recipients_count: 3 });
    assert.equal(a.audience, "users");
    assert.equal(a.audience_locked, true);
    assert.equal(a.recipients_count, 3);
  });

  it("anything that is not 'users' is everyone; a bad count is 0", () => {
    assert.equal(post({ audience: "everybody" }).audience, "everyone");
    assert.equal(post({ audience: null }).audience, "everyone");
    assert.equal(post({ recipients_count: -4 }).recipients_count, 0);
    assert.equal(post({ recipients_count: "7" }).recipients_count, 7);
  });
});

describe("audienceProblem", () => {
  it("everyone has no rules, even with a stale list", () => {
    assert.equal(audienceProblem({ audience: "everyone", recipients: [] }), null);
    assert.equal(audienceProblem({ audience: "everyone", recipients: [person(1)] }), null);
  });

  it("specific people needs at least one", () => {
    assert.equal(audienceProblem({ audience: "users", recipients: [] }), "empty");
    assert.equal(audienceProblem({ audience: "users", recipients: [person(1)] }), null);
  });

  it("and at most 500", () => {
    const ok = Array.from({ length: RECIPIENTS_MAX }, (_, i) => person(i + 1));
    assert.equal(audienceProblem({ audience: "users", recipients: ok }), null);
    assert.equal(audienceProblem({ audience: "users", recipients: [...ok, person(9999)] }), "tooMany");
  });
});

describe("the list", () => {
  it("sameIdSet ignores order but not membership or repeats", () => {
    assert.equal(sameIdSet([1, 2, 3], [3, 1, 2]), true);
    assert.equal(sameIdSet([1, 2], [1, 2, 3]), false);
    assert.equal(sameIdSet([1, 2], [1, 3]), false);
    assert.equal(sameIdSet([], []), true);
    assert.equal(sameIdSet([1, 1], [1, 2]), false);
  });

  it("cleanRecipients drops the author and repeats, keeps the order", () => {
    const out = cleanRecipients([person(2), person(9), person(2), person(5)], 9);
    assert.deepEqual(out.map((p) => p.id), [2, 5]);
  });

  it("cleanRecipients with an unknown author only removes repeats", () => {
    assert.deepEqual(cleanRecipients([person(2), person(2)], null).map((p) => p.id), [2]);
    assert.deepEqual(cleanRecipients([person(9)], undefined).map((p) => p.id), [9]);
  });

  it("addRecipient refuses the author, a repeat and a 501st person", () => {
    const list = [person(1)];
    assert.equal(addRecipient(list, person(9), 9), list);
    assert.equal(addRecipient(list, person(1), 9), list);
    assert.deepEqual(addRecipient(list, person(2), 9).map((p) => p.id), [1, 2]);

    const full = Array.from({ length: RECIPIENTS_MAX }, (_, i) => person(i + 1));
    assert.equal(addRecipient(full, person(99999), null), full);
  });

  it("removeRecipient and sortRecipients", () => {
    assert.deepEqual(removeRecipient([person(1), person(2)], 1).map((p) => p.id), [2]);
    assert.deepEqual(
      sortRecipients([person(1, "sara"), person(2, "Ahmad"), person(3, "Omar")]).map((p) => p.name),
      ["Ahmad", "Omar", "sara"],
    );
  });
});

describe("create", () => {
  it("everyone sends no audience keys at all", () => {
    const payload = buildCreatePayload({ ...emptyFormState(), title: "T", body: "<p>x</p>" });
    assert.equal("audience" in payload, false);
    assert.equal("recipient_user_ids" in payload, false);
  });

  it("specific people sends audience users and the ids", () => {
    const payload = buildCreatePayload({
      ...emptyFormState(),
      title: "T",
      body: "<p>x</p>",
      audience: "users",
      recipients: [person(12), person(45)],
    });
    assert.equal(payload.audience, "users");
    assert.deepEqual(payload.recipient_user_ids, [12, 45]);
  });

  it("a stale list is not sent while the audience is everyone", () => {
    assert.deepEqual(audienceCreateFields({ audience: "everyone", recipients: [person(1)] }), {});
  });
});

describe("update", () => {
  const everyone = () => post();
  const users = (over: Record<string, unknown> = {}) => post({ audience: "users", recipients_count: 3, ...over });

  /** The form of a stored post once its names are known (what the composer does after /recipients). */
  const loaded = (a: ReturnType<typeof post>, list: ReturnType<typeof person>[]) => ({
    ...formStateFromAnnouncement(a),
    recipients: list,
    recipientsSaved: list.map((p) => p.id),
  });

  it("opening and saving a post changes nothing about the audience", () => {
    for (const a of [everyone(), users()]) {
      const payload = buildUpdatePayload(a, loaded(a, [person(12), person(45)]));
      assert.equal("audience" in payload, false);
      assert.equal("recipient_user_ids" in payload, false);
    }
  });

  it("everyone → specific people sends audience and the full list", () => {
    const a = everyone();
    const payload = buildUpdatePayload(a, {
      ...formStateFromAnnouncement(a),
      audience: "users",
      recipients: [person(12)],
    });
    assert.equal(payload.audience, "users");
    assert.deepEqual(payload.recipient_user_ids, [12]);
  });

  it("specific people → everyone sends only audience everyone", () => {
    const a = users();
    const payload = buildUpdatePayload(a, { ...loaded(a, [person(12), person(45)]), audience: "everyone" });
    assert.equal(payload.audience, "everyone");
    assert.equal("recipient_user_ids" in payload, false);
  });

  it("changing the people sends the FULL new list and no audience key", () => {
    const a = users();
    const payload = buildUpdatePayload(a, {
      ...loaded(a, [person(12), person(45)]),
      recipients: [person(12), person(45), person(77)],
    });
    assert.equal("audience" in payload, false);
    assert.deepEqual(payload.recipient_user_ids, [12, 45, 77]);
  });

  it("removing people sends what is left", () => {
    const a = users();
    const payload = buildUpdatePayload(a, { ...loaded(a, [person(12), person(45)]), recipients: [person(45)] });
    assert.deepEqual(payload.recipient_user_ids, [45]);
  });

  it("the same people in another order is not a change", () => {
    const a = users();
    const payload = buildUpdatePayload(a, { ...loaded(a, [person(12), person(45)]), recipients: [person(45), person(12)] });
    assert.equal("recipient_user_ids" in payload, false);
  });

  it("never sends a list that was never loaded", () => {
    const a = users();
    // names failed to load: recipients is [] and recipientsSaved is null
    const payload = buildUpdatePayload(a, { ...formStateFromAnnouncement(a), title: "New title" });
    assert.equal(payload.title, "New title");
    assert.equal("recipient_user_ids" in payload, false);
    assert.equal("audience" in payload, false);
  });

  it("a Courses post (locked) never sends audience keys, whatever the form says", () => {
    const a = users({ audience_locked: true });
    const payload = buildUpdatePayload(a, {
      ...loaded(a, [person(12)]),
      audience: "everyone",
      recipients: [person(1), person(2)],
    });
    assert.equal("audience" in payload, false);
    assert.equal("recipient_user_ids" in payload, false);
    assert.deepEqual(
      audienceUpdateFields(
        { audience: "users", audience_locked: true },
        { audience: "everyone", recipients: [], recipientsSaved: null, roles: [], storeIds: [], includeAuthor: true },
      ),
      {},
    );
  });
});

/* ── By role (FRONTEND_ROLE_AUDIENCE.md) ─────────────────────────────────── */

const ROLES = ["Store Manager", "Shift Lead"];
const STORE = "03795-00012";

describe("roles on the wire", () => {
  it("reads the roles, the stores and the count", () => {
    const a = post({
      audience: "roles",
      audience_roles: ROLES,
      audience_store_ids: [STORE],
      recipients_count: 42,
    });
    assert.equal(a.audience, "roles");
    assert.deepEqual(a.audience_roles, ROLES);
    assert.deepEqual(a.audience_store_ids, [STORE]);
    assert.equal(a.recipients_count, 42);
  });

  it("a roles post with no stores is all stores: an empty list, not null", () => {
    const a = post({ audience: "roles", audience_roles: ROLES, audience_store_ids: [] });
    assert.deepEqual(a.audience_store_ids, []);
    // a server that leaves the key out reads the same
    assert.deepEqual(post({ audience: "roles", audience_roles: ROLES }).audience_store_ids, []);
  });

  it("the other kinds carry no roles or stores, whatever the payload says", () => {
    for (const audience of ["everyone", "users"]) {
      const a = post({ audience, audience_roles: ROLES, audience_store_ids: [STORE] });
      assert.equal(a.audience_roles, null);
      assert.equal(a.audience_store_ids, null);
    }
    assert.equal(post().audience_roles, null);
  });

  it("junk in the lists is dropped, repeats too", () => {
    const a = post({ audience: "roles", audience_roles: [" Shift Lead ", "", 7, null, "Shift Lead"], audience_store_ids: "x" });
    assert.deepEqual(a.audience_roles, ["Shift Lead"]);
    assert.deepEqual(a.audience_store_ids, []);
  });

  it("reads the two picker lists", () => {
    assert.deepEqual(
      normalizeAudienceRoles({ data: [{ name: "Shift Lead", users_count: 18 }, { name: "Store Manager", users_count: "42" }, { name: "" }, { users_count: 3 }, { name: "Shift Lead", users_count: 1 }] }),
      [{ name: "Shift Lead", users_count: 18 }, { name: "Store Manager", users_count: 42 }],
    );
    assert.deepEqual(
      normalizeAudienceStores({ data: [{ id: STORE, users_count: 3 }, { id: 12, users_count: 1 }, { id: "" }, { id: STORE, users_count: 9 }] }),
      [{ id: STORE, users_count: 3 }, { id: "12", users_count: 1 }],
    );
    assert.deepEqual(normalizeAudienceRoles(null), []);
    assert.deepEqual(normalizeAudienceStores({ nope: true }), []);
  });
});

describe("audienceProblem: roles", () => {
  it("needs at least one role", () => {
    assert.equal(audienceProblem({ audience: "roles", roles: [] }), "noRoles");
    assert.equal(audienceProblem({ audience: "roles", roles: ["  "] }), "noRoles");
    assert.equal(audienceProblem({ audience: "roles" }), "noRoles");
    assert.equal(audienceProblem({ audience: "roles", roles: ROLES }), null);
  });

  it("and at most 20", () => {
    const twenty = Array.from({ length: ROLES_MAX }, (_, i) => `Role ${i}`);
    assert.equal(audienceProblem({ audience: "roles", roles: twenty }), null);
    assert.equal(audienceProblem({ audience: "roles", roles: [...twenty, "One more"] }), "tooManyRoles");
  });

  it("stores are never a problem, and roles are ignored for the other kinds", () => {
    assert.equal(audienceProblem({ audience: "roles", roles: ROLES, storeIds: [] }), null);
    assert.equal(audienceProblem({ audience: "everyone", roles: [] }), null);
    assert.equal(audienceProblem({ audience: "users", recipients: [person(1)], roles: [] }), null);
  });
});

describe("the role and store lists", () => {
  it("cleanNames trims, drops empties and repeats, keeps the order", () => {
    assert.deepEqual(cleanNames([" B ", "A", "", "B", "  "]), ["B", "A"]);
  });

  it("sameNameSet ignores order and repeats", () => {
    assert.equal(sameNameSet(["a", "b"], ["b", "a"]), true);
    assert.equal(sameNameSet(["a", "a"], ["a"]), true);
    assert.equal(sameNameSet(["a"], ["a", "b"]), false);
    assert.equal(sameNameSet([], []), true);
  });

  it("toggleName adds, removes, and stops at the limit", () => {
    assert.deepEqual(toggleName(["a"], "b"), ["a", "b"]);
    assert.deepEqual(toggleName(["a", "b"], "a"), ["b"]);
    const full = ["a", "b"];
    assert.equal(toggleName(full, "c", 2), full);
    // unticking is always allowed, even at the limit
    assert.deepEqual(toggleName(full, "a", 2), ["b"]);
  });
});

describe("create: roles", () => {
  const base = { ...emptyFormState(), title: "T", body: "<p>x</p>" };

  it("sends the roles; stores only when some are ticked", () => {
    const all = buildCreatePayload({ ...base, audience: "roles", roles: ROLES });
    assert.equal(all.audience, "roles");
    assert.deepEqual(all.recipient_roles, ROLES);
    assert.equal("recipient_store_ids" in all, false);
    assert.equal("recipient_user_ids" in all, false);

    const some = buildCreatePayload({ ...base, audience: "roles", roles: ROLES, storeIds: [STORE] });
    assert.deepEqual(some.recipient_store_ids, [STORE]);
  });

  it("stale people, roles or stores are not sent for another kind", () => {
    const payload = buildCreatePayload({ ...base, audience: "users", recipients: [person(1)], roles: ROLES, storeIds: [STORE] });
    assert.deepEqual(payload.recipient_user_ids, [1]);
    assert.equal("recipient_roles" in payload, false);
    assert.equal("recipient_store_ids" in payload, false);
    assert.deepEqual(audienceCreateFields({ audience: "everyone", roles: ROLES, storeIds: [STORE] }), {});
  });
});

describe("update: roles", () => {
  const roles = (over: Record<string, unknown> = {}) =>
    post({ audience: "roles", audience_roles: ROLES, audience_store_ids: [STORE], recipients_count: 42, ...over });
  const none = (payload: Record<string, unknown>) => {
    for (const key of ["audience", "recipient_user_ids", "recipient_roles", "recipient_store_ids"]) {
      assert.equal(key in payload, false, key);
    }
  };

  it("opening a roles post fills the form from the post, and saving it changes nothing", () => {
    const a = roles();
    const form = formStateFromAnnouncement(a);
    assert.equal(form.audience, "roles");
    assert.deepEqual(form.roles, ROLES);
    assert.deepEqual(form.storeIds, [STORE]);
    none(buildUpdatePayload(a, form));
  });

  it("changing the roles sends them and leaves the stores alone", () => {
    const a = roles();
    const payload = buildUpdatePayload(a, { ...formStateFromAnnouncement(a), roles: ["Trainer"] });
    assert.deepEqual(payload.recipient_roles, ["Trainer"]);
    assert.equal("recipient_store_ids" in payload, false);
    assert.equal("audience" in payload, false);
  });

  it("changing the stores sends them; unticking all sends [] (back to all stores)", () => {
    const a = roles();
    const form = formStateFromAnnouncement(a);
    const more = buildUpdatePayload(a, { ...form, storeIds: [STORE, "03795-00015"] });
    assert.deepEqual(more.recipient_store_ids, [STORE, "03795-00015"]);
    assert.equal("recipient_roles" in more, false);
    const cleared = buildUpdatePayload(a, { ...form, storeIds: [] });
    assert.deepEqual(cleared.recipient_store_ids, []);
  });

  it("the same roles in another order is not a change", () => {
    const a = roles();
    none(buildUpdatePayload(a, { ...formStateFromAnnouncement(a), roles: [...ROLES].reverse() }));
  });

  it("everyone → roles sends audience, the roles and (only if ticked) the stores", () => {
    const a = post();
    const form = formStateFromAnnouncement(a);
    const noStores = buildUpdatePayload(a, { ...form, audience: "roles", roles: ROLES });
    assert.equal(noStores.audience, "roles");
    assert.deepEqual(noStores.recipient_roles, ROLES);
    assert.equal("recipient_store_ids" in noStores, false);
    const withStores = buildUpdatePayload(a, { ...form, audience: "roles", roles: ROLES, storeIds: [STORE] });
    assert.deepEqual(withStores.recipient_store_ids, [STORE]);
  });

  it("specific people → roles drops the people key", () => {
    const a = post({ audience: "users", recipients_count: 3 });
    const payload = buildUpdatePayload(a, {
      ...formStateFromAnnouncement(a),
      audience: "roles",
      roles: ROLES,
      recipients: [person(12)],
      recipientsSaved: [12],
    });
    assert.equal(payload.audience, "roles");
    assert.deepEqual(payload.recipient_roles, ROLES);
    assert.equal("recipient_user_ids" in payload, false);
  });

  it("roles → specific people sends audience users with the full list", () => {
    const a = roles();
    const payload = buildUpdatePayload(a, {
      ...formStateFromAnnouncement(a),
      audience: "users",
      recipients: [person(12), person(45)],
    });
    assert.equal(payload.audience, "users");
    assert.deepEqual(payload.recipient_user_ids, [12, 45]);
    assert.equal("recipient_roles" in payload, false);
  });

  it("roles → everyone sends only audience everyone", () => {
    const a = roles();
    const payload = buildUpdatePayload(a, { ...formStateFromAnnouncement(a), audience: "everyone" });
    assert.equal(payload.audience, "everyone");
    assert.equal("recipient_roles" in payload, false);
    assert.equal("recipient_store_ids" in payload, false);
  });

  it("a locked post sends nothing about roles either", () => {
    const a = roles({ audience_locked: true });
    none(buildUpdatePayload(a, { ...formStateFromAnnouncement(a), roles: ["Trainer"], storeIds: [] }));
  });
});

describe("include me (the author in their own post)", () => {
  const createBase = { ...emptyFormState(), title: "T", body: "<p>x</p>" };
  const people = (over: Record<string, unknown> = {}) => post({ audience: "users", recipients_count: 3, ...over });
  const roles = (over: Record<string, unknown> = {}) =>
    post({ audience: "roles", audience_roles: ROLES, audience_store_ids: [STORE], recipients_count: 42, ...over });
  /** Only these two keys can differ between the saved post and the form, so the payload is exactly them. */
  const only = (payload: object, expected: Record<string, unknown>) => {
    const sent: Record<string, unknown> = {};
    for (const key of ["audience", "recipient_user_ids", "recipient_roles", "recipient_store_ids", "include_author"]) {
      if (key in payload) sent[key] = (payload as Record<string, unknown>)[key];
    }
    assert.deepEqual(sent, expected);
  };

  it("reads include_author; a server that does not send it yet means the author is in", () => {
    assert.equal(post().include_author, true);
    assert.equal(post({ include_author: true }).include_author, true);
    assert.equal(post({ include_author: false }).include_author, false);
    assert.equal(post({ include_author: 0 }).include_author, false);
    assert.equal(post({ include_author: null }).include_author, true);
  });

  it("a new form starts UNTICKED; an edit form shows what the post saved, an Everyone post included", () => {
    assert.equal(emptyFormState().includeAuthor, false);
    assert.equal(formStateFromAnnouncement(people({ include_author: false })).includeAuthor, false);
    assert.equal(formStateFromAnnouncement(roles({ include_author: true })).includeAuthor, true);
    assert.equal(formStateFromAnnouncement(roles()).includeAuthor, true);
    // Every audience has the switch now: an Everyone post shows what it saved.
    assert.equal(formStateFromAnnouncement(post()).includeAuthor, true);
    assert.equal(formStateFromAnnouncement(post({ include_author: true })).includeAuthor, true);
    assert.equal(formStateFromAnnouncement(post({ include_author: false })).includeAuthor, false);
  });

  describe("create", () => {
    it("unticked (the default) sends include_author false: the new post leaves the author out", () => {
      const p = buildCreatePayload({ ...createBase, audience: "users", recipients: [person(1)] });
      assert.equal(p.include_author, false);
      const r = buildCreatePayload({ ...createBase, audience: "roles", roles: ROLES });
      assert.equal(r.include_author, false);
      const e = buildCreatePayload({ ...createBase, audience: "everyone" });
      assert.equal(e.include_author, false);
    });

    it("ticked is sent too (true), so the choice always travels", () => {
      const p = buildCreatePayload({ ...createBase, audience: "users", recipients: [person(1)], includeAuthor: true });
      assert.equal(p.include_author, true);
      const r = buildCreatePayload({ ...createBase, audience: "roles", roles: ROLES, includeAuthor: true });
      assert.equal(r.include_author, true);
      const e = buildCreatePayload({ ...createBase, audience: "everyone", includeAuthor: true });
      assert.equal(e.include_author, true);
    });

    it("unticked sends include_author false with people and with roles", () => {
      const p = buildCreatePayload({ ...createBase, audience: "users", recipients: [person(1)], includeAuthor: false });
      assert.equal(p.include_author, false);
      assert.deepEqual(p.recipient_user_ids, [1]);
      const r = buildCreatePayload({ ...createBase, audience: "roles", roles: ROLES, includeAuthor: false });
      assert.equal(r.include_author, false);
      assert.deepEqual(r.recipient_roles, ROLES);
    });

    it("Everyone carries it with no audience keys, and an old caller that has no switch sends nothing", () => {
      const e = buildCreatePayload({ ...createBase, audience: "everyone", includeAuthor: false });
      assert.equal(e.include_author, false);
      assert.equal("audience" in e, false);
      assert.deepEqual(audienceCreateFields({ audience: "everyone", includeAuthor: false }), { include_author: false });
      assert.deepEqual(audienceCreateFields({ audience: "everyone", includeAuthor: true }), { include_author: true });
      assert.deepEqual(audienceCreateFields({ audience: "everyone" }), {});
    });
  });

  describe("update", () => {
    it("opening a post and saving it unchanged sends nothing, whatever the switch holds", () => {
      for (const a of [
        post(),
        post({ include_author: false }),
        people({ include_author: false }),
        roles({ include_author: false }),
        people(),
        roles(),
      ]) {
        only(buildUpdatePayload(a, formStateFromAnnouncement(a)), {});
      }
    });

    it("only the switch changed: the payload is just that one key", () => {
      const a = people();
      only(buildUpdatePayload(a, { ...formStateFromAnnouncement(a), includeAuthor: false }), { include_author: false });
      const b = roles({ include_author: false });
      only(buildUpdatePayload(b, { ...formStateFromAnnouncement(b), includeAuthor: true }), { include_author: true });
    });

    it("an Everyone post: only the switch changed is just that one key, both ways", () => {
      const a = post();
      only(buildUpdatePayload(a, { ...formStateFromAnnouncement(a), includeAuthor: false }), { include_author: false });
      const b = post({ include_author: false });
      only(buildUpdatePayload(b, { ...formStateFromAnnouncement(b), includeAuthor: true }), { include_author: true });
    });

    it("the switch travels with the other audience changes", () => {
      const a = roles();
      only(buildUpdatePayload(a, { ...formStateFromAnnouncement(a), roles: ["Trainer"], includeAuthor: false }), {
        recipient_roles: ["Trainer"],
        include_author: false,
      });
      const e = post();
      only(
        buildUpdatePayload(e, {
          ...formStateFromAnnouncement(e),
          audience: "users",
          recipients: [person(12)],
          includeAuthor: false,
        }),
        { audience: "users", recipient_user_ids: [12], include_author: false },
      );
    });

    it("everyone → people with the box left as the post saved it sends no switch", () => {
      const e = post();
      only(
        buildUpdatePayload(e, { ...formStateFromAnnouncement(e), audience: "users", recipients: [person(12)] }),
        { audience: "users", recipient_user_ids: [12] },
      );
    });

    it("everyone → people with the box unticked sends include_author false", () => {
      const e = post();
      only(
        buildUpdatePayload(e, {
          ...formStateFromAnnouncement(e),
          audience: "users",
          recipients: [person(12)],
          includeAuthor: false,
        }),
        { audience: "users", recipient_user_ids: [12], include_author: false },
      );
    });

    it("moving to Everyone sends the audience, and the switch only when it changed", () => {
      const a = people({ include_author: false });
      only(buildUpdatePayload(a, { ...formStateFromAnnouncement(a), audience: "everyone" }), { audience: "everyone" });
      only(
        buildUpdatePayload(a, { ...formStateFromAnnouncement(a), audience: "everyone", includeAuthor: true }),
        { audience: "everyone", include_author: true },
      );
    });

    it("a Courses post sends nothing about the audience or the switch", () => {
      const a = people({ audience_locked: true });
      only(buildUpdatePayload(a, { ...formStateFromAnnouncement(a), includeAuthor: false }), {});
    });

    it("a post the server saved before the field existed counts as ticked", () => {
      const a = post({ audience: "users", recipients_count: 2 });
      assert.equal(a.include_author, true);
      only(buildUpdatePayload(a, formStateFromAnnouncement(a)), {});
    });
  });
});
