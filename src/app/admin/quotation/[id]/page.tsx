'use client'
import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Check, Printer, Share2 } from 'lucide-react'
import type { Quotation } from '../../../../types'
import { formatDocumentDate, formatINR } from '../../../../lib/formatters'

export default function QuotationPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter()
  const { id } = React.use(params)
  const [quotation, setQuotation] = useState<Quotation | null>(null)
  const [loading, setLoading] = useState(true)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    async function fetchQuotation() {
      try {
        const res = await fetch('/api/admin/quotations')
        if (res.ok) {
          const quotes: Quotation[] = await res.json()
          const matched = quotes.find(q => q.id === id || q.refNo === id)
          if (matched) {
            setQuotation(matched)
          }
        }
      } catch (err) {
        console.error(err)
      } finally {
        setLoading(false)
      }
    }
    fetchQuotation()
  }, [id])

  useEffect(() => {
    if (quotation) {
      document.title = `Quotation-${quotation.refNo}-${quotation.customerName}`
    }
  }, [quotation])

  async function handleShare() {
    if (!quotation) return
    const shareUrl = window.location.href
    const shareText = `Sun Degreen Solar Quotation (#Ref ${quotation.refNo})\nCustomer: ${quotation.customerName}\nSystem: ${quotation.capacity}\nTotal Cost (Incl. GST): ₹${formatINR(quotation.totalCost)}/-\nGovt. Subsidy: ₹${formatINR(quotation.govtSubsidy)}/-`

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `Quotation #${quotation.refNo} - Sun Degreen Solar`,
          text: shareText,
          url: shareUrl,
        })
        return
      } catch {
        // User cancelled or Web Share unavailable; fall back to clipboard copy
      }
    }

    try {
      await navigator.clipboard.writeText(`${shareText}\n${shareUrl}`)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      window.open(`https://wa.me/?text=${encodeURIComponent(`${shareText}\n${shareUrl}`)}`, '_blank', 'noopener,noreferrer')
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-100 text-gray-500 font-sans px-4">
        <div className="text-center">
          <span className="inline-block w-8 h-8 border-4 border-green-500 border-t-transparent rounded-full animate-spin"></span>
          <p className="mt-3 text-sm">Loading Quotation...</p>
        </div>
      </div>
    )
  }

  if (!quotation) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-100 text-red-500 font-sans px-4">
        <div className="text-center bg-white p-6 rounded-xl border border-gray-200 shadow-sm max-w-sm w-full">
          <p className="font-bold text-lg text-gray-900">Quotation Not Found</p>
          <p className="text-xs text-gray-500 mt-1">This quotation may have been deleted or not yet synced.</p>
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

  const hasSubsidy = quotation.govtSubsidy > 0
  const netEffectiveCost = Math.max(0, quotation.totalCost - quotation.govtSubsidy)

  return (
    <main className="min-h-screen print:min-h-0 bg-gray-100 print:bg-white pb-8 sm:pb-10 print:p-0 font-sans text-xs text-gray-900 leading-normal">
      {/* Sticky Document Action Toolbar - Hidden on print */}
      <div className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-gray-200 shadow-sm no-print">
        <div className="max-w-[820px] mx-auto px-3 sm:px-4 py-2.5 sm:py-3 flex flex-wrap justify-between items-center gap-2">
          <button
            type="button"
            onClick={() => router.push('/admin')}
            className="min-h-[40px] flex items-center gap-1.5 text-gray-700 hover:text-gray-950 font-semibold transition text-xs sm:text-sm px-2.5 py-1.5 rounded-lg hover:bg-gray-100"
          >
            <ArrowLeft size={16} /> Back to Dashboard
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleShare}
              className="min-h-[40px] flex items-center gap-1.5 border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 font-semibold px-3 py-1.5 rounded-lg transition text-xs sm:text-sm"
            >
              {copied ? <Check size={15} className="text-green-600" /> : <Share2 size={15} />}
              <span>{copied ? 'Copied' : 'Share'}</span>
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
      </div>

      <div className="w-full px-2.5 sm:px-4 pt-4 sm:pt-6 print:p-0">
        {/* Quotation Sheet - Responsive on mobile/tablet, standard A4 width on desktop & print */}
        <article className="w-full max-w-[820px] mx-auto bg-white border border-gray-300 p-4 sm:p-8 shadow-md print:shadow-none print:border-none print:p-0 space-y-5 sm:space-y-6 rounded-xl sm:rounded-none print:rounded-none">
          {/* Invocation */}
          <div className="text-center text-[10px] font-bold text-red-700 uppercase tracking-widest">
            || SHRI KRISHAN ||
          </div>

          {/* Official Letterhead */}
          <header className="border-b-2 border-green-700 pb-4 space-y-3">
            <div className="flex flex-col sm:flex-row print:flex-row items-center sm:items-start print:items-start justify-between gap-3 text-center sm:text-left print:text-left">
              <div className="flex flex-col sm:flex-row print:flex-row items-center gap-3 min-w-0 flex-1">
                {/* Explicit width works alongside globals.css height:auto for reliable PDF & screen sizing */}
                <img
                  src="/sundegreen_logo.png"
                  alt="Sun Degreen Solar"
                  style={{ width: '165px', height: 'auto', maxHeight: '56px' }}
                  className="object-contain shrink-0"
                />
                <div className="space-y-0.5 min-w-0">
                  <h1 className="text-lg! sm:text-xl! font-black tracking-tight text-gray-950 uppercase leading-tight">
                    SUN DEGREEN SOLAR
                  </h1>
                  <p className="text-[11px] font-medium text-gray-600">
                    Clean Energy. Greener Future. • Rooftop Solar EPC &amp; DISCOM Solutions
                  </p>
                  <p className="text-[10px] font-bold text-gray-700">
                    GSTIN: 27DAWPC6210F1ZQ
                  </p>
                </div>
              </div>

              <div className="text-[10px] text-gray-600 sm:text-right print:text-right space-y-0.5 sm:w-[235px] print:w-[235px] shrink-0">
                <div className="font-semibold text-gray-800">Regd. Office (Nagpur)</div>
                <div className="leading-snug">
                  H. No. 933/V/39, Gangabai Ghat Road, Near Dr. Babasaheb Ambedkar Statue, Chitnavispura, Mahal, Nagpur – 440032
                </div>
                <div className="font-semibold text-green-800 pt-0.5">
                  +91 75077 71361 • info@sundegreensolar.in
                </div>
              </div>
            </div>

            <div className="bg-red-50 border-y border-red-700 py-1.5 text-center text-red-800 font-extrabold uppercase tracking-widest text-xs sm:text-sm">
              Techno-Commercial Quotation
            </div>
          </header>

          {/* Customer & Reference Metadata Grid */}
          <section className="grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-4 border border-red-700/80 p-3.5 sm:p-4 rounded-lg bg-red-50/20 text-xs avoid-break">
            {/* Customer */}
            <div className="space-y-1 min-w-0">
              <div className="text-red-800 font-bold uppercase text-[10px] tracking-wider">Prepared For (To),</div>
              <div className="text-sm font-black text-gray-950 uppercase break-words">{quotation.customerName}</div>
              <div className="text-gray-700 font-semibold break-all">
                <span className="text-gray-500 font-medium">Mobile:</span> {quotation.customerPhone}
              </div>
            </div>

            {/* Reference */}
            <div className="space-y-1 text-gray-700 font-semibold min-w-0 pt-3 md:pt-0 print:pt-0 border-t md:border-t-0 print:border-t-0 border-red-200 md:border-l md:pl-4 print:border-l print:pl-4">
              <div className="flex justify-between gap-2">
                <span className="text-red-800 font-bold">Reference No:</span>
                <span className="font-bold text-gray-950 tabular-nums">#{quotation.refNo}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-red-800 font-bold">Quotation Date:</span>
                <span className="tabular-nums">{formatDocumentDate(quotation.date)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-red-800 font-bold">Prepared By:</span>
                <span className="text-right">NARESH F. CHACHERKAR</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-red-800 font-bold">Offer Validity:</span>
                <span>7 Days from Date of Issue</span>
              </div>
            </div>
          </section>

          {/* Salutation */}
          <div className="space-y-1.5 leading-relaxed text-xs">
            <p className="font-bold text-gray-800">Dear Sir / Madam,</p>
            <p className="font-medium text-gray-700">
              Thank you for the opportunity to submit our proposal for your solar power requirement. Please find below our best techno-commercial offer:
            </p>
          </div>

          {/* System Capacity Banner */}
          <div className="bg-green-700 text-white font-black text-center text-xs sm:text-sm py-2 px-3 rounded uppercase tracking-wider">
            System Configuration: {quotation.capacity}
          </div>

          {/* Bill of Materials: Mobile Card List (< sm, hidden on print) */}
          <section aria-label="Bill of Materials" className="sm:hidden print:hidden space-y-2.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-green-800">
              Equipment &amp; Scope of Supply ({quotation.items.length} items)
            </div>
            {quotation.items.map((item, idx) => (
              <div
                key={idx}
                className="border border-green-700/30 rounded-lg p-3 bg-green-50/15 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-green-800 bg-green-100 px-2 py-0.5 rounded tabular-nums">
                    Item #{idx + 1}
                  </span>
                  <span className="text-[11px] font-bold text-green-900 bg-white border border-green-700/25 px-2.5 py-0.5 rounded tabular-nums">
                    Qty: {item.qty}
                  </span>
                </div>
                <div className="font-bold text-gray-900 text-xs break-words">{item.name}</div>
                <div className="text-[11px] text-green-950 font-medium break-words">
                  <span className="text-gray-500">Make / Model:</span> {item.model}
                </div>
              </div>
            ))}
          </section>

          {/* Bill of Materials: Desktop & Print Table */}
          <table className="hidden sm:table print:table w-full border border-green-700/30 border-collapse">
            <thead>
              <tr className="bg-green-700 text-white font-bold text-left border-b border-green-700 divide-x divide-green-600">
                <th className="p-2 w-12 text-center text-xs">Sr. No.</th>
                <th className="p-2 text-xs">Product / Component Description</th>
                <th className="p-2 text-xs w-44">Make / Model</th>
                <th className="p-2 text-xs w-28 text-center">Qty</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-green-700/20 divide-x divide-green-700/20 font-semibold text-gray-800 bg-green-50/10">
              {quotation.items.map((item, idx) => (
                <tr key={idx} className="divide-x divide-green-700/20 hover:bg-green-50/20 avoid-break">
                  <td className="p-2.5 text-center text-green-800 tabular-nums">{idx + 1}</td>
                  <td className="p-2.5">{item.name}</td>
                  <td className="p-2.5 text-green-950">{item.model}</td>
                  <td className="p-2.5 text-center text-green-900 font-bold tabular-nums">{item.qty}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Commercial Offer & Subsidy Summary */}
          <section className="space-y-4 avoid-break">
            <div className="border border-green-700/30 rounded-lg overflow-hidden shadow-sm">
              <div className="bg-green-700/10 font-bold border-b border-green-700/30 p-2 text-center text-green-800 uppercase tracking-wider text-[10px]">
                Commercial Offer Summary
              </div>

              <table className="w-full text-xs font-semibold">
                <tbody className="divide-y divide-green-700/10">
                  <tr className="bg-green-50/30">
                    <td className="p-2.5 sm:p-3 text-gray-600">Total Project Cost (Including GST &amp; Standard Installation):</td>
                    <td className="p-2.5 sm:p-3 text-right text-gray-900 font-black whitespace-nowrap tabular-nums">
                      ₹{formatINR(quotation.totalCost)}/-
                    </td>
                  </tr>
                  <tr>
                    <td className="p-2.5 sm:p-3 text-gray-600">Basic Project Value:</td>
                    <td className="p-2.5 sm:p-3 text-right text-gray-900 font-bold whitespace-nowrap tabular-nums">
                      ₹{formatINR(quotation.totalCost)}/-
                    </td>
                  </tr>
                  <tr className="bg-green-50/30">
                    <td className="p-2.5 sm:p-3 text-gray-600">Round Off:</td>
                    <td className="p-2.5 sm:p-3 text-right text-gray-400 tabular-nums">—</td>
                  </tr>
                  <tr className="border-t border-green-700/30 bg-green-700/10 font-black text-xs sm:text-sm text-green-900">
                    <td className="p-2.5 sm:p-3 uppercase">Final Payable Amount:</td>
                    <td className="p-2.5 sm:p-3 text-right whitespace-nowrap tabular-nums">
                      ₹{formatINR(quotation.totalCost)}/-
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Government Subsidy & Net Cost Highlight */}
            <div className="border-2 border-dashed border-orange-500 rounded-lg p-3 sm:p-4 bg-orange-50/60 space-y-2 avoid-break">
              <div className="text-center font-black text-xs text-orange-950 uppercase tracking-wide break-words tabular-nums">
                Govt. Subsidy (PM Surya Ghar): ₹{formatINR(quotation.govtSubsidy)}/-
              </div>
              <div className="text-center text-[11px] font-semibold text-orange-900">
                Govt. to be Credited on A/C — Subject to MNRE / DISCOM Portal Eligibility &amp; Approval
              </div>
              {hasSubsidy && quotation.totalCost > quotation.govtSubsidy && (
                <div className="pt-2 border-t border-orange-300/80 flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold text-green-900">
                  <span>Indicative Net Cost After Subsidy:</span>
                  <span className="text-sm tabular-nums">₹{formatINR(netEffectiveCost)}/-</span>
                </div>
              )}
            </div>
          </section>

          {/* PAGE BREAK FOR PRINT PAGE 2 */}
          <div className="page-break" />

          {/* Print-Only Page 2 Letterhead */}
          <div className="hidden print:flex justify-between items-center font-bold text-xs border-b border-gray-300 pb-2 uppercase tracking-wide">
            <span>SUN DEGREEN SOLAR</span>
            <span className="text-gray-500">Quotation Ref: #{quotation.refNo}</span>
          </div>

          {/* Terms & Conditions */}
          <section className="pt-4 sm:pt-2 print:pt-2 space-y-5 border-t border-gray-200 sm:border-t-0 print:border-t-0">
            <div className="space-y-4">
              <h2 className="text-xs! font-bold text-red-700 uppercase tracking-wider border-b border-red-200 pb-1">
                Terms &amp; Conditions
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-x-8 gap-y-3.5 text-xs leading-relaxed font-semibold text-gray-800">
                <div>
                  <span className="font-bold text-gray-500 uppercase text-[10px]">Taxes &amp; Duties</span><br />
                  Included in the above offer (GST as applicable).
                </div>

                <div>
                  <span className="font-bold text-gray-500 uppercase text-[10px]">Transportation</span><br />
                  Included up to the nearest warehouse / project site.
                </div>

                <div>
                  <span className="font-bold text-gray-500 uppercase text-[10px]">Warranty (Solar Panels)</span><br />
                  25 Years Manufacturer&apos;s Performance Warranty. Excludes physical damage.
                </div>

                <div>
                  <span className="font-bold text-gray-500 uppercase text-[10px]">Warranty (Solar Inverter)</span><br />
                  10 Years Manufacturer&apos;s Warranty. Excludes physical damage.
                </div>

                <div>
                  <span className="font-bold text-gray-500 uppercase text-[10px]">Transit Damage Claims</span><br />
                  Any claim for transit damage must be raised within 24 hours of delivery with supporting photographs.
                </div>

                <div>
                  <span className="font-bold text-gray-500 uppercase text-[10px]">Insurance</span><br />
                  Extra, at actuals if opted by the customer.
                </div>

                <div className="md:col-span-2 print:col-span-2 bg-gray-50 p-3 rounded-lg border border-gray-200 avoid-break">
                  <span className="font-bold text-gray-600 uppercase text-[10px]">Payment Milestones Schedule</span>
                  <ol className="list-decimal list-inside space-y-1 mt-1.5 text-gray-800">
                    <li><strong>10%</strong> Advance on Order Confirmation.</li>
                    <li><strong>80%</strong> Upon Solar Technical Feasibility / DISCOM Approval.</li>
                    <li><strong>10%</strong> On the day of successful commissioning &amp; system handover.</li>
                  </ol>
                </div>

                <div>
                  <span className="font-bold text-gray-500 uppercase text-[10px]">Price Validity</span><br />
                  7 Days from date of quotation.
                </div>

                <div>
                  <span className="font-bold text-gray-500 uppercase text-[10px]">Jurisdiction</span><br />
                  Subject to Nagpur Jurisdiction only.
                </div>
              </div>

              <div className="text-gray-600 text-[10px] space-y-1 font-medium leading-normal pt-2 border-t border-gray-100">
                <div>Note: 1) Estimated project completion timeline is 30 to 60 working days (subject to DISCOM approvals).</div>
                <div>2) Elevated mounting structure charges, if required, will be extra.</div>
                <div>3) Sanctioned load enhancement / DISCOM meter charges, if applicable, will be extra.</div>
              </div>
            </div>

            {/* Bank Details & Authorized Signatory */}
            <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 border border-gray-300 divide-y sm:divide-y-0 sm:divide-x print:divide-y-0 print:divide-x divide-gray-300 rounded-lg overflow-hidden avoid-break">
              <div className="p-3.5 space-y-1 text-xs">
                <div className="font-bold text-gray-900 border-b border-gray-200 pb-1">Company Bank Details</div>
                <div><span className="font-semibold text-gray-500">Account Name:</span> <span className="font-bold text-gray-900">SUN DEGREEN SOLAR</span></div>
                <div><span className="font-semibold text-gray-500">Account No.:</span> <span className="font-bold text-gray-900 tabular-nums">640101310000004</span></div>
                <div><span className="font-semibold text-gray-500">Bank Name:</span> <span className="font-bold text-gray-900">UNION BANK OF INDIA</span></div>
                <div><span className="font-semibold text-gray-500">IFSC Code:</span> <span className="font-bold text-gray-900 tabular-nums">UBIN0564010</span></div>
              </div>

              <div className="p-3.5 flex flex-col justify-between min-h-28 sm:h-36 print:h-36 gap-3 sm:gap-0">
                <div className="text-left sm:text-right print:text-right text-[10px] font-semibold text-gray-500">
                  We hope you find our offer suitable and competitive. We look forward to serving you.
                </div>
                <div className="text-left sm:text-right print:text-right border-t border-gray-200 pt-2">
                  <div className="font-bold text-xs uppercase text-green-800">For SUN DEGREEN SOLAR</div>
                  <div className="text-[10px] font-medium text-gray-600 mt-1">
                    Naresh Chacherkar / Amol Gajbhiye<br />
                    Call: 9373582446 / 7709308619
                  </div>
                </div>
              </div>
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
