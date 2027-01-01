import { NextRequest, NextResponse } from 'next/server'
import { CatalogItem } from '../../../../types'
import {
  batchSetFirestoreDocuments,
  deleteFirestoreDocument,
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
const CATALOG_FILE = 'catalog.json'

const defaultCatalog: CatalogItem[] = [
  { id: 'solar-panel', name: 'Solar Panel', hsn: '85414012', costPrice: 12000.00, rate: 14450.00, per: 'NOS', cgstRate: 2.5, sgstRate: 2.5 },
  { id: 'solar-inverter', name: 'SOLAR INVERTER', hsn: '85044090', costPrice: 9500.00, rate: 11950.00, per: 'NOS', cgstRate: 2.5, sgstRate: 2.5 },
  { id: 'base-plate', name: 'BASE PLATE', hsn: '72109010', costPrice: 200.00, rate: 260.00, per: 'KGS', cgstRate: 9.0, sgstRate: 9.0 },
  { id: 'gi-tube', name: 'GI TUBE', hsn: '730619', costPrice: 110.00, rate: 141.67, per: 'KGS', cgstRate: 9.0, sgstRate: 9.0 },
  { id: 'electric-item', name: 'ELECTRIC ITEM', hsn: '39172310', costPrice: 800.00, rate: 1020.00, per: 'NOS', cgstRate: 9.0, sgstRate: 9.0 },
  { id: 'labour-charges', name: 'LABOUR CHARGES', hsn: '995421', costPrice: 0.00, rate: 3500.00, per: 'NOS', cgstRate: 9.0, sgstRate: 9.0 },
  { id: 'dcdb-2-in-2-out', name: 'DCDB - 2 IN 2 OUT', hsn: '85371000', costPrice: 3500.00, rate: 4500.00, per: 'NOS', cgstRate: 9.0, sgstRate: 9.0 },
  { id: 'acdb-1-phase-3kw', name: 'ACDB – SINGAL PHASE SYSTEM(3 KW)', hsn: '85371000', costPrice: 4200.00, rate: 5500.00, per: 'NOS', cgstRate: 9.0, sgstRate: 9.0 },
  { id: 'cable-ac-4mm', name: '4 SQ. MM 2 CORE AC CABLE – (POLYCAB)', hsn: '74130000', costPrice: 60.00, rate: 80.00, per: 'MTR', cgstRate: 9.0, sgstRate: 9.0 },
  { id: 'cable-earthing-16mm', name: '16 SQ. MM EARTHING CABLE', hsn: '74130000', costPrice: 90.00, rate: 120.00, per: 'MTR', cgstRate: 9.0, sgstRate: 9.0 },
  { id: 'cable-dc-4mm', name: '4 SQ MM 2 CORE DC CABLE (POLYCAB)', hsn: '74130000', costPrice: 70.00, rate: 90.00, per: 'MTR', cgstRate: 9.0, sgstRate: 9.0 },
  { id: 'earthing-rod-chemical', name: 'Earthling Rod with Chemical Bag', hsn: '85359090', costPrice: 1400.00, rate: 1800.00, per: 'NOS', cgstRate: 9.0, sgstRate: 9.0 },
  { id: 'gi-structure-hot-dip', name: 'GI Structure Hot Dip', hsn: '73089090', costPrice: 12000.00, rate: 15000.00, per: 'SET', cgstRate: 9.0, sgstRate: 9.0 },
  { id: 'electric-accessories', name: 'Electric Accessories', hsn: '85389090', costPrice: 1000.00, rate: 1500.00, per: 'SET', cgstRate: 9.0, sgstRate: 9.0 },
]

async function readLocalCatalog(): Promise<CatalogItem[]> {
  const parsed = await readLocalJsonFile<CatalogItem[]>(CATALOG_FILE, [])
  if (parsed.length > 0) {
    return parsed
  }
  if (!isServerlessRuntime()) {
    try {
      await writeLocalJsonFile(CATALOG_FILE, defaultCatalog)
    } catch {}
  }
  return defaultCatalog
}

export async function GET() {
  try {
    if (hasAnyFirebaseConfig()) {
      try {
        const items = await listFirestoreCollection<CatalogItem>('catalog')
        if (items.length === 0) {
          try {
            await batchSetFirestoreDocuments(
              'catalog',
              defaultCatalog.map(item => ({ id: item.id, data: item as Record<string, unknown> }))
            )
          } catch (seedErr) {
            console.warn('Firestore default catalog seed skipped:', seedErr)
          }
          return NextResponse.json(defaultCatalog)
        }
        return NextResponse.json(items)
      } catch (dbErr) {
        console.warn('Firestore catalog fetch failed or timed out, falling back to local file:', dbErr)
      }
    }

    const items = await readLocalCatalog()
    return NextResponse.json(items)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { pin, item } = body

    if (pin !== ADMIN_PIN) {
      return NextResponse.json({ error: 'Invalid PIN' }, { status: 401 })
    }

    if (!item || !item.name) {
      return NextResponse.json({ error: 'Missing item data' }, { status: 400 })
    }

    const firebaseEnabled = hasAnyFirebaseConfig()
    if (!firebaseEnabled && isServerlessRuntime()) {
      return NextResponse.json(
        { error: getMissingFirebaseConfigError('catalog items') },
        { status: 503 }
      )
    }

    const itemId = item.id || item.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
    const updatedItem: CatalogItem = {
      ...item,
      id: itemId,
      costPrice: Number(item.costPrice) || 0,
      rate: Number(item.rate) || 0,
      cgstRate: Number(item.cgstRate) || 0,
      sgstRate: Number(item.sgstRate) || 0,
    }

    if (firebaseEnabled) {
      try {
        await setFirestoreDocument('catalog', itemId, updatedItem as Record<string, unknown>, true)
        return NextResponse.json({ success: true, item: updatedItem })
      } catch (dbErr) {
        console.warn('Firestore catalog save failed:', dbErr)
        if (isServerlessRuntime()) {
          return NextResponse.json(
            { error: formatFirestoreErrorMessage('Firestore catalog save', dbErr) },
            { status: 500 }
          )
        }
      }
    }

    const items = await readLocalCatalog()
    const index = items.findIndex(i => i.id === itemId)
    if (index > -1) {
      items[index] = { ...items[index], ...updatedItem }
    } else {
      items.push(updatedItem)
    }
    await writeLocalJsonFile(CATALOG_FILE, items)

    return NextResponse.json({ success: true, item: updatedItem })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const url = new URL(req.url)
    const itemId = url.searchParams.get('id')
    const pin = url.searchParams.get('pin')

    if (pin !== ADMIN_PIN) {
      return NextResponse.json({ error: 'Invalid PIN' }, { status: 401 })
    }

    if (!itemId) {
      return NextResponse.json({ error: 'Missing item ID' }, { status: 400 })
    }

    const firebaseEnabled = hasAnyFirebaseConfig()
    if (!firebaseEnabled && isServerlessRuntime()) {
      return NextResponse.json(
        { error: getMissingFirebaseConfigError('catalog items') },
        { status: 503 }
      )
    }

    if (firebaseEnabled) {
      try {
        await deleteFirestoreDocument('catalog', itemId)
        return NextResponse.json({ success: true })
      } catch (dbErr) {
        console.warn('Firestore catalog delete failed:', dbErr)
        if (isServerlessRuntime()) {
          return NextResponse.json(
            { error: formatFirestoreErrorMessage('Firestore catalog delete', dbErr) },
            { status: 500 }
          )
        }
      }
    }

    const items = await readLocalCatalog()
    const filtered = items.filter(i => i.id !== itemId)
    await writeLocalJsonFile(CATALOG_FILE, filtered)

    return NextResponse.json({ success: true })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
