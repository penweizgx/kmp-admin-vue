export type AiLocale = 'en-US' | 'zh-CN';

export interface AiCitation {
  doc_path: string;
  score: number;
  section: string;
  snippet: string;
  title: string;
}

export interface AiNavigationAction {
  description: string;
  label: string;
  menu_breadcrumb: string;
  route_path: string;
}

export interface AiHealthInfo {
  indexed_chunks: number;
  indexed_files: number;
  llm_configured: boolean;
  llm_model: string;
  retrieval_mode: string;
  status: string;
  version: string;
}

export interface AiMetadataPayload {
  citations: AiCitation[];
  intent: string;
  navigations: AiNavigationAction[];
  retrieval_mode: string;
  thread_id: string;
}

export interface AiChatMessage {
  citations?: AiCitation[];
  content: string;
  error?: boolean;
  id: string;
  intent?: string;
  navigations?: AiNavigationAction[];
  role: 'assistant' | 'user';
  streaming?: boolean;
}

export interface AiRequestHeadersContext {
  accessToken?: null | string;
  campusId?: null | string;
  tenantId?: null | string;
}

export interface ParsedSseFrame {
  data: string;
  event: string;
}
