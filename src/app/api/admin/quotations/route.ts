import { NextRequest, NextResponse } from 'next/server'
import { Quotation } from '../../../../types'
import {
  formatFirestoreErrorMessage,
  getMissingFirebaseConfigError,
  hasAnyFirebaseConfig,
  isServerlessRuntime,
  listFirestoreCollection,
  readLocalJsonFile,
  setFirestoreDocument,
  writeLocalJsonFile,
} from '../../../../lib/serverStorage'

const ADMIN_PIN = process.env.ADMIN_IMPORT_PIN || 'sundegreen2024'
const QUOTATIONS_FILE = 'quotations.json'

export async function GET() {
  try {
    if (hasAnyFirebaseConfig()) {
      try {
        const quotations = await listFirestoreCollection<Quotation>('quotations')
        return NextResponse.json(quotations)
      } catch (dbErr) {
        console.warn('Firestore quotations fetch failed, falling back to local file:', dbErr)
      }
    }

    const quotations = await readLocalJsonFile<Quotation[]>(QUOTATIONS_FILE, [])
    return NextResponse.json(quotations)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { pin, quotation } = body

    if (pin !== ADMIN_PIN) {
      return NextResponse.json({ error: 'Invalid PIN' }, { status: 401 })
    }

    if (!quotation || !quotation.customerName || !quotation.customerPhone || !quotation.items?.length) {
      return NextResponse.json({ error: 'Missing quotation data' }, { status: 400 })
    }

    const firebaseEnabled = hasAnyFirebaseConfig()
    if (!firebaseEnabled && isServerlessRuntime()) {
      return NextResponse.json(
        { error: getMissingFirebaseConfigError('quotations') },
        { status: 503 }
      )
    }

    let existingQuotations: Quotation[] = []
    if (firebaseEnabled) {
      try {
        existingQuotations = await listFirestoreCollection<Quotation>('quotations')
      } catch (readErr) {
        if (!quotation.refNo) {
          if (isServerlessRuntime()) {
            return NextResponse.json(
              { error: formatFirestoreErrorMessage('Firestore quotation read', readErr) },
              { status: 500 }
            )
          }
          existingQuotations = await readLocalJsonFile<Quotation[]>(QUOTATIONS_FILE, [])
        }
      }
    } else {
      existingQuotations = await readLocalJsonFile<Quotation[]>(QUOTATIONS_FILE, [])
    }

    // Generate reference number (starts from 216 offset to match quotation PDF)
    const nextRef = existingQuotations.length + 216
    const generatedRefNo = quotation.refNo || String(nextRef)
    const quoteId = quotation.id || `quote-${Date.now()}`

    const fullQuotation: Quotation = {
      ...quotation,
      id: quoteId,
      refNo: generatedRefNo,
      createdAt: quotation.createdAt || new Date().toISOString(),
    }

    if (firebaseEnabled) {
      try {
        await setFirestoreDocument('quotations', quoteId, fullQuotation as Record<string, unknown>)
        return NextResponse.json({ success: true, quotation: fullQuotation })
      } catch (dbErr) {
        console.warn('Firestore quotation save failed:', dbErr)
        if (isServerlessRuntime()) {
          return NextResponse.json(
            { error: formatFirestoreErrorMessage('Firestore quotation save', dbErr) },
            { status: 500 }
          )
        }
      }
    }

    // Local development fallback (never touches read-only /var/task on serverless)
    const localQuotes = await readLocalJsonFile<Quotation[]>(QUOTATIONS_FILE, [])
    localQuotes.push(fullQuotation)
    await writeLocalJsonFile(QUOTATIONS_FILE, localQuotes)

    return NextResponse.json({ success: true, quotation: fullQuotation })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
