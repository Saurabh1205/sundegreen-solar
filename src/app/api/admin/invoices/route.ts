import { NextRequest, NextResponse } from 'next/server'
import { Invoice, InvoiceItem, ConsultationEntry } from '../../../../types'
import {
  formatFirestoreErrorMessage,
  getMissingFirebaseConfigError,
  hasAnyFirebaseConfig,
  isServerlessRuntime,
  listFirestoreCollection,
  readLocalJsonFile,
  setFirestoreDocument,
  updateFirestoreDocument,
  writeLocalJsonFile,
} from '../../../../lib/serverStorage'

const ADMIN_PIN = process.env.ADMIN_IMPORT_PIN || 'sundegreen2024'
const INVOICES_FILE = 'invoices.json'
const CONSULTATIONS_FILE = 'consultations.json'

export async function GET() {
  try {
    if (hasAnyFirebaseConfig()) {
      try {
        const invoices = await listFirestoreCollection<Invoice>('invoices')
        return NextResponse.json(invoices)
      } catch (dbErr) {
        console.warn('Firestore invoices fetch failed, falling back to local file:', dbErr)
      }
    }

    const invoices = await readLocalJsonFile<Invoice[]>(INVOICES_FILE, [])
    return NextResponse.json(invoices)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { pin, invoice } = body

    if (pin !== ADMIN_PIN) {
      return NextResponse.json({ error: 'Invalid PIN' }, { status: 401 })
    }

    if (!invoice || !invoice.leadId || !invoice.customerName || !invoice.items?.length) {
      return NextResponse.json({ error: 'Missing invoice data' }, { status: 400 })
    }

    const firebaseEnabled = hasAnyFirebaseConfig()
    if (!firebaseEnabled && isServerlessRuntime()) {
      return NextResponse.json(
        { error: getMissingFirebaseConfigError('invoices') },
        { status: 503 }
      )
    }

    // Read existing invoices to check length/generate auto invoice number
    let existingInvoices: Invoice[] = []
    if (firebaseEnabled) {
      try {
        existingInvoices = await listFirestoreCollection<Invoice>('invoices')
      } catch (readErr) {
        if (!invoice.invoiceNo) {
          if (isServerlessRuntime()) {
            return NextResponse.json(
              { error: formatFirestoreErrorMessage('Firestore invoice read', readErr) },
              { status: 500 }
            )
          }
          existingInvoices = await readLocalJsonFile<Invoice[]>(INVOICES_FILE, [])
        }
      }
    } else {
      existingInvoices = await readLocalJsonFile<Invoice[]>(INVOICES_FILE, [])
    }

    // Auto-generate invoice number if not provided
    const nextNum = existingInvoices.length + 44 // starting offset to match SL/26-27/043 sequence
    const generatedInvoiceNo = invoice.invoiceNo || `SL/26-27/${String(nextNum).padStart(3, '0')}`
    const invoiceId = invoice.id || `inv-${Date.now()}`

    // Calculate/reverify totals
    let taxableSubtotal = 0
    let totalCOGS = 0

    const processedItems = invoice.items.map((item: InvoiceItem) => {
      const qty = Number(item.qty) || 0
      const costPrice = Number(item.costPrice) || 0
      const rate = Number(item.rate) || 0
      const amount = qty * rate
      const cgstRate = Number(item.cgstRate) || 0
      const sgstRate = Number(item.sgstRate) || 0
      const cgstAmount = (amount * cgstRate) / 100
      const sgstAmount = (amount * sgstRate) / 100

      taxableSubtotal += amount
      totalCOGS += qty * costPrice

      return {
        ...item,
        qty,
        costPrice,
        rate,
        amount,
        cgstRate,
        sgstRate,
        cgstAmount: Number(cgstAmount.toFixed(2)),
        sgstAmount: Number(sgstAmount.toFixed(2)),
      }
    })

    // Apply overall discount
    let discountAmount = 0
    const discountVal = Number(invoice.discountValue) || 0
    if (invoice.discountType === 'percent') {
      discountAmount = (taxableSubtotal * discountVal) / 100
    } else if (invoice.discountType === 'flat') {
      discountAmount = discountVal
    }
    discountAmount = Number(discountAmount.toFixed(2))

    const finalTaxableValue = Number((taxableSubtotal - discountAmount).toFixed(2))

    // Recompute taxes based on the discounted value proportions
    let totalCgst = 0
    let totalSgst = 0

    processedItems.forEach((item: InvoiceItem) => {
      const proportion = taxableSubtotal > 0 ? item.amount / taxableSubtotal : 0
      const itemDiscount = discountAmount * proportion
      const itemTaxable = item.amount - itemDiscount

      item.cgstAmount = Number(((itemTaxable * item.cgstRate) / 100).toFixed(2))
      item.sgstAmount = Number(((itemTaxable * item.sgstRate) / 100).toFixed(2))

      totalCgst += item.cgstAmount
      totalSgst += item.sgstAmount
    })

    totalCgst = Number(totalCgst.toFixed(2))
    totalSgst = Number(totalSgst.toFixed(2))

    const rawTotal = finalTaxableValue + totalCgst + totalSgst
    const grandTotal = Math.round(rawTotal)
    const roundOff = Number((grandTotal - rawTotal).toFixed(2))

    const fullInvoice: Invoice = {
      ...invoice,
      id: invoiceId,
      invoiceNo: generatedInvoiceNo,
      items: processedItems,
      discountAmount,
      taxableValue: finalTaxableValue,
      totalCgst,
      totalSgst,
      roundOff,
      totalAmount: grandTotal,
      totalCostPrice: totalCOGS,
      createdAt: invoice.createdAt || new Date().toISOString(),
    }

    // Save Invoice & Update Lead Status in Firestore
    if (firebaseEnabled) {
      try {
        await setFirestoreDocument('invoices', invoiceId, fullInvoice as Record<string, unknown>)

        try {
          await updateFirestoreDocument('consultations', String(invoice.leadId), {
            status: 'Billed',
            invoiceNo: generatedInvoiceNo,
            installedAt: invoice.dated || new Date().toISOString().split('T')[0],
          })
        } catch (leadErr) {
          console.warn('Firestore lead status update skipped/failed after invoice save:', leadErr)
        }

        return NextResponse.json({ success: true, invoice: fullInvoice })
      } catch (dbErr) {
        console.warn('Firestore invoice save failed:', dbErr)
        if (isServerlessRuntime()) {
          return NextResponse.json(
            { error: formatFirestoreErrorMessage('Firestore invoice save', dbErr) },
            { status: 500 }
          )
        }
      }
    }

    // Local development fallback (never touches read-only /var/task on serverless)
    const localInvoices = await readLocalJsonFile<Invoice[]>(INVOICES_FILE, [])
    localInvoices.push(fullInvoice)
    await writeLocalJsonFile(INVOICES_FILE, localInvoices)

    const localConsultations = await readLocalJsonFile<ConsultationEntry[]>(CONSULTATIONS_FILE, [])
    const leadIndex = localConsultations.findIndex(c => String(c.id) === String(invoice.leadId))
    if (leadIndex > -1) {
      localConsultations[leadIndex].status = 'Billed'
      localConsultations[leadIndex].invoiceNo = generatedInvoiceNo
      localConsultations[leadIndex].installedAt = invoice.dated || new Date().toISOString().split('T')[0]
      await writeLocalJsonFile(CONSULTATIONS_FILE, localConsultations)
    }

    return NextResponse.json({ success: true, invoice: fullInvoice })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
