import assert from "node:assert/strict";
import test from "node:test";
import { ChatDatabase } from "../src/database.js";

test("stores conversations, messages, and one support request", () => {
  const database = new ChatDatabase(":memory:");
  try {
    const conversation = database.createConversation("boomont", "en");
    database.addMessage(conversation.id, "user", "Can someone help me?");
    database.addMessage(conversation.id, "assistant", "Yes.");
    assert.equal(database.listMessages(conversation.id).length, 2);

    const support = database.createSupportRequest({
      conversationId: conversation.id,
      eventId: "boomont",
      visitorEmail: "visitor@example.org",
      recipientEmail: "support@example.org",
      transcriptJson: JSON.stringify(database.listMessages(conversation.id)),
    });
    const duplicate = database.createSupportRequest({
      conversationId: conversation.id,
      eventId: "boomont",
      visitorEmail: "different@example.org",
      recipientEmail: "support@example.org",
      transcriptJson: "[]",
    });
    assert.equal(duplicate.id, support.id);
    assert.equal(database.listDueSupportRequests(new Date()).length, 1);
  } finally {
    database.close();
  }
});

test("cleanup cascades through conversation records", () => {
  const database = new ChatDatabase(":memory:");
  try {
    const conversation = database.createConversation("snowday", "es");
    database.addMessage(conversation.id, "user", "Hola");
    assert.equal(database.deleteConversationsBefore(new Date(Date.now() + 1_000)), 1);
    assert.equal(database.getConversation(conversation.id), null);
    assert.equal(database.listMessages(conversation.id).length, 0);
  } finally {
    database.close();
  }
});
