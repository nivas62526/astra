 export const JARVIS_TURN_CONTRACT_VERSION = 'JARVIS-TURN-1.0' as const;

export const JARVIS_CLIENTS = ['ANDROID', 'WINDOWS', 'WEB'] as const;
export type JarvisClient = (typeof JARVIS_CLIENTS)[number];

/**
 * ASTRA is the product and interface. These values identify the independent
 * assistant runtimes that may be addressed by name.
 */
export const ASTRA_AGENTS = ['JARVIS', 'FRIDAY'] as const;
export type AstraAgent = (typeof ASTRA_AGENTS)[number];
export const DEFAULT_ASTRA_AGENT: AstraAgent = 'JARVIS';

export type JarvisProviderResult =
  | {
      status: 'COMPLETED';
      provider: string;
      content: string;
    }
  | {
      status: 'NOT_CONFIGURED' | 'UNAVAILABLE';
      provider: null;
      reason: string;
    };

export interface JarvisTurnInput {
  conversationUeid?: string;
  conversationTitle?: string;
  message: string;
  client: JarvisClient;
  agent?: AstraAgent;
}

export interface JarvisContextMessage {
  ueid: string;
  role: string;
  content: string;
  createdAt?: Date;
}

export interface JarvisPersona {
  name: string;
  version: string;
  principles: string[];
}

export interface JarvisResponseProvider {
  respond(input: {
    conversationUeid: string;
    client: JarvisClient;
    message: string;
    context: JarvisContextMessage[];
    persona: JarvisPersona;
  }): Promise<JarvisProviderResult>;
}
