export type PdfReceiptData = {
  receiptNumber: string
  orderNumber: string
  transactionId: string
  stripeSessionId?: string
  stripePaymentIntentId?: string
  method: string
  status: string
  amount: number
  currency: "BDT" | "USD"
  itemTitle: string
  itemCondition: string
  buyerName: string
  buyerEmail: string
  sellerName: string
  shippingAddress: string
  issuedAt: Date
  paidAt?: Date | null
  refundedAt?: Date | null
  refundRefId?: string
  refundReason?: string
}

/**
 * Escapes text for PDF literal strings inside standard WinAnsi Helvetica.
 * Replaces unsupported non-ASCII glyphs (e.g. `৳`) with ASCII `BDT `.
 */
function pdfText(raw: string): string {
  const ascii = raw
    .replace(/৳/g, "BDT ")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^\x20-\x7E]/g, " ")
    .trim()
  return ascii.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)")
}

function fmtMoney(amount: number, currency: "BDT" | "USD") {
  const formatted = amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  return currency === "BDT" ? `BDT ${formatted}` : `USD $${formatted}`
}

function fmtDate(d?: Date | null) {
  if (!d) return "-"
  return d.toISOString().slice(0, 19).replace("T", " ") + " UTC"
}

function wrapLine(text: string, maxLen: number): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let current = ""
  for (const w of words) {
    if (!current) {
      current = w
    } else if (current.length + 1 + w.length <= maxLen) {
      current += ` ${w}`
    } else {
      lines.push(current)
      current = w
    }
  }
  if (current) lines.push(current)
  return lines.length > 0 ? lines : ["-"]
}

/**
 * Generates a clean, standards-compliant PDF 1.4 payment receipt with valid
 * byte-offset xref table and zero external dependencies.
 */
export function buildPaymentReceiptPdf(data: PdfReceiptData): Buffer {
  const cmds: string[] = []

  const rect = (
    x: number,
    y: number,
    w: number,
    h: number,
    rgb: [number, number, number]
  ) => {
    cmds.push(`${rgb[0]} ${rgb[1]} ${rgb[2]} rg`)
    cmds.push(`${x} ${y} ${w} ${h} re f`)
  }

  const line = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    rgb: [number, number, number] = [0.88, 0.9, 0.92]
  ) => {
    cmds.push(`${rgb[0]} ${rgb[1]} ${rgb[2]} RG 0.75 w`)
    cmds.push(`${x1} ${y1} m ${x2} ${y2} l S`)
  }

  const text = (
    str: string,
    x: number,
    y: number,
    size: number,
    font: "F1" | "F2" = "F1",
    rgb: [number, number, number] = [0.07, 0.09, 0.15]
  ) => {
    cmds.push(`BT /${font} ${size} Tf ${rgb[0]} ${rgb[1]} ${rgb[2]} rg 1 0 0 1 ${x} ${y} Tm (${pdfText(str)}) Tj ET`)
  }

  // Page dimensions: A4 (595 x 842 pt)
  const emerald: [number, number, number] = [0.024, 0.373, 0.275] // #065F46
  const mint: [number, number, number] = [0.82, 0.98, 0.898] // #D1FAE5
  const surfaceGray: [number, number, number] = [0.976, 0.98, 0.984] // #F9FAFB
  const heading: [number, number, number] = [0.067, 0.094, 0.153] // #111827
  const muted: [number, number, number] = [0.294, 0.333, 0.388] // #4B5563
  const white: [number, number, number] = [1, 1, 1]

  // Header band
  rect(0, 742, 595, 100, emerald)
  text("AmerBazar", 44, 795, 24, "F2", white)
  text("Community Pre-Owned Marketplace", 44, 774, 10, "F1", mint)
  text("PAYMENT RECEIPT", 400, 798, 13, "F2", white)
  text(`#${data.receiptNumber}`, 400, 779, 10, "F1", mint)

  // Status pill box
  const isRefunded = data.status.toLowerCase() === "refunded"
  const badgeColor: [number, number, number] = isRefunded
    ? [0.996, 0.922, 0.922]
    : data.status.toLowerCase() === "paid"
      ? mint
      : [0.996, 0.953, 0.78]
  rect(44, 686, 507, 36, surfaceGray)
  rect(425, 694, 114, 20, badgeColor)
  text(`Order: ${data.orderNumber}`, 58, 700, 11, "F2", heading)
  text(`Status: ${data.status.toUpperCase()}`, 436, 700, 9, "F2", emerald)

  // Metadata grid
  let y = 656
  const metaRows: [string, string][] = [
    ["Transaction ID", data.transactionId],
    ["Payment Method", data.method.toUpperCase()],
    ["Issued At", fmtDate(data.issuedAt)],
    ["Paid At", fmtDate(data.paidAt)],
  ]
  if (data.stripePaymentIntentId) {
    metaRows.push(["Stripe Payment Intent", data.stripePaymentIntentId])
  } else if (data.stripeSessionId) {
    metaRows.push(["Stripe Session ID", data.stripeSessionId])
  }
  for (const [label, val] of metaRows) {
    text(label, 44, y, 9.5, "F2", muted)
    text(val, 200, y, 9.5, "F1", heading)
    y -= 18
  }

  line(44, y - 4, 551, y - 4)
  y -= 28

  // Buyer & Seller blocks
  text("BILLED TO", 44, y, 9, "F2", emerald)
  text("SELLER", 310, y, 9, "F2", emerald)
  y -= 16
  text(data.buyerName || "Buyer", 44, y, 10.5, "F2", heading)
  text(data.sellerName || "Approved Seller", 310, y, 10.5, "F2", heading)
  y -= 14
  text(data.buyerEmail || "-", 44, y, 9.5, "F1", muted)
  text("AmerBazar Verified Marketplace", 310, y, 9.5, "F1", muted)
  y -= 16

  const addrLines = wrapLine(data.shippingAddress || "-", 42)
  for (const ln of addrLines.slice(0, 3)) {
    text(ln, 44, y, 9, "F1", muted)
    y -= 13
  }

  y -= 16
  line(44, y + 6, 551, y + 6)

  // Item table header
  rect(44, y - 22, 507, 24, emerald)
  text("ITEM DESCRIPTION", 54, y - 14, 9, "F2", white)
  text("CONDITION", 330, y - 14, 9, "F2", white)
  text("AMOUNT", 455, y - 14, 9, "F2", white)
  y -= 42

  const titleLines = wrapLine(data.itemTitle, 44)
  titleLines.slice(0, 3).forEach((ln, idx) => {
    text(ln, 54, y - idx * 14, 10, idx === 0 ? "F2" : "F1", heading)
  })
  text(data.itemCondition.replace("-", " ").toUpperCase(), 330, y, 9, "F1", muted)
  text(fmtMoney(data.amount, data.currency), 455, y, 10, "F2", heading)

  y -= Math.max(24, titleLines.slice(0, 3).length * 14 + 12)
  line(44, y, 551, y)

  // Totals box
  y -= 28
  text("Subtotal", 350, y, 10, "F1", muted)
  text(fmtMoney(data.amount, data.currency), 455, y, 10, "F1", heading)
  y -= 22
  rect(340, y - 8, 211, 26, surfaceGray)
  text("TOTAL", 350, y + 1, 11, "F2", emerald)
  text(fmtMoney(data.amount, data.currency), 455, y + 1, 11, "F2", emerald)

  // Refund section (if refunded)
  if (isRefunded || data.refundRefId) {
    y -= 44
    rect(44, y - 34, 507, 50, [0.996, 0.949, 0.949])
    text("REFUND INFORMATION", 56, y, 9.5, "F2", [0.6, 0.1, 0.1])
    text(`Refund Ref: ${data.refundRefId || "-"}  |  Date: ${fmtDate(data.refundedAt)}`, 56, y - 14, 9, "F1", heading)
    if (data.refundReason) {
      text(`Reason: ${data.refundReason.slice(0, 75)}`, 56, y - 27, 8.5, "F1", muted)
    }
  }

  // Footer
  line(44, 72, 551, 72)
  text(
    "This receipt is generated electronically by AmerBazar-Server and verified against the payment record.",
    44,
    54,
    8.5,
    "F1",
    muted
  )
  text(
    "Questions? Contact support via AmerBazar Help Center. Keep this PDF for your order records.",
    44,
    40,
    8.5,
    "F1",
    muted
  )

  const streamContent = cmds.join("\n")
  const streamLen = Buffer.byteLength(streamContent, "utf8")

  const objects: string[] = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n",
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n",
    `6 0 obj\n<< /Length ${streamLen} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
  ]

  let pdf = "%PDF-1.4\n"
  const offsets: number[] = [0]
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"))
    pdf += obj
  }

  const xrefOffset = Buffer.byteLength(pdf, "utf8")
  pdf += `xref\n0 ${objects.length + 1}\n`
  pdf += "0000000000 65535 f \n"
  for (let i = 1; i <= objects.length; i += 1) {
    const off = String(offsets[i] ?? 0).padStart(10, "0")
    pdf += `${off} 00000 n \n`
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`

  return Buffer.from(pdf, "utf8")
}
