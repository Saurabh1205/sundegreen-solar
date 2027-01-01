import { NextRequest, NextResponse } from 'next/server'
import {
  batchSetFirestoreDocuments,
  formatFirestoreErrorMessage,
  getMissingFirebaseConfigError,
  hasAnyFirebaseConfig,
  isServerlessRuntime,
  readLocalJsonFile,
  setFirestoreDocument,
  writeLocalJsonFile,
} from '../../../../lib/serverStorage'

const ADMIN_PIN = process.env.ADMIN_IMPORT_PIN || 'sundegreen2024'

type ImportResultEntry = { success: boolean; count: number; error?: string }

async function saveCollectionImport(
  collectionName: string,
  filename: string,
  items: Array<Record<string, unknown>>,
  getDocId: (item: Record<string, unknown>) => string
): Promise<ImportResultEntry> {
  const firebaseEnabled = hasAnyFirebaseConfig()
  if (firebaseEnabled) {
    try {
      await batchSetFirestoreDocuments(
        collectionName,
        items.map(item => ({ id: getDocId(item), data: item })),
        true
      )
      if (!isServerlessRuntime()) {
        await writeLocalJsonFile(filename, items)
      }
      return { success: true, count: items.length }
    } catch (dbErr) {
      console.warn(`Firestore ${collectionName} write failed:`, dbErr)
      if (isServerlessRuntime()) {
        return {
          success: false,
          count: 0,
          error: formatFirestoreErrorMessage(`Firestore ${collectionName} import`, dbErr),
        }
      }
    }
  }

  await writeLocalJsonFile(filename, items)
  return { success: true, count: items.length }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { pin, data } = body

    if (pin !== ADMIN_PIN) {
      return NextResponse.json({ error: 'Invalid PIN' }, { status: 401 })
    }

    const firebaseEnabled = hasAnyFirebaseConfig()
    if (!firebaseEnabled && isServerlessRuntime()) {
      return NextResponse.json(
        { error: getMissingFirebaseConfigError('imported site content') },
        { status: 503 }
      )
    }

    const results: Record<string, ImportResultEntry> = {}

    if (data.siteConfig) {
      let saved = false
      let errorMsg: string | undefined
      if (firebaseEnabled) {
        try {
          await setFirestoreDocument('siteConfig', 'main', data.siteConfig as Record<string, unknown>, true)
          saved = true
        } catch (e) {
          console.warn('Firestore siteConfig write failed:', e)
          errorMsg = formatFirestoreErrorMessage('Firestore siteConfig import', e)
        }
      }
      if (!isServerlessRuntime()) {
        await writeLocalJsonFile('siteConfig.json', data.siteConfig)
        saved = true
      }
      results.siteConfig = saved
        ? { success: true, count: 1 }
        : { success: false, count: 0, error: errorMsg }
    }

    if (data.stats) {
      let saved = false
      let errorMsg: string | undefined
      if (firebaseEnabled) {
        try {
          await setFirestoreDocument('siteConfig', 'main', { stats: data.stats }, true)
          saved = true
        } catch (e) {
          console.warn('Firestore stats write failed:', e)
          errorMsg = formatFirestoreErrorMessage('Firestore stats import', e)
        }
      }
      if (!isServerlessRuntime()) {
        const existing = await readLocalJsonFile<Record<string, unknown>>('siteConfig.json', {})
        await writeLocalJsonFile('siteConfig.json', { ...existing, stats: data.stats })
        saved = true
      }
      results.stats = saved
        ? { success: true, count: data.stats.length }
        : { success: false, count: 0, error: errorMsg }
    }

    if (data.services?.length) {
      results.services = await saveCollectionImport(
        'services',
        'services.json',
        data.services,
        item => String(item.id || item.title)
      )
    }

    if (data.projects?.length) {
      results.projects = await saveCollectionImport(
        'projects',
        'projects.json',
        data.projects,
        item => String(item.id || item.title)
      )
    }

    if (data.testimonials?.length) {
      results.testimonials = await saveCollectionImport(
        'testimonials',
        'testimonials.json',
        data.testimonials,
        item => String(item.id || item.name)
      )
    }

    if (data.faqs?.length) {
      results.faqs = await saveCollectionImport(
        'faqs',
        'faqs.json',
        data.faqs,
        item => String(item.id || item.order)
      )
    }

    if (data.blogPosts?.length) {
      results.blogPosts = await saveCollectionImport(
        'blogPosts',
        'blogPosts.json',
        data.blogPosts,
        item => String(item.slug || item.title)
      )
    }

    return NextResponse.json({ success: true, results })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
