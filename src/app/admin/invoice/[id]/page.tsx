'use client'
import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Printer } from 'lucide-react'
import type { Invoice } from '../../../../types'
import { formatDocumentDate, formatINR } from '../../../../lib/formatters'

function formatTaxWords(num: number): string {
  const a = ['', 'One ', 'Two ', 'Three ', 'Four ', 'Five ', 'Six ', 'Seven ', 'Eight ', 'Nine ', 'Ten ', 'Eleven ', 'Twelve ', 'Thirteen ', 'Fourteen ', 'Fifteen ', 'Sixteen ', 'Seventeen ', 'Eighteen ', 'Nineteen ']
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']

  const parts = num.toFixed(2).split('.')
  const integer = parseInt(parts[0])
  const paise = parseInt(parts[1])

  let str = ''
  if (integer === 0) {
    str = 'Zero '
  } else {
    const n = String(integer).padStart(9, '0')
    const match = n.match(/^(\d{2})(\d{2})(\d{2})(\d{1})(\d{2})$/)
    if (match) {
      const crore = parseInt(match[1])
      const lakh = parseInt(match[2])
      const thousand = parseInt(match[3])
      const hundred = parseInt(match[4])
      const tens = parseInt(match[5])

      if (crore > 0) str += (crore < 20 ? a[crore] : b[Math.floor(crore / 10)] + ' ' + a[crore % 10]) + 'Crore '
      if (lakh > 0) str += (lakh < 20 ? a[lakh] : b[Math.floor(lakh / 10)] + ' ' + a[lakh % 10]) + 'Lakh '
      if (thousand > 0) str += (thousand < 20 ? a[thousand] : b[Math.floor(thousand / 10)] + ' ' + a[thousand % 10]) + 'Thousand '
      if (hundred > 0) str += a[hundred] + 'Hundred '
      if (tens > 0) str += (tens < 20 ? a[tens] : b[Math.floor(tens / 10)] + ' ' + a[tens % 10])
    }
  }

  let result = 'INR ' + str.trim()
  if (paise > 0) {
    const paiseStr = paise < 20 ? a[paise] : b[Math.floor(paise / 10)] + ' ' + a[paise % 10]
    result += ' and ' + paiseStr.trim() + ' Paise'
  }
  return result + ' Only'
}

export default function InvoicePrintPage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter()
  const { id } = React.use(params)
  const [invoice, setInvoice] = useState<Invoice | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function fetchInvoice() {
      try {
        const res = await fetch('/api/admin/invoices')
        if (res.ok) {
          const invoices: Invoice[] = await res.json()
          const matched = invoices.find(inv => inv.id === id || inv.invoiceNo.replace(/\//g, '-') === id)
          if (matched) {
            setInvoice(matched)
          }
        }
      } catch (err) {
        console.error(err)
      } finally {
        setLoading(false)
      }
    }
    fetchInvoice()
  }, [id])

  useEffect(() => {
    if (invoice) {
      document.title = `Invoice-${invoice.invoiceNo.replace(/\//g, '-')}-${invoice.customerName}`
    }
  }, [invoice])

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-100 text-gray-500 font-sans px-4">
        <div className="text-center">
          <span className="inline-block w-8 h-8 border-4 border-green-500 border-t-transparent rounded-full animate-spin"></span>
          <p className="mt-3 text-sm">Loading Invoice...</p>
        </div>
      </div>
    )
  }

  if (!invoice) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-100 text-red-500 font-sans px-4">
        <div className="text-center bg-white p-6 rounded-xl border border-gray-200 shadow-sm max-w-sm w-full">
          <p className="font-bold text-lg text-gray-900">Invoice Not Found</p>
          <p className="text-xs text-gray-500 mt-1">This invoice may not exist or has not synced yet.</p>
          <button
            onClick={() => router.push('/admin')}
            className="mt-4 w-full bg-green-600 hover:bg-green-700 text-white font-bold px-4 py-2.5 rounded-lg text-sm transition"
          >
            Back to Dashboard
          </button>
        </div>
      </div>
    )
  }

  // Calculate tax analysis details (group by HSN/SAC)
  const taxAnalysis: Record<string, { taxable: number; cgstRate: number; cgstAmt: number; sgstRate: number; sgstAmt: number; totalTax: number }> = {}

  let totalTaxable = 0
  let totalCgstAmt = 0
  let totalSgstAmt = 0

  const rawItemsTotal = invoice.items.reduce((acc, i) => acc + i.qty * i.rate, 0)

  invoice.items.forEach(item => {
    const key = item.hsn || '995421'
    const itemSub = item.qty * item.rate
    const proportion = rawItemsTotal > 0 ? itemSub / rawItemsTotal : 0

    const taxable = itemSub - invoice.discountAmount * proportion
    const cgstAmt = (taxable * item.cgstRate) / 100
    const sgstAmt = (taxable * item.sgstRate) / 100

    totalTaxable += taxable
    totalCgstAmt += cgstAmt
    totalSgstAmt += sgstAmt

    if (!taxAnalysis[key]) {
      taxAnalysis[key] = {
        taxable: 0,
        cgstRate: item.cgstRate,
        cgstAmt: 0,
        sgstRate: item.sgstRate,
        sgstAmt: 0,
        totalTax: 0,
      }
    }

    taxAnalysis[key].taxable += taxable
    taxAnalysis[key].cgstAmt += cgstAmt
    taxAnalysis[key].sgstAmt += sgstAmt
    taxAnalysis[key].totalTax += cgstAmt + sgstAmt
  })

  const taxInWords = formatTaxWords(totalCgstAmt + totalSgstAmt)

  return (
    <main className="min-h-screen print:min-h-0 bg-gray-100 print:bg-white pb-8 sm:pb-10 print:p-0 font-sans text-xs text-gray-900 leading-normal">
      {/* Sticky Document Action Bar - Hidden on print */}
      <div className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-gray-200 shadow-sm no-print">
        <div className="max-w-[820px] mx-auto px-3 sm:px-4 py-2.5 sm:py-3 flex flex-wrap justify-between items-center gap-2">
          <button
            type="button"
            onClick={() => router.push('/admin')}
            className="min-h-[40px] flex items-center gap-1.5 text-gray-700 hover:text-gray-950 font-semibold transition text-xs sm:text-sm px-2.5 py-1.5 rounded-lg hover:bg-gray-100"
          >
            <ArrowLeft size={16} /> Back to Dashboard
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[40px] flex items-center gap-1.5 bg-green-700 hover:bg-green-800 text-white font-bold px-3.5 sm:px-4 py-1.5 rounded-lg shadow-sm transition text-xs sm:text-sm"
          >
            <Printer size={16} /> Print / PDF
          </button>
        </div>
      </div>

      <div className="w-full px-2.5 sm:px-4 pt-4 sm:pt-6 print:p-0">
        {/* Invoice Container - Responsive on mobile, A4 width on desktop & print */}
        <article className="w-full max-w-[820px] mx-auto bg-white border border-gray-300 p-4 sm:p-8 shadow-md print:shadow-none print:border-none print:p-0 space-y-5 sm:space-y-6 rounded-xl sm:rounded-none print:rounded-none">
          {/* Document Title & Letterhead */}
          <header className="border-b-2 border-gray-800 pb-3 flex flex-col sm:flex-row print:flex-row items-center justify-between gap-3 text-center sm:text-left print:text-left">
            <div className="flex flex-col sm:flex-row print:flex-row items-center gap-3 min-w-0">
              <img
                src="/sundegreen_logo.png"
                alt="Sun Degreen Solar"
                style={{ width: '155px', height: 'auto', maxHeight: '52px' }}
                className="object-contain shrink-0"
              />
              <div className="min-w-0">
                <h1 className="text-base! sm:text-xl! font-black tracking-tight text-green-800 uppercase">
                  Tax Invoice
                </h1>
                <p className="text-[11px] font-semibold text-gray-600">
                  SUN DEGREEN SOLAR • GSTIN: 27DAWPC6210F1ZQ
                </p>
              </div>
            </div>
            <div className="text-[11px] font-semibold text-gray-600 sm:text-right print:text-right shrink-0">
              <div>Invoice No: <span className="font-bold text-gray-950 tabular-nums">{invoice.invoiceNo}</span></div>
              <div>Date: <span className="font-bold text-gray-950 tabular-nums">{formatDocumentDate(invoice.dated)}</span></div>
            </div>
          </header>

          {/* Company & Invoice Meta Info Grid */}
          <section className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 border border-gray-300 divide-y sm:divide-y-0 sm:divide-x print:divide-y-0 print:divide-x divide-gray-300 avoid-break">
            {/* Left Column: Seller & Buyer Details */}
            <div className="p-3 space-y-4">
              <div>
                <div className="font-bold text-[10px] text-gray-500 uppercase">Seller</div>
                <div className="font-bold text-sm tracking-tight text-green-800 uppercase mt-0.5">Sun Degreen Solar</div>
                <div className="mt-1 font-medium">H NO-933/V/39, GANGABAI GHAT ROAD</div>
                <div>NEAR DR. BABASAHEB AMBEDKAR STATUE, CHITNAVISPURA</div>
                <div>MAHAL, Nagpur - 440032</div>
                <div className="font-bold mt-1.5">GSTIN/UIN: 27DAWPC6210F1ZQ</div>
                <div>State Name: Maharashtra, Code: 27</div>
              </div>

              <div className="border-t border-gray-200 pt-3">
                <div className="font-bold text-gray-500 uppercase text-[10px]">Buyer (Bill To)</div>
                <div className="font-bold text-sm text-gray-900 mt-1 uppercase break-words">{invoice.customerName}</div>
                <div className="mt-1 break-words">{invoice.customerAddress}</div>
                <div className="font-bold mt-1.5">
                  State Name: {invoice.customerState}, Code: {invoice.customerStateCode}
                </div>
              </div>
            </div>

            {/* Right Column: Invoice numbers & Dates */}
            <div className="divide-y divide-gray-300">
              <div className="grid grid-cols-2 divide-x divide-gray-300">
                <div className="p-3">
                  <div className="font-bold text-gray-500 text-[10px]">Invoice No.</div>
                  <div className="font-bold text-sm mt-0.5 tabular-nums">{invoice.invoiceNo}</div>
                </div>
                <div className="p-3">
                  <div className="font-bold text-gray-500 text-[10px]">Dated</div>
                  <div className="font-bold text-sm mt-0.5 tabular-nums">{formatDocumentDate(invoice.dated)}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 divide-x divide-gray-300">
                <div className="p-3">
                  <div className="font-bold text-gray-500 text-[10px]">Delivery Note</div>
                  <div className="mt-0.5 text-gray-400">—</div>
                </div>
                <div className="p-3">
                  <div className="font-bold text-gray-500 text-[10px]">Mode/Terms of Payment</div>
                  <div className="mt-0.5 font-medium">As per Terms</div>
                </div>
              </div>

              <div className="grid grid-cols-2 divide-x divide-gray-300">
                <div className="p-3">
                  <div className="font-bold text-gray-500 text-[10px]">Supplier&apos;s Ref.</div>
                  <div className="mt-0.5 tabular-nums">{invoice.invoiceNo}</div>
                </div>
                <div className="p-3">
                  <div className="font-bold text-gray-500 text-[10px]">Other Reference(s)</div>
                  <div className="mt-0.5 text-gray-400">—</div>
                </div>
              </div>

              <div className="grid grid-cols-2 divide-x divide-gray-300">
                <div className="p-3">
                  <div className="font-bold text-gray-500 text-[10px]">Buyer&apos;s Order No.</div>
                  <div className="mt-0.5 text-gray-400">—</div>
                </div>
                <div className="p-3">
                  <div className="font-bold text-gray-500 text-[10px]">Order Date</div>
                  <div className="mt-0.5 text-gray-400">—</div>
                </div>
              </div>

              <div className="grid grid-cols-2 divide-x divide-gray-300">
                <div className="p-3">
                  <div className="font-bold text-gray-500 text-[10px]">Despatch Document No.</div>
                  <div className="mt-0.5 text-gray-400">—</div>
                </div>
                <div className="p-3">
                  <div className="font-bold text-gray-500 text-[10px]">Delivery Note Date</div>
                  <div className="mt-0.5 text-gray-400">—</div>
                </div>
              </div>

              <div className="p-3">
                <div className="font-bold text-gray-500 text-[10px]">Terms of Delivery</div>
                <div className="mt-0.5 text-gray-700">Successful Commissioning &amp; Handover of Solar System.</div>
              </div>
            </div>
          </section>

          {/* Mobile Line Items & Totals (< sm, hidden on print) */}
          <section className="sm:hidden print:hidden space-y-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-gray-700">
              Line Items ({invoice.items.length})
            </div>
            {invoice.items.map((item, idx) => (
              <div key={idx} className="border border-gray-300 rounded-lg p-3 bg-gray-50/40 space-y-1.5">
                <div className="flex justify-between items-start gap-2">
                  <span className="text-[11px] font-bold text-gray-600 tabular-nums">#{idx + 1} • HSN {item.hsn}</span>
                  <span className="font-extrabold text-gray-950 text-xs tabular-nums whitespace-nowrap">
                    ₹{formatINR(item.qty * item.rate, 2)}
                  </span>
                </div>
                <div className="font-bold text-gray-900 text-xs break-words">{item.name}</div>
                <div className="flex flex-wrap justify-between gap-2 text-[11px] text-gray-600 tabular-nums">
                  <span>{item.qty} {item.per} × ₹{formatINR(item.rate, 2)}</span>
                  <span>GST: {(item.cgstRate + item.sgstRate).toFixed(1)}%</span>
                </div>
              </div>
            ))}

            {/* Mobile Totals Summary Card */}
            <div className="border border-gray-300 rounded-lg overflow-hidden text-xs">
              <div className="bg-gray-100 px-3 py-2 font-bold text-gray-700 uppercase text-[10px]">
                Invoice Summary
              </div>
              <div className="p-3 space-y-1.5 tabular-nums">
                {invoice.discountAmount > 0 && (
                  <>
                    <div className="flex justify-between">
                      <span className="text-gray-600">Subtotal</span>
                      <span className="font-semibold">₹{formatINR(rawItemsTotal, 2)}</span>
                    </div>
                    <div className="flex justify-between text-orange-700 font-semibold">
                      <span>Discount {invoice.discountType === 'percent' ? `(${invoice.discountValue}%)` : ''}</span>
                      <span>-₹{formatINR(invoice.discountAmount, 2)}</span>
                    </div>
                  </>
                )}
                <div className="flex justify-between">
                  <span className="text-gray-600">CGST</span>
                  <span className="font-semibold">₹{formatINR(invoice.totalCgst, 2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">SGST</span>
                  <span className="font-semibold">₹{formatINR(invoice.totalSgst, 2)}</span>
                </div>
                {invoice.roundOff !== 0 && (
                  <div className="flex justify-between text-gray-500">
                    <span>Round Off</span>
                    <span>{invoice.roundOff > 0 ? '+' : ''}₹{invoice.roundOff.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-gray-300 pt-2 font-extrabold text-sm text-green-900">
                  <span>GRAND TOTAL</span>
                  <span>₹{formatINR(invoice.totalAmount, 2)}</span>
                </div>
              </div>
            </div>
          </section>

          {/* Desktop & Print Goods Table */}
          <table className="hidden sm:table print:table w-full border border-gray-300 border-collapse">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-300 font-bold text-left divide-x divide-gray-300">
                <th className="p-2 w-8 text-center">Sl<br />No.</th>
                <th className="p-2">Description of Goods</th>
                <th className="p-2 w-20 text-center">HSN/SAC</th>
                <th className="p-2 w-20 text-center">Quantity</th>
                <th className="p-2 w-24 text-right">Rate</th>
                <th className="p-2 w-12 text-center">per</th>
                <th className="p-2 w-28 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-300 divide-x divide-gray-300 font-medium">
              {invoice.items.map((item, idx) => (
                <tr key={idx} className="divide-x divide-gray-300 align-top avoid-break">
                  <td className="p-2 text-center tabular-nums">{idx + 1}</td>
                  <td className="p-2">
                    <div className="font-bold text-gray-900">{item.name}</div>
                  </td>
                  <td className="p-2 text-center text-gray-500 tabular-nums">{item.hsn}</td>
                  <td className="p-2 text-center font-bold tabular-nums">{item.qty} {item.per}</td>
                  <td className="p-2 text-right tabular-nums">₹{formatINR(item.rate, 2)}</td>
                  <td className="p-2 text-center">{item.per}</td>
                  <td className="p-2 text-right font-bold tabular-nums">₹{formatINR(item.qty * item.rate, 2)}</td>
                </tr>
              ))}

              {invoice.discountAmount > 0 && (
                <tr className="border-t border-gray-300 font-semibold divide-x divide-gray-300">
                  <td colSpan={6} className="p-2 text-right">Subtotal</td>
                  <td className="p-2 text-right tabular-nums">₹{formatINR(rawItemsTotal, 2)}</td>
                </tr>
              )}

              {invoice.discountAmount > 0 && (
                <tr className="font-semibold text-orange-700 divide-x divide-gray-300">
                  <td colSpan={6} className="p-2 text-right">
                    Discount {invoice.discountType === 'percent' ? `(${invoice.discountValue}%)` : ''}
                  </td>
                  <td className="p-2 text-right tabular-nums">-₹{formatINR(invoice.discountAmount, 2)}</td>
                </tr>
              )}

              <tr className="font-semibold divide-x divide-gray-300">
                <td colSpan={6} className="p-2 text-right">CGST</td>
                <td className="p-2 text-right tabular-nums">₹{formatINR(invoice.totalCgst, 2)}</td>
              </tr>

              <tr className="font-semibold divide-x divide-gray-300">
                <td colSpan={6} className="p-2 text-right">SGST</td>
                <td className="p-2 text-right tabular-nums">₹{formatINR(invoice.totalSgst, 2)}</td>
              </tr>

              {invoice.roundOff !== 0 && (
                <tr className="font-semibold text-gray-500 divide-x divide-gray-300">
                  <td colSpan={6} className="p-2 text-right">ROUND OFF</td>
                  <td className="p-2 text-right tabular-nums">
                    {invoice.roundOff > 0 ? '+' : ''}
                    ₹{invoice.roundOff.toFixed(2)}
                  </td>
                </tr>
              )}

              <tr className="border-t-2 border-gray-300 font-extrabold text-sm divide-x divide-gray-300 bg-gray-50">
                <td colSpan={6} className="p-2 text-right text-green-800 uppercase">Grand Total</td>
                <td className="p-2 text-right text-green-900 tabular-nums">₹{formatINR(invoice.totalAmount, 2)}</td>
              </tr>
            </tbody>
          </table>

          {/* Chargeable Amount in Words */}
          <div className="border border-gray-300 p-3 bg-gray-50/50 avoid-break">
            <div className="font-bold text-gray-500 uppercase text-[9px] mb-0.5">Amount Chargeable (in words)</div>
            <div className="font-bold text-gray-900 text-xs">{invoice.amountInWords}</div>
          </div>

          {/* Bank details & Signatory Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 border border-gray-300 divide-y sm:divide-y-0 sm:divide-x print:divide-y-0 print:divide-x divide-gray-300 avoid-break">
            <div className="p-3 space-y-1.5">
              <div className="font-bold text-gray-800 border-b border-gray-200 pb-1">Company Bank Details</div>
              <div><span className="font-semibold text-gray-500">Account Name:</span> <span className="font-bold text-gray-900">SUN DEGREEN SOLAR</span></div>
              <div><span className="font-semibold text-gray-500">Account No:</span> <span className="font-bold text-gray-900 tabular-nums">640101310000004</span></div>
              <div><span className="font-semibold text-gray-500">Bank Name:</span> <span className="font-bold text-gray-900">UNION BANK OF INDIA</span></div>
              <div><span className="font-semibold text-gray-500">IFSC Code:</span> <span className="font-bold text-gray-900 tabular-nums">UBIN0564010</span></div>
            </div>
            <div className="p-3 flex flex-col justify-between min-h-28 sm:h-36 print:h-36 gap-3 sm:gap-0">
              <div className="text-left sm:text-right print:text-right">
                <div className="text-[10px] text-gray-500">Declaration:</div>
                <div className="text-[10px] font-medium text-gray-700 italic mt-1 leading-tight">
                  We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.
                </div>
              </div>
              <div className="text-left sm:text-right print:text-right border-t border-gray-200 pt-2">
                <div className="font-bold text-xs uppercase text-green-800">for SUN DEGREEN SOLAR</div>
                <div className="h-6 sm:h-10 print:h-10"></div>
                <div className="text-[10px] font-bold text-gray-500">Authorised Signatory</div>
              </div>
            </div>
          </div>

          <div className="text-center text-[10px] font-semibold text-gray-400 italic">
            This is a Computer Generated Tax Invoice.
          </div>

          {/* ─── PAGE BREAK FOR PRINTING TAX ANALYSIS ─── */}
          <div className="page-break" />

          {/* Tax Analysis Section */}
          <section className="pt-4 sm:pt-6 print:pt-2 space-y-4 border-t border-gray-200 sm:border-t-0 print:border-t-0 avoid-break">
            <div className="text-center font-bold text-sm border-b border-gray-300 pb-2 uppercase tracking-wide">
              Tax Invoice (HSN/SAC Tax Analysis)
            </div>

            <div className="flex flex-wrap justify-between gap-2 text-[10px] text-gray-500 tabular-nums">
              <div>Invoice No: <span className="font-bold text-gray-900">{invoice.invoiceNo}</span></div>
              <div>Dated: <span className="font-bold text-gray-900">{formatDocumentDate(invoice.dated)}</span></div>
            </div>

            {/* Mobile Tax Analysis Cards (< sm, hidden on print) */}
            <div className="sm:hidden print:hidden space-y-2.5">
              {Object.entries(taxAnalysis).map(([hsn, val]) => (
                <div key={hsn} className="border border-gray-300 rounded-lg p-3 bg-gray-50/40 space-y-1 text-[11px] tabular-nums">
                  <div className="flex justify-between font-bold text-gray-900 border-b border-gray-200 pb-1">
                    <span>HSN/SAC: {hsn}</span>
                    <span>Tax: ₹{formatINR(val.totalTax, 2)}</span>
                  </div>
                  <div className="flex justify-between text-gray-600">
                    <span>Taxable Value</span>
                    <span className="font-semibold text-gray-900">₹{formatINR(val.taxable, 2)}</span>
                  </div>
                  <div className="flex justify-between text-gray-600">
                    <span>CGST ({val.cgstRate.toFixed(1)}%)</span>
                    <span>₹{formatINR(val.cgstAmt, 2)}</span>
                  </div>
                  <div className="flex justify-between text-gray-600">
                    <span>SGST ({val.sgstRate.toFixed(1)}%)</span>
                    <span>₹{formatINR(val.sgstAmt, 2)}</span>
                  </div>
                </div>
              ))}
              <div className="border border-gray-300 rounded-lg p-3 bg-gray-100 text-xs font-bold flex justify-between tabular-nums">
                <span>Total Tax Amount</span>
                <span>₹{formatINR(totalCgstAmt + totalSgstAmt, 2)}</span>
              </div>
            </div>

            {/* Desktop & Print Tax Analysis Table */}
            <table className="hidden sm:table print:table w-full border border-gray-300 border-collapse text-[10px] text-left">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-300 font-bold divide-x divide-gray-300">
                  <th className="p-2 w-24" rowSpan={2}>HSN/SAC</th>
                  <th className="p-2 text-right w-24" rowSpan={2}>Taxable Value</th>
                  <th className="p-2 text-center" colSpan={2}>Central Tax</th>
                  <th className="p-2 text-center" colSpan={2}>State Tax</th>
                  <th className="p-2 text-right w-28" rowSpan={2}>Total Tax Amount</th>
                </tr>
                <tr className="bg-gray-50 border-b border-gray-300 font-bold divide-x divide-gray-300">
                  <th className="p-1.5 text-center w-14">Rate</th>
                  <th className="p-1.5 text-right w-20">Amount</th>
                  <th className="p-1.5 text-center w-14">Rate</th>
                  <th className="p-1.5 text-right w-20">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-300 divide-x divide-gray-300 font-medium tabular-nums">
                {Object.entries(taxAnalysis).map(([hsn, val]) => (
                  <tr key={hsn} className="divide-x divide-gray-300">
                    <td className="p-2">{hsn}</td>
                    <td className="p-2 text-right">₹{formatINR(val.taxable, 2)}</td>
                    <td className="p-2 text-center">{val.cgstRate.toFixed(1)}%</td>
                    <td className="p-2 text-right">₹{formatINR(val.cgstAmt, 2)}</td>
                    <td className="p-2 text-center">{val.sgstRate.toFixed(1)}%</td>
                    <td className="p-2 text-right">₹{formatINR(val.sgstAmt, 2)}</td>
                    <td className="p-2 text-right font-bold">₹{formatINR(val.totalTax, 2)}</td>
                  </tr>
                ))}
                <tr className="bg-gray-50 font-bold border-t-2 border-gray-300 divide-x divide-gray-300">
                  <td className="p-2">Total</td>
                  <td className="p-2 text-right">₹{formatINR(totalTaxable, 2)}</td>
                  <td className="p-2"></td>
                  <td className="p-2 text-right">₹{formatINR(totalCgstAmt, 2)}</td>
                  <td className="p-2"></td>
                  <td className="p-2 text-right">₹{formatINR(totalSgstAmt, 2)}</td>
                  <td className="p-2 text-right">₹{formatINR(totalCgstAmt + totalSgstAmt, 2)}</td>
                </tr>
              </tbody>
            </table>

            <div className="border border-gray-300 p-3 bg-gray-50/50">
              <div className="font-bold text-gray-500 uppercase text-[9px] mb-0.5">Tax Amount (in words)</div>
              <div className="font-bold text-gray-900 text-xs">{taxInWords}</div>
            </div>

            <div className="text-right border-t border-gray-200 pt-4 flex justify-between items-center text-[10px] font-bold text-gray-500">
              <div>SUN DEGREEN SOLAR</div>
              <div>Authorised Signatory</div>
            </div>
          </section>
        </article>
      </div>

      <style jsx global>{`
        @page {
          size: A4 portrait;
          margin: 10mm;
        }
        @media print {
          * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .no-print {
            display: none !important;
          }
          .no-print-scroll {
            overflow: visible !important;
          }
          body {
            background-color: white !important;
            padding: 0 !important;
            margin: 0 !important;
          }
          .page-break {
            break-before: page;
            page-break-before: always;
          }
          .avoid-break {
            break-inside: avoid;
            page-break-inside: avoid;
          }
        }
      `}</style>
    </main>
  )
}
