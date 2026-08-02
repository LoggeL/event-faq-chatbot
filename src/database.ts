import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { DatabaseSync, type StatementSync } from "node:sqlite";
import type {
  Locale,
  StoredConversation,
  StoredMessage,
  SupportRequest,
} from "./types.js";

type Row = Record<string, unknown>;

interface Statements {
  insertConversation: StatementSync;
  getConversation: StatementSync;
  updateConversation: StatementSync;
  insertMessage: StatementSync;
  listMessages: StatementSync;
  insertSupport: StatementSync;
  getSupportByConversation: StatementSync;
  listDueSupport: StatementSync;
  markSending: StatementSync;
  updateSummary: StatementSync;
  markSent: StatementSync;
  scheduleRetry: StatementSync;
  deleteOldConversations: StatementSync;
}

function conversationFromRow(row: Row): StoredConversation {
  return {
    id: String(row.id),
    eventId: String(row.event_id),
    locale: row.locale === "es" ? "es" : "en",
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function messageFromRow(row: Row): StoredMessage {
  return {
    id: Number(row.id),
    conversationId: String(row.conversation_id),
    role: row.role === "assistant" ? "assistant" : "user",
    content: String(row.content),
    createdAt: String(row.created_at),
  };
}

function supportFromRow(row: Row): SupportRequest {
  return {
    id: String(row.id),
    conversationId: String(row.conversation_id),
    eventId: String(row.event_id),
    visitorEmail: String(row.visitor_email),
    recipientEmail: String(row.recipient_email),
    summary: row.summary === null ? null : String(row.summary),
    transcriptJson: String(row.transcript_json),
    status: String(row.status) as SupportRequest["status"],
    attempts: Number(row.attempts),
    nextAttemptAt: String(row.next_attempt_at),
    providerMessageId:
      row.provider_message_id === null ? null : String(row.provider_message_id),
    lastError: row.last_error === null ? null : String(row.last_error),
    createdAt: String(row.created_at),
    deliveredAt: row.delivered_at === null ? null : String(row.delivered_at),
  };
}

export class ChatDatabase {
  private readonly database: DatabaseSync;
  private readonly statements: Statements;

  constructor(path: string) {
    mkdirSync(dirname(path), { recursive: true });
    this.database = new DatabaseSync(path);
    this.database.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 5000;

      CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY,
        event_id TEXT NOT NULL,
        locale TEXT NOT NULL CHECK (locale IN ('en', 'es')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
        role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
        content TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_messages_conversation
        ON messages(conversation_id, id);

      CREATE TABLE IF NOT EXISTS support_requests (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL UNIQUE REFERENCES conversations(id) ON DELETE CASCADE,
        event_id TEXT NOT NULL,
        visitor_email TEXT NOT NULL,
        recipient_email TEXT NOT NULL,
        summary TEXT,
        transcript_json TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('pending', 'retrying', 'sending', 'sent', 'failed')),
        attempts INTEGER NOT NULL DEFAULT 0,
        next_attempt_at TEXT NOT NULL,
        provider_message_id TEXT,
        last_error TEXT,
        created_at TEXT NOT NULL,
        delivered_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_support_due
        ON support_requests(status, next_attempt_at);

      UPDATE support_requests SET status = 'retrying' WHERE status = 'sending';
    `);

    this.statements = {
      insertConversation: this.database.prepare(`
        INSERT INTO conversations (id, event_id, locale, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?)
      `),
      getConversation: this.database.prepare(`
        SELECT * FROM conversations WHERE id = ?
      `),
      updateConversation: this.database.prepare(`
        UPDATE conversations SET locale = ?, updated_at = ? WHERE id = ?
      `),
      insertMessage: this.database.prepare(`
        INSERT INTO messages (conversation_id, role, content, created_at)
        VALUES (?, ?, ?, ?)
      `),
      listMessages: this.database.prepare(`
        SELECT * FROM (
          SELECT * FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT ?
        ) ORDER BY id ASC
      `),
      insertSupport: this.database.prepare(`
        INSERT OR IGNORE INTO support_requests (
          id, conversation_id, event_id, visitor_email, recipient_email,
          transcript_json, status, attempts, next_attempt_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'pending', 0, ?, ?)
      `),
      getSupportByConversation: this.database.prepare(`
        SELECT * FROM support_requests WHERE conversation_id = ?
      `),
      listDueSupport: this.database.prepare(`
        SELECT * FROM support_requests
        WHERE status IN ('pending', 'retrying') AND next_attempt_at <= ? AND attempts < 5
        ORDER BY created_at ASC LIMIT ?
      `),
      markSending: this.database.prepare(`
        UPDATE support_requests SET status = 'sending', attempts = attempts + 1 WHERE id = ?
      `),
      updateSummary: this.database.prepare(`
        UPDATE support_requests SET summary = ? WHERE id = ?
      `),
      markSent: this.database.prepare(`
        UPDATE support_requests
        SET status = 'sent', provider_message_id = ?, delivered_at = ?, last_error = NULL
        WHERE id = ?
      `),
      scheduleRetry: this.database.prepare(`
        UPDATE support_requests
        SET status = ?, next_attempt_at = ?, last_error = ?
        WHERE id = ?
      `),
      deleteOldConversations: this.database.prepare(`
        DELETE FROM conversations WHERE created_at < ?
      `),
    };
  }

  createConversation(eventId: string, locale: Locale): StoredConversation {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.statements.insertConversation.run(id, eventId, locale, now, now);
    return { id, eventId, locale, createdAt: now, updatedAt: now };
  }

  getConversation(id: string): StoredConversation | null {
    const row = this.statements.getConversation.get(id) as Row | undefined;
    return row ? conversationFromRow(row) : null;
  }

  touchConversation(id: string, locale: Locale): void {
    this.statements.updateConversation.run(locale, new Date().toISOString(), id);
  }

  addMessage(conversationId: string, role: StoredMessage["role"], content: string): void {
    this.statements.insertMessage.run(
      conversationId,
      role,
      content,
      new Date().toISOString(),
    );
  }

  listMessages(conversationId: string, limit = 24): StoredMessage[] {
    return (this.statements.listMessages.all(conversationId, limit) as Row[]).map(
      messageFromRow,
    );
  }

  createSupportRequest(input: {
    conversationId: string;
    eventId: string;
    visitorEmail: string;
    recipientEmail: string;
    transcriptJson: string;
  }): SupportRequest {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.statements.insertSupport.run(
      id,
      input.conversationId,
      input.eventId,
      input.visitorEmail,
      input.recipientEmail,
      input.transcriptJson,
      now,
      now,
    );
    const request = this.getSupportByConversation(input.conversationId);
    if (!request) throw new Error("Support request could not be created");
    return request;
  }

  getSupportByConversation(conversationId: string): SupportRequest | null {
    const row = this.statements.getSupportByConversation.get(conversationId) as
      | Row
      | undefined;
    return row ? supportFromRow(row) : null;
  }

  listDueSupportRequests(now: Date, limit = 10): SupportRequest[] {
    return (this.statements.listDueSupport.all(now.toISOString(), limit) as Row[]).map(
      supportFromRow,
    );
  }

  markSupportSending(id: string): void {
    this.statements.markSending.run(id);
  }

  updateSupportSummary(id: string, summary: string): void {
    this.statements.updateSummary.run(summary, id);
  }

  markSupportSent(id: string, providerMessageId: string): void {
    this.statements.markSent.run(providerMessageId, new Date().toISOString(), id);
  }

  scheduleSupportRetry(
    id: string,
    attempts: number,
    nextAttemptAt: Date,
    errorLabel: string,
  ): void {
    const status = attempts >= 5 ? "failed" : "retrying";
    this.statements.scheduleRetry.run(
      status,
      nextAttemptAt.toISOString(),
      errorLabel.slice(0, 160),
      id,
    );
  }

  deleteConversationsBefore(cutoff: Date): number {
    return Number(this.statements.deleteOldConversations.run(cutoff.toISOString()).changes);
  }

  close(): void {
    this.database.close();
  }
}
