export type Locale = "en" | "es";

export interface LocalizedText {
  en: string;
  es: string;
}

export interface EventTheme {
  primary: string;
  accent: string;
  background: string;
  surface: string;
  text: string;
}

export interface EventConfig {
  id: string;
  name: string;
  logoUrl: string;
  theme: EventTheme;
  welcomeMessage: LocalizedText;
  ticketUrl: string;
  supportEmail: string;
  privacyUrl?: string;
  knowledgeFile: string;
  dynamicDataFile: string;
}

export interface PublicEventConfig {
  id: string;
  name: string;
  logoUrl: string;
  theme: EventTheme;
  welcomeMessage: LocalizedText;
  ticketUrl: string;
  privacyUrl?: string;
}

export interface KnowledgeDocument {
  markdown: string;
}

export interface EventDynamicData {
  prices?: Array<{
    name: string;
    price: number;
    currency: string;
  }>;
  openingHours?: Array<{
    date: string;
    opensAt: string;
    closesAt: string;
  }>;
  availability?: {
    status: "available" | "limited" | "sold_out" | "unknown";
    updatedAt: string;
  };
  ticketUrl?: string;
}

export interface EventBundle {
  config: EventConfig;
  knowledge: KnowledgeDocument;
  dynamicData: EventDynamicData;
}

export interface RuntimeConfig {
  nodeEnv: string;
  host: string;
  port: number;
  appRoot: string;
  publicBaseUrl: string;
  databasePath: string;
  trustProxyHops: number;
  allowedFrameAncestors: string[];
  openRouter: {
    apiKey: string;
    model: string;
    reasoningEffort: "medium" | "high";
    baseUrl: string;
  };
  resend: {
    apiKey: string;
    from: string;
  };
  retentionDays: number;
  chatRateLimit: number;
  chatRateWindowSeconds: number;
  handoffRateLimit: number;
  handoffRateWindowSeconds: number;
  handoffRetryIntervalSeconds: number;
  logLevel: string;
}

export interface StoredMessage {
  id: number;
  conversationId: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
}

export interface StoredConversation {
  id: string;
  eventId: string;
  locale: Locale;
  createdAt: string;
  updatedAt: string;
}

export interface SupportRequest {
  id: string;
  conversationId: string;
  eventId: string;
  visitorEmail: string;
  recipientEmail: string;
  summary: string | null;
  transcriptJson: string;
  status: "pending" | "retrying" | "sending" | "sent" | "failed";
  attempts: number;
  nextAttemptAt: string;
  providerMessageId: string | null;
  lastError: string | null;
  createdAt: string;
  deliveredAt: string | null;
}

export interface GroundedAnswer {
  answer: string;
  resolved: boolean;
  offerHandoff: boolean;
  linkToTickets: boolean;
}
