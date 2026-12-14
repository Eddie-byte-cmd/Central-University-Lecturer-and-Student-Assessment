const DB_NAME = "central-evaluation";
const DB_VERSION = 2;
const encoder = new TextEncoder();

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("reviews")) db.createObjectStore("reviews", { keyPath: "id" });
      if (!db.objectStoreNames.contains("ledger")) db.createObjectStore("ledger", { keyPath: "receipt" });
      if (!db.objectStoreNames.contains("surveys")) db.createObjectStore("surveys", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transaction(store, mode, action) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const request = action(tx.objectStore(store));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => db.close();
    tx.onerror = () => reject(tx.error);
  });
}

const requestResult = (store, action) => transaction(store, "readonly", action);

export const ledger = {
  has: receipt => requestResult("ledger", store => store.get(receipt)),
  async salt() {
    const stored = await requestResult("ledger", store => store.get("salt"));
    if (stored) return stored.value;
    const value = crypto.randomUUID();
    await transaction("ledger", "readwrite", store => store.add({ receipt: "salt", value }));
    return value;
  },
  add: record => transaction("ledger", "readwrite", store => store.add(record))
};

export const reviewStore = {
  all: () => requestResult("reviews", store => store.getAll()),
  add: review => transaction("reviews", "readwrite", store => store.add(review)),
  update: review => transaction("reviews", "readwrite", store => store.put(review))
};

export const surveyStore = {
  add: survey => transaction("surveys", "readwrite", store => store.add(survey))
};

export async function makeReceipt(studentId, sessionId, salt) {
  if (!globalThis.crypto?.subtle) throw new Error("Secure hashing is unavailable in this browser.");
  const bytes = await crypto.subtle.digest("SHA-256", encoder.encode(`${studentId}${sessionId}${salt}`));
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}
