import { promises as fs } from 'fs'
import os from 'os'
import path from 'path'
import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocsFromServer,
  orderBy,
  query,
  serverTimestamp as clientServerTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type DocumentData,
  type OrderByDirection,
  type UpdateData,
} from 'firebase/firestore'
import { cert, getApp as getAdminApp, getApps as getAdminApps, initializeApp as initializeAdminApp, type ServiceAccount } from 'firebase-admin/app'
import {
  FieldValue as AdminFieldValue,
  getFirestore as getAdminFirestore,
  initializeFirestore as initializeAdminFirestore,
  type Firestore as AdminFirestore,
} from 'firebase-admin/firestore'
import { db as clientDb } from './firebase'

const DEFAULT_FIRESTORE_TIMEOUT_MS = 8000

let cachedAdminDb: AdminFirestore | null | undefined

function isConfiguredValue(value?: string): value is string {
  if (!value) return false
  const trimmed = value.trim()
  if (!trimmed) return false
  return (
    !trimmed.startsWith('your-') &&
    !trimmed.includes('your_') &&
    !trimmed.includes('placeholder')
  )
}

export function isServerlessRuntime(): boolean {
  return Boolean(
    process.env.VERCEL ||
      process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.LAMBDA_TASK_ROOT
  )
}

export function getFirestoreDatabaseId(): string {
  return (
    process.env.NEXT_PUBLIC_FIREBASE_DATABASE_ID ||
    process.env.FIREBASE_DATABASE_ID ||
    '(default)'
  )
}

function parseServiceAccountFromEnv(): ServiceAccount | null {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_KEY
  if (isConfiguredValue(rawJson)) {
    try {
      const parsed = JSON.parse(rawJson) as Record<string, unknown>
      const projectId =
        (typeof parsed.project_id === 'string' && parsed.project_id) ||
        (typeof parsed.projectId === 'string' && parsed.projectId) ||
        ''
      const clientEmail =
        (typeof parsed.client_email === 'string' && parsed.client_email) ||
        (typeof parsed.clientEmail === 'string' && parsed.clientEmail) ||
        ''
      const privateKey =
        (typeof parsed.private_key === 'string' && parsed.private_key) ||
        (typeof parsed.privateKey === 'string' && parsed.privateKey) ||
        ''

      if (projectId && clientEmail && privateKey) {
        return {
          projectId,
          clientEmail,
          privateKey: privateKey.replace(/\\n/g, '\n'),
        }
      }
    } catch (err) {
      console.warn('[Firebase Admin] Failed to parse FIREBASE_SERVICE_ACCOUNT_KEY JSON:', err)
    }
  }

  const projectId =
    process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL
  const privateKey = process.env.FIREBASE_PRIVATE_KEY

  if (
    isConfiguredValue(projectId) &&
    isConfiguredValue(clientEmail) &&
    isConfiguredValue(privateKey)
  ) {
    return {
      projectId,
      clientEmail,
      privateKey: privateKey.replace(/\\n/g, '\n'),
    }
  }

  return null
}

export function getAdminDb(): AdminFirestore | null {
  if (cachedAdminDb !== undefined) {
    return cachedAdminDb
  }

  const serviceAccount = parseServiceAccountFromEnv()
  if (!serviceAccount) {
    cachedAdminDb = null
    return null
  }

  const appName = 'sundegreen-admin'
  const existing = getAdminApps().find(app => app.name === appName)
  const adminApp =
    existing ||
    initializeAdminApp(
      {
        credential: cert(serviceAccount),
        projectId: serviceAccount.projectId,
      },
      appName
    )

  const databaseId = getFirestoreDatabaseId()
  try {
    cachedAdminDb = initializeAdminFirestore(
      adminApp,
      { preferRest: true },
      databaseId
    )
  } catch {
    cachedAdminDb = getAdminFirestore(
      existing ? getAdminApp(appName) : adminApp,
      databaseId
    )
  }

  return cachedAdminDb
}

export function hasClientFirebaseConfig(): boolean {
  return (
    isConfiguredValue(process.env.NEXT_PUBLIC_FIREBASE_API_KEY) &&
    isConfiguredValue(process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID)
  )
}

export function hasAnyFirebaseConfig(): boolean {
  return Boolean(getAdminDb()) || hasClientFirebaseConfig()
}

export function getServerTimestampValue(): unknown {
  return getAdminDb() ? AdminFieldValue.serverTimestamp() : clientServerTimestamp()
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function stripUndefined(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value
      .filter(item => item !== undefined)
      .map(item => stripUndefined(item))
  }
  if (isPlainObject(value)) {
    const cleaned: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        cleaned[k] = stripUndefined(v)
      }
    }
    return cleaned
  }
  return value
}

function sanitizeDocumentData(data: Record<string, unknown>): Record<string, unknown> {
  return stripUndefined(data) as Record<string, unknown>
}

export async function withTimeout<T>(
  promise: Promise<T>,
  label: string,
  timeoutMs = DEFAULT_FIRESTORE_TIMEOUT_MS
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out`)), timeoutMs)
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

export function formatFirestoreErrorMessage(action: string, err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err)
  return `${action} failed: ${raw}. Verify Vercel Firebase environment variables (including NEXT_PUBLIC_FIREBASE_DATABASE_ID) and Firestore permissions or configure FIREBASE_SERVICE_ACCOUNT_KEY.`
}

export function getMissingFirebaseConfigError(resourceName: string): string {
  return `Cannot save ${resourceName} in this serverless environment because Firebase is not configured. Add NEXT_PUBLIC_FIREBASE_* (and NEXT_PUBLIC_FIREBASE_DATABASE_ID if using a named database) or FIREBASE_SERVICE_ACCOUNT_KEY in Vercel Environment Variables.`
}

// ─── FIRESTORE CRUD HELPERS (ADMIN SDK PREFERRED, CLIENT SDK FALLBACK) ───────

export async function listFirestoreCollection<T>(
  collectionName: string,
  order?: { field: string; direction: OrderByDirection }
): Promise<T[]> {
  const adminDb = getAdminDb()
  if (adminDb) {
    const ref = order
      ? adminDb.collection(collectionName).orderBy(order.field, order.direction)
      : adminDb.collection(collectionName)
    const snap = await withTimeout(ref.get(), `Firestore ${collectionName} fetch`)
    return snap.docs.map(d => ({ id: d.id, ...d.data() }) as unknown as T)
  }

  const colRef = collection(clientDb, collectionName)
  const q = order ? query(colRef, orderBy(order.field, order.direction)) : colRef
  const snap = await withTimeout(getDocsFromServer(q), `Firestore ${collectionName} fetch`)
  return snap.docs.map(d => ({ id: d.id, ...d.data() }) as unknown as T)
}

export async function getFirestoreDocument<T>(
  collectionName: string,
  docId: string
): Promise<T | null> {
  const adminDb = getAdminDb()
  if (adminDb) {
    const snap = await withTimeout(
      adminDb.collection(collectionName).doc(docId).get(),
      `Firestore ${collectionName}/${docId} fetch`
    )
    if (!snap.exists) return null
    return { id: snap.id, ...snap.data() } as unknown as T
  }

  const snap = await withTimeout(
    getDocFromServer(doc(clientDb, collectionName, docId)),
    `Firestore ${collectionName}/${docId} fetch`
  )
  if (!snap.exists()) return null
  return { id: snap.id, ...snap.data() } as unknown as T
}

export async function addFirestoreDocument(
  collectionName: string,
  data: Record<string, unknown>
): Promise<string> {
  const sanitized = sanitizeDocumentData(data)
  const adminDb = getAdminDb()
  if (adminDb) {
    const ref = await withTimeout(
      adminDb.collection(collectionName).add(sanitized),
      `Firestore ${collectionName} add`
    )
    return ref.id
  }

  const { addDoc } = await import('firebase/firestore')
  const ref = await withTimeout(
    addDoc(collection(clientDb, collectionName), sanitized),
    `Firestore ${collectionName} add`
  )
  return ref.id
}

export async function setFirestoreDocument(
  collectionName: string,
  docId: string,
  data: Record<string, unknown>,
  merge = false
): Promise<void> {
  const sanitized = sanitizeDocumentData(data)
  const adminDb = getAdminDb()
  if (adminDb) {
    await withTimeout(
      adminDb.collection(collectionName).doc(docId).set(sanitized, { merge }),
      `Firestore ${collectionName}/${docId} write`
    )
    return
  }

  await withTimeout(
    setDoc(doc(clientDb, collectionName, docId), sanitized, { merge }),
    `Firestore ${collectionName}/${docId} write`
  )
}

export async function updateFirestoreDocument(
  collectionName: string,
  docId: string,
  data: Record<string, unknown>
): Promise<void> {
  const sanitized = sanitizeDocumentData(data)
  const adminDb = getAdminDb()
  if (adminDb) {
    await withTimeout(
      adminDb.collection(collectionName).doc(docId).update(sanitized),
      `Firestore ${collectionName}/${docId} update`
    )
    return
  }

  await withTimeout(
    updateDoc(doc(clientDb, collectionName, docId), sanitized as UpdateData<DocumentData>),
    `Firestore ${collectionName}/${docId} update`
  )
}

export async function deleteFirestoreDocument(
  collectionName: string,
  docId: string
): Promise<void> {
  const adminDb = getAdminDb()
  if (adminDb) {
    await withTimeout(
      adminDb.collection(collectionName).doc(docId).delete(),
      `Firestore ${collectionName}/${docId} delete`
    )
    return
  }

  await withTimeout(
    deleteDoc(doc(clientDb, collectionName, docId)),
    `Firestore ${collectionName}/${docId} delete`
  )
}

export async function batchSetFirestoreDocuments(
  collectionName: string,
  entries: Array<{ id: string; data: Record<string, unknown> }>,
  merge = true
): Promise<void> {
  if (entries.length === 0) return

  const adminDb = getAdminDb()
  if (adminDb) {
    const batch = adminDb.batch()
    for (const entry of entries) {
      batch.set(
        adminDb.collection(collectionName).doc(entry.id),
        sanitizeDocumentData(entry.data),
        { merge }
      )
    }
    await withTimeout(batch.commit(), `Firestore ${collectionName} batch write`)
    return
  }

  const batch = writeBatch(clientDb)
  for (const entry of entries) {
    batch.set(
      doc(clientDb, collectionName, entry.id),
      sanitizeDocumentData(entry.data),
      { merge }
    )
  }
  await withTimeout(batch.commit(), `Firestore ${collectionName} batch write`)
}

// ─── SERVERLESS-SAFE LOCAL JSON STORAGE HELPERS ─────────────────────────────

export function getSeedDataFilePath(filename: string): string {
  return path.join(process.cwd(), 'data', filename)
}

export function getWritableDataFilePath(filename: string): string {
  if (isServerlessRuntime()) {
    return path.join(os.tmpdir(), filename)
  }
  return getSeedDataFilePath(filename)
}

export async function readLocalJsonFile<T>(filename: string, defaultValue: T): Promise<T> {
  const primaryPath = getWritableDataFilePath(filename)
  try {
    const raw = await fs.readFile(primaryPath, 'utf8')
    return raw ? (JSON.parse(raw) as T) : defaultValue
  } catch {
    if (isServerlessRuntime()) {
      try {
        const seedRaw = await fs.readFile(getSeedDataFilePath(filename), 'utf8')
        return seedRaw ? (JSON.parse(seedRaw) as T) : defaultValue
      } catch {
        return defaultValue
      }
    }
    return defaultValue
  }
}

export async function writeLocalJsonFile(filename: string, data: unknown): Promise<string> {
  const filePath = getWritableDataFilePath(filename)
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf8')
  return filePath
}
