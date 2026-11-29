import { beforeEach, describe, expect, it, vi } from "vitest";
import { scriptedDb } from "../../../__tests__/helpers/scriptedDb";

import { createChat } from "../chat.crud";

// Soapbox fork (d6eb14d7, 0443a297, ported to modules/chat): a caller's own key
// for a conversation, such as a Slack thread. The same user and key always get
// the same chat; the Slack bridge (mike-integrations) keys every thread on it.

const WHO = { userId: "u1", userEmail: "u1@example.com", projectId: null, orgId: undefined };

beforeEach(() => vi.clearAllMocks());

describe("createChat with an external_ref", () => {
    it("MUST_FAIL returns the existing chat for the same user and key, inserting nothing", async () => {
        const fake = scriptedDb([{ table: "chats", data: { id: "chat-old" } }]);
        await expect(
            createChat(fake.db, { ...WHO, externalRef: "slack:D1:1.1" }),
        ).resolves.toEqual({ ok: true, id: "chat-old" });
        expect(fake.calls[0].filters).toEqual([
            ["eq", "user_id", "u1"],
            ["eq", "external_ref", "slack:D1:1.1"],
        ]);
        fake.done();
    });

    it("creates a chat stamped with the key when none exists", async () => {
        const fake = scriptedDb([
            { table: "chats", data: null },
            { table: "chats", op: "insert", data: { id: "chat-new" } },
        ]);
        await expect(
            createChat(fake.db, { ...WHO, externalRef: "slack:D1:1.1" }),
        ).resolves.toEqual({ ok: true, id: "chat-new" });
        expect(fake.calls[1].payload).toMatchObject({ user_id: "u1", external_ref: "slack:D1:1.1" });
        fake.done();
    });

    it("answers the winner's chat when a concurrent create took the key (23505)", async () => {
        const fake = scriptedDb([
            { table: "chats", data: null },
            { table: "chats", op: "insert", error: { code: "23505", message: "duplicate key" } },
            { table: "chats", data: { id: "chat-winner" } },
        ]);
        await expect(
            createChat(fake.db, { ...WHO, externalRef: "slack:D1:1.1" }),
        ).resolves.toEqual({ ok: true, id: "chat-winner" });
        fake.done();
    });

    it("leaves a chat with no key exactly as upstream creates it", async () => {
        const fake = scriptedDb([{ table: "chats", op: "insert", data: { id: "chat-1" } }]);
        await expect(createChat(fake.db, { ...WHO })).resolves.toEqual({ ok: true, id: "chat-1" });
        expect(fake.calls[0].payload).toEqual({ user_id: "u1", project_id: null, org_id: null });
        fake.done();
    });
});
