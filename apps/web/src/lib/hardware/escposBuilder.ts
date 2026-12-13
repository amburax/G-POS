/**
 * ESC/POS Thermal Receipt & 2-Part Tailor Job Slip Byte Builder.
 *
 * Operates purely on Uint8Array / binary buffers with zero external native dependencies.
 */

export interface EscPosReceiptLineItem {
  name: string;
  sku: string;
  size?: string | null;
  colour?: string | null;
  quantity: number;
  unitPriceMinor: number;
  lineTotalMinor: number;
}

export interface EscPosReceiptPaymentItem {
  method: string;
  amountMinor: number;
  reference?: string | null;
}

export interface EscPosReceiptTaxSlab {
  rateBp: number;
  taxableMinor: number;
  cgstMinor?: number;
  sgstMinor?: number;
  igstMinor?: number;
  totalTaxMinor: number;
}

export interface EscPosReceiptData {
  storeName: string;
  storeCode: string;
  gstin?: string | null;
  addressLine: string;
  city: string;
  state: string;
  pincode?: string | null;
  phone?: string | null;
  billNumber: string;
  completedAt: string | Date;
  cashierName: string;
  customer?: {
    name: string;
    phone?: string | null;
    khataDueMinor?: number | null;
  } | null;
  items: EscPosReceiptLineItem[];
  subtotalMinor: number;
  discountMinor: number;
  taxableMinor?: number;
  cgstMinor?: number;
  sgstMinor?: number;
  igstMinor?: number;
  cgstRatePct?: number | null;
  sgstRatePct?: number | null;
  igstRatePct?: number | null;
  taxSlabs?: EscPosReceiptTaxSlab[] | null;
  totalMinor: number;
  paidMinor: number;
  changeMinor?: number;
  payments: EscPosReceiptPaymentItem[];
  chillarNote?: string | null;
  upiQrUri?: string | null;
}

export interface TailorSlipData {
  tokenNumber: string;
  pieceIndex?: number;
  totalPieces?: number;
  billNumber: string;
  storeName: string;
  customerName: string;
  customerPhone?: string | null;
  garmentName: string;
  sku: string;
  size: string;
  colour: string;
  serviceType: string;
  measurements: string;
  instructions?: string | null;
  feeMinor: number;
  bookedAt: string | Date;
  promisedDelivery: string | Date;
  tailorName?: string | null;
}

const DEFAULT_LINE_WIDTH = 48;

export class EscPosBuffer {
  private buffer: number[] = [];
  private readonly lineWidth: number;

  constructor(lineWidth = DEFAULT_LINE_WIDTH) {
    this.lineWidth = lineWidth;
    this.init();
  }

  init(): this {
    this.buffer.push(0x1b, 0x40);
    return this;
  }

  align(alignment: "left" | "center" | "right"): this {
    const val = alignment === "center" ? 1 : alignment === "right" ? 2 : 0;
    this.buffer.push(0x1b, 0x61, val);
    return this;
  }

  bold(enable: boolean): this {
    this.buffer.push(0x1b, 0x45, enable ? 1 : 0);
    return this;
  }

  underline(enable: boolean): this {
    this.buffer.push(0x1b, 0x2d, enable ? 1 : 0);
    return this;
  }

  size(widthMul: 1 | 2 | 3 | 4 = 1, heightMul: 1 | 2 | 3 | 4 = 1): this {
    const w = Math.max(0, Math.min(3, widthMul - 1));
    const h = Math.max(0, Math.min(3, heightMul - 1));
    const n = (w << 4) | h;
    this.buffer.push(0x1d, 0x21, n);
    return this;
  }

  inverse(enable: boolean): this {
    this.buffer.push(0x1d, 0x42, enable ? 1 : 0);
    return this;
  }

  raw(bytes: number[] | Uint8Array): this {
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i];
      if (b !== undefined) {
        this.buffer.push(b);
      }
    }
    return this;
  }

  text(str: string): this {
    for (let i = 0; i < str.length; i++) {
      const code = str.charCodeAt(i);
      if (code === 0x20b9) {
        this.buffer.push(0x52, 0x73, 0x2e); // "Rs."
      } else if (code <= 0x7f) {
        this.buffer.push(code);
      } else {
        this.buffer.push(0x20);
      }
    }
    return this;
  }

  line(str = ""): this {
    if (str.length > 0) {
      this.text(str);
    }
    this.buffer.push(0x0a);
    return this;
  }

  feed(lines = 1): this {
    for (let i = 0; i < lines; i++) {
      this.buffer.push(0x0a);
    }
    return this;
  }

  divider(char = "-"): this {
    this.line(char.repeat(this.lineWidth));
    return this;
  }

  doubleDivider(): this {
    return this.divider("=");
  }

  twoColumn(left: string, right: string): this {
    const normLeft = left.replace(/₹/g, "Rs.");
    const normRight = right.replace(/₹/g, "Rs.");
    const spaceNeeded = this.lineWidth - normLeft.length - normRight.length;
    if (spaceNeeded > 0) {
      this.line(normLeft + " ".repeat(spaceNeeded) + normRight);
    } else {
      const maxLeft = Math.max(5, this.lineWidth - normRight.length - 1);
      const truncatedLeft = normLeft.slice(0, maxLeft);
      const remainingSpaces = Math.max(1, this.lineWidth - truncatedLeft.length - normRight.length);
      this.line(truncatedLeft + " ".repeat(remainingSpaces) + normRight);
    }
    return this;
  }

  threeColumn(col1: string, col2: string, col3: string, col1Width = 24, col2Width = 10): this {
    const n1 = col1.replace(/₹/g, "Rs.");
    const n2 = col2.replace(/₹/g, "Rs.");
    const n3 = col3.replace(/₹/g, "Rs.");
    const col3Width = this.lineWidth - col1Width - col2Width;
    const c1 = n1.padEnd(col1Width).slice(0, col1Width);
    const c2 = n2.padStart(col2Width).slice(0, col2Width);
    const c3 = n3.padStart(col3Width).slice(0, col3Width);
    this.line(c1 + c2 + c3);
    return this;
  }

  cashDrawerKick(): this {
    this.buffer.push(0x1b, 0x70, 0x00, 0x19, 0xfa);
    return this;
  }

  cut(partial = false): this {
    this.buffer.push(0x1b, 0x64, 0x05);
    const cutMode = partial ? 0x42 : 0x41;
    this.buffer.push(0x1d, 0x56, cutMode, 0x00);
    return this;
  }

  qrCode(content: string, moduleSize = 6): this {
    this.align("center");
    const contentBuf = new TextEncoder().encode(content);
    const len = contentBuf.byteLength + 3;
    const pL = len % 256;
    const pH = Math.floor(len / 256);

    this.buffer.push(0x1d, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00);
    const size = Math.max(1, Math.min(16, moduleSize));
    this.buffer.push(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, size);
    this.buffer.push(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31);
    this.buffer.push(0x1d, 0x28, 0x6b, pL, pH, 0x31, 0x50, 0x30);
    for (let i = 0; i < contentBuf.length; i++) {
      this.buffer.push(contentBuf[i]!);
    }
    this.buffer.push(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30);
    this.feed(1);
    this.align("left");
    return this;
  }

  toBytes(): Uint8Array {
    return new Uint8Array(this.buffer);
  }

  toBase64(): string {
    const bytes = this.toBytes();
    let binary = "";
    for (let i = 0; i < bytes.byteLength; i++) {
      const b = bytes[i];
      if (b !== undefined) binary += String.fromCharCode(b);
    }
    return typeof btoa !== "undefined"
      ? btoa(binary)
      : Buffer.from(bytes).toString("base64");
  }
}

function formatRs(minor: number): string {
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(minor);
  const major = Math.floor(abs / 100);
  const paise = String(abs % 100).padStart(2, "0");
  return `${sign}Rs. ${major.toLocaleString("en-IN")}.${paise}`;
}

function formatDate(val: string | Date): string {
  const d = typeof val === "string" ? new Date(val) : val;
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

export function build80mmReceipt(
  data: EscPosReceiptData,
  options?: { kickCashDrawer?: boolean },
): Uint8Array {
  const p = new EscPosBuffer(DEFAULT_LINE_WIDTH);

  if (options?.kickCashDrawer || data.payments.some((pm) => pm.method.toUpperCase() === "CASH")) {
    p.cashDrawerKick();
  }

  p.align("center")
    .size(2, 2)
    .bold(true)
    .line(data.storeName.toUpperCase())
    .size(1, 1)
    .bold(false)
    .line(`Store Code: ${data.storeCode}`)
    .line(data.addressLine)
    .line(`${data.city}, ${data.state}${data.pincode ? ` - ${data.pincode}` : ""}`);

  if (data.phone) p.line(`Tel: ${data.phone}`);
  if (data.gstin) p.bold(true).line(`GSTIN: ${data.gstin}`).bold(false);

  p.doubleDivider();

  p.align("center").bold(true).line("TAX INVOICE").bold(false);
  p.align("left");
  p.twoColumn("Bill No:", data.billNumber);
  p.twoColumn("Date:", formatDate(data.completedAt));
  p.twoColumn("Cashier:", data.cashierName);

  if (data.customer) {
    p.twoColumn(
      "Customer:",
      `${data.customer.name}${data.customer.phone ? ` (${data.customer.phone})` : ""}`,
    );
  }

  p.divider();
  p.twoColumn("ITEM / DESCRIPTION", "AMOUNT");
  p.divider();

  for (const item of data.items) {
    const isReturn = item.quantity < 0 || item.lineTotalMinor < 0;
    const prefix = isReturn ? "[RETURN] " : "";
    p.bold(isReturn).line(`${prefix}${item.name}`).bold(false);

    const desc = `${item.sku}${item.size ? ` | Sz:${item.size}` : ""}${item.colour ? ` | ${item.colour}` : ""}`;
    p.line(`  ${desc}`);

    const qtyStr = `${item.quantity} x ${formatRs(item.unitPriceMinor)}`;
    const totalStr = formatRs(item.lineTotalMinor);
    p.twoColumn(`  ${qtyStr}`, totalStr);
  }

  p.divider();
  p.twoColumn("Gross Subtotal:", formatRs(data.subtotalMinor));

  if (data.discountMinor > 0) {
    p.twoColumn("Discount Applied:", `-${formatRs(data.discountMinor)}`);
  }

  if (data.taxSlabs && data.taxSlabs.length > 0) {
    for (const slab of data.taxSlabs) {
      const ratePct = slab.rateBp / 100;
      if (slab.igstMinor != null && slab.igstMinor > 0) {
        p.twoColumn(`  IGST (${ratePct}%):`, formatRs(slab.igstMinor));
      } else {
        const halfRate = (ratePct / 2).toFixed(1).replace(/\.0$/, "");
        const cgst = slab.cgstMinor ?? Math.round(slab.totalTaxMinor / 2);
        const sgst = slab.sgstMinor ?? Math.round(slab.totalTaxMinor / 2);
        p.twoColumn(`  CGST (${halfRate}%):`, formatRs(cgst));
        p.twoColumn(`  SGST (${halfRate}%):`, formatRs(sgst));
      }
    }
  } else if (data.cgstMinor != null && data.sgstMinor != null) {
    const cgstLabel = data.cgstRatePct != null ? `${data.cgstRatePct}%` : "2.5%";
    const sgstLabel = data.sgstRatePct != null ? `${data.sgstRatePct}%` : "2.5%";
    p.twoColumn(`  CGST (${cgstLabel}):`, formatRs(data.cgstMinor));
    p.twoColumn(`  SGST (${sgstLabel}):`, formatRs(data.sgstMinor));
  } else if (data.igstMinor != null && data.igstMinor > 0) {
    const igstLabel = data.igstRatePct != null ? `${data.igstRatePct}%` : "5.0%";
    p.twoColumn(`  IGST (${igstLabel}):`, formatRs(data.igstMinor));
  }

  p.doubleDivider();

  p.align("left")
    .size(1, 2)
    .bold(true)
    .twoColumn("TOTAL PAYABLE:", formatRs(data.totalMinor))
    .size(1, 1)
    .bold(false);

  p.doubleDivider();

  p.bold(true).line("PAYMENT DETAILS:").bold(false);
  for (const pay of data.payments) {
    const ref = pay.reference ? ` (${pay.reference})` : "";
    p.twoColumn(`  ${pay.method}${ref}:`, formatRs(pay.amountMinor));
  }

  if (data.changeMinor != null && data.changeMinor > 0) {
    p.twoColumn("  Change Returned to Customer:", formatRs(data.changeMinor));
  }

  if (data.customer?.khataDueMinor && data.customer.khataDueMinor > 0) {
    p.bold(true).twoColumn("  Current Khata (Udhar) Balance:", formatRs(data.customer.khataDueMinor)).bold(false);
  }

  if (data.chillarNote) {
    p.divider();
    p.align("center")
      .bold(true)
      .line("CHILLAR-SAVER CASH CHANGE")
      .bold(false)
      .line(data.chillarNote);
  }

  if (data.upiQrUri) {
    p.divider();
    p.align("center").line("Scan to Verify / Pay via UPI");
    p.qrCode(data.upiQrUri, 5);
  }

  p.feed(1)
    .align("center")
    .bold(true)
    .line("THANK YOU FOR SHOPPING WITH US!")
    .bold(false)
    .line("Exchange accepted within 7 days with tag intact.")
    .line("Alteration orders ready per promised delivery slip.")
    .line("*** AMBURAX G-POS ***")
    .cut(false);

  return p.toBytes();
}

export function buildTwoPartTailorSlip(data: TailorSlipData): Uint8Array {
  const p = new EscPosBuffer(DEFAULT_LINE_WIDTH);

  p.align("center")
    .size(1, 2)
    .bold(true)
    .line("--- MASTER TAILOR WORKSHOP SLIP ---")
    .size(1, 1)
    .bold(false)
    .line(`Store: ${data.storeName} | Bill: ${data.billNumber}`)
    .doubleDivider();

  p.align("center")
    .size(2, 2)
    .bold(true)
    .line(`TOKEN: ${data.tokenNumber}`)
    .size(1, 1)
    .bold(false);

  if (data.totalPieces && data.totalPieces > 1) {
    p.line(`Piece ${data.pieceIndex ?? 1} of ${data.totalPieces}`);
  }

  p.divider();
  p.align("left");
  p.twoColumn("GARMENT:", data.garmentName);
  p.twoColumn("SKU:", data.sku);
  p.twoColumn("SIZE / COLOR:", `${data.size} / ${data.colour}`);

  p.doubleDivider();

  p.bold(true)
    .line(`SERVICE: ${data.serviceType.toUpperCase()}`)
    .size(1, 2)
    .line(`MEASUREMENT: ${data.measurements}`)
    .size(1, 1);

  if (data.instructions) {
    p.line(`SPECIAL NOTES: ${data.instructions}`);
  }

  p.doubleDivider();

  p.twoColumn("Booked Time:", formatDate(data.bookedAt));
  p.bold(true).twoColumn("PROMISED DELIVERY:", formatDate(data.promisedDelivery)).bold(false);

  p.feed(1);
  p.twoColumn("Master Tailor Sign: ____________", "Status: [ ] READY");
  p.feed(2);

  // Mid-job partial cut between workshop slip and customer claim token
  p.cut(true);

  p.align("center")
    .size(1, 2)
    .bold(true)
    .line("CUSTOMER ALTERATION CLAIM TOKEN")
    .size(1, 1)
    .bold(false)
    .line(data.storeName)
    .line(`Original Bill: ${data.billNumber}`)
    .doubleDivider();

  p.align("center")
    .size(2, 2)
    .bold(true)
    .line(`TOKEN: ${data.tokenNumber}`)
    .size(1, 1)
    .bold(false);

  p.divider();

  p.align("left");
  p.line(`Customer: ${data.customerName}${data.customerPhone ? ` (${data.customerPhone})` : ""}`);
  p.twoColumn("Garment:", data.garmentName);
  p.twoColumn("Adjustment:", `${data.serviceType} (${data.measurements})`);
  p.twoColumn("Alteration Fee:", data.feeMinor > 0 ? formatRs(data.feeMinor) : "FREE / INCLUDED");

  p.doubleDivider();

  p.align("center")
    .size(1, 2)
    .bold(true)
    .line("READY FOR PICKUP:")
    .line(formatDate(data.promisedDelivery))
    .size(1, 1)
    .bold(false);

  p.divider();

  p.align("center")
    .line("Please present this token to collect your garment.")
    .line("Garments not collected within 30 days are subject to store policy.")
    .line("Thank you for choosing custom tailoring!")
    .cut(false);

  return p.toBytes();
}
