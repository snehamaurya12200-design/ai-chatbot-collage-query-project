import { ConversationRecord, MessageRecord } from './collegeDb';

const DB_NAME = 'arobix_conversations_db';
const DB_VERSION = 1;
const STORE_CONVERSATIONS = 'conversations';
const STORE_MESSAGES = 'messages';

const LEGACY_CONVS_KEY = 'arobix_conversations_v1';
const LEGACY_MSGS_KEY = 'arobix_messages_v1';

export function generateConversationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `conv-${crypto.randomUUID()}`;
  }
  return `conv-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function generateMessageId(prefix: 'u' | 'a'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function isIndexedDbAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openConversationDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error('IndexedDB is unavailable in this browser environment.'));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_CONVERSATIONS)) {
        const convStore = db.createObjectStore(STORE_CONVERSATIONS, { keyPath: 'id' });
        convStore.createIndex('updatedAtMs', 'updatedAtMs', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_MESSAGES)) {
        const msgStore = db.createObjectStore(STORE_MESSAGES, { keyPath: 'id' });
        msgStore.createIndex('conversationId', 'conversationId', { unique: false });
        msgStore.createIndex('createdAtMs', 'createdAtMs', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Failed to open conversation database.'));
    request.onblocked = () =>
      reject(new Error('Conversation database upgrade was blocked by another open tab.'));
  });
}

function sortConversationsLatestFirst(list: ConversationRecord[]): ConversationRecord[] {
  return [...list].sort((a, b) => {
    const bTime = b.updatedAtMs ?? b.createdAtMs ?? 0;
    const aTime = a.updatedAtMs ?? a.createdAtMs ?? 0;
    return bTime - aTime;
  });
}

function sortMessagesChronological(list: MessageRecord[]): MessageRecord[] {
  return [...list].sort((a, b) => (a.createdAtMs ?? 0) - (b.createdAtMs ?? 0));
}

function readLegacyFromLocalStorage(): {
  conversations: ConversationRecord[];
  messagesByConv: Record<string, MessageRecord[]>;
} {
  if (typeof window === 'undefined') {
    return { conversations: [], messagesByConv: {} };
  }
  try {
    const rawConvs = window.localStorage.getItem(LEGACY_CONVS_KEY);
    const rawMsgs = window.localStorage.getItem(LEGACY_MSGS_KEY);
    const conversations = rawConvs ? (JSON.parse(rawConvs) as ConversationRecord[]) : [];
    const messagesByConv = rawMsgs
      ? (JSON.parse(rawMsgs) as Record<string, MessageRecord[]>)
      : {};
    return {
      conversations: Array.isArray(conversations) ? conversations : [],
      messagesByConv:
        messagesByConv && typeof messagesByConv === 'object' ? messagesByConv : {},
    };
  } catch {
    return { conversations: [], messagesByConv: {} };
  }
}

function clearLegacyLocalStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LEGACY_CONVS_KEY);
    window.localStorage.removeItem(LEGACY_MSGS_KEY);
  } catch {
    // Ignore cleanup errors
  }
}

function writeFallbackLocalStorage(
  conversations: ConversationRecord[],
  messagesByConv: Record<string, MessageRecord[]>
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LEGACY_CONVS_KEY, JSON.stringify(conversations));
    window.localStorage.setItem(LEGACY_MSGS_KEY, JSON.stringify(messagesByConv));
  } catch {
    // Ignore quota errors
  }
}

export async function loadAllConversationsAndMessages(): Promise<{
  conversations: ConversationRecord[];
  messagesByConv: Record<string, MessageRecord[]>;
  storageWarning?: string;
}> {
  try {
    const db = await openConversationDb();

    const { conversations, messages } = await new Promise<{
      conversations: ConversationRecord[];
      messages: MessageRecord[];
    }>((resolve, reject) => {
      const tx = db.transaction([STORE_CONVERSATIONS, STORE_MESSAGES], 'readonly');
      const convReq = tx.objectStore(STORE_CONVERSATIONS).getAll();
      const msgReq = tx.objectStore(STORE_MESSAGES).getAll();

      let convResult: ConversationRecord[] = [];
      let msgResult: MessageRecord[] = [];

      convReq.onsuccess = () => {
        convResult = (convReq.result as ConversationRecord[]) || [];
      };
      msgReq.onsuccess = () => {
        msgResult = (msgReq.result as MessageRecord[]) || [];
      };
      tx.oncomplete = () => resolve({ conversations: convResult, messages: msgResult });
      tx.onerror = () =>
        reject(tx.error ?? new Error('Failed to read saved conversations from IndexedDB.'));
    });

    // Migrate any pre-existing localStorage conversations if IndexedDB is empty
    if (conversations.length === 0 && messages.length === 0) {
      const legacy = readLegacyFromLocalStorage();
      if (legacy.conversations.length > 0) {
        const tx = db.transaction([STORE_CONVERSATIONS, STORE_MESSAGES], 'readwrite');
        const convStore = tx.objectStore(STORE_CONVERSATIONS);
        const msgStore = tx.objectStore(STORE_MESSAGES);

        const baseNow = Date.now();
        legacy.conversations.forEach((c, idx) => {
          const ts = c.updatedAtMs ?? baseNow - idx * 1000;
          convStore.put({ ...c, createdAtMs: c.createdAtMs ?? ts, updatedAtMs: ts });
        });
        Object.entries(legacy.messagesByConv).forEach(([convId, msgs]) => {
          msgs.forEach((m, mIdx) => {
            msgStore.put({
              ...m,
              conversationId: m.conversationId || convId,
              createdAtMs: m.createdAtMs ?? baseNow + mIdx,
            });
          });
        });

        await new Promise<void>((resolve, reject) => {
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error('Migration failed.'));
        });

        db.close();
        clearLegacyLocalStorage();
        return {
          conversations: sortConversationsLatestFirst(legacy.conversations),
          messagesByConv: legacy.messagesByConv,
        };
      }
    }

    db.close();

    const grouped: Record<string, MessageRecord[]> = {};
    for (const msg of messages) {
      if (!msg.conversationId) continue;
      if (!grouped[msg.conversationId]) grouped[msg.conversationId] = [];
      grouped[msg.conversationId].push(msg);
    }
    for (const convId of Object.keys(grouped)) {
      grouped[convId] = sortMessagesChronological(grouped[convId]);
    }

    return {
      conversations: sortConversationsLatestFirst(conversations),
      messagesByConv: grouped,
    };
  } catch (err) {
    console.warn('IndexedDB unavailable, falling back to localStorage:', err);
    const legacy = readLegacyFromLocalStorage();
    return {
      conversations: sortConversationsLatestFirst(legacy.conversations),
      messagesByConv: legacy.messagesByConv,
      storageWarning: isIndexedDbAvailable()
        ? 'Browser database could not be opened; using fallback local storage.'
        : undefined,
    };
  }
}

export async function saveConversationAndMessagesToDb(
  conversation: ConversationRecord,
  newMessages: MessageRecord[],
  fallbackState?: {
    conversations: ConversationRecord[];
    messagesByConv: Record<string, MessageRecord[]>;
  }
): Promise<void> {
  try {
    const db = await openConversationDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_CONVERSATIONS, STORE_MESSAGES], 'readwrite');
      tx.objectStore(STORE_CONVERSATIONS).put(conversation);
      const msgStore = tx.objectStore(STORE_MESSAGES);
      for (const msg of newMessages) {
        msgStore.put(msg);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error('Failed to save conversation to IndexedDB.'));
    });
    db.close();
  } catch (err) {
    if (fallbackState) {
      writeFallbackLocalStorage(fallbackState.conversations, fallbackState.messagesByConv);
      return;
    }
    throw err;
  }
}

export async function updateConversationInDb(
  conversation: ConversationRecord,
  fallbackConversations?: ConversationRecord[],
  fallbackMessages?: Record<string, MessageRecord[]>
): Promise<void> {
  try {
    const db = await openConversationDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_CONVERSATIONS], 'readwrite');
      tx.objectStore(STORE_CONVERSATIONS).put(conversation);
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error('Failed to update conversation title in IndexedDB.'));
    });
    db.close();
  } catch (err) {
    if (fallbackConversations && fallbackMessages) {
      writeFallbackLocalStorage(fallbackConversations, fallbackMessages);
      return;
    }
    throw err;
  }
}

export async function deleteConversationFromDb(
  conversationId: string,
  fallbackConversations?: ConversationRecord[],
  fallbackMessages?: Record<string, MessageRecord[]>
): Promise<void> {
  try {
    const db = await openConversationDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_CONVERSATIONS, STORE_MESSAGES], 'readwrite');
      tx.objectStore(STORE_CONVERSATIONS).delete(conversationId);
      const msgStore = tx.objectStore(STORE_MESSAGES);
      const idx = msgStore.index('conversationId');
      const cursorReq = idx.openKeyCursor(IDBKeyRange.only(conversationId));
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          msgStore.delete(cursor.primaryKey);
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error('Failed to delete conversation from IndexedDB.'));
    });
    db.close();
  } catch (err) {
    if (fallbackConversations && fallbackMessages) {
      writeFallbackLocalStorage(fallbackConversations, fallbackMessages);
      return;
    }
    throw err;
  }
}

export async function clearAllConversationsFromDb(): Promise<void> {
  clearLegacyLocalStorage();
  try {
    const db = await openConversationDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_CONVERSATIONS, STORE_MESSAGES], 'readwrite');
      tx.objectStore(STORE_CONVERSATIONS).clear();
      tx.objectStore(STORE_MESSAGES).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error('Failed to clear conversation history from IndexedDB.'));
    });
    db.close();
  } catch (err) {
    console.warn('Could not clear IndexedDB stores:', err);
  }
}

export function conversationMatchesSearch(
  conv: ConversationRecord,
  query: string,
  messages?: MessageRecord[]
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (conv.title.toLowerCase().includes(q)) return true;
  if ((conv.category || '').toLowerCase().includes(q)) return true;
  if ((conv.lastMessagePreview || '').toLowerCase().includes(q)) return true;
  if (messages && messages.length > 0) {
    return messages.some((m) => m.text.toLowerCase().includes(q));
  }
  return false;
}

