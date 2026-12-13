/**
 * TSPL & ZPL Barcode Hang-Tag & Label Builder.
 *
 * Generates dot-matrix print commands for garment card hang-tags (75x50mm)
 * and adhesive barcode stickers (50x25mm) for TSC, TVS LP-46, Xprinter, Zebra,
 * Citizen, and Godex thermal label printers.
 */

export interface GarmentTagSpecs {
  brandName: string;
  productName: string;
  sku: string;
  barcode: string;
  size: string;
  colour: string;
  fabric?: string | null;
  mrpMinor: number;
  hsnCode?: string | null;
  storeCode?: string | null;
  seasonOrLot?: string | null;
  careInstructions?: string | null;
  format?: "75x50_HANGTAG" | "50x25_STICKER";
}

export class TsplBuilder {
  private commands: string[] = [];

  constructor(widthMm = 75, heightMm = 50, gapMm = 3) {
    this.commands.push(`SIZE ${widthMm} mm, ${heightMm} mm`);
    this.commands.push(`GAP ${gapMm} mm, 0 mm`);
    this.commands.push(`DIRECTION 1`);
    this.commands.push(`REFERENCE 0,0`);
    this.commands.push(`OFFSET 0 mm`);
    this.commands.push(`SET PEEL OFF`);
    this.commands.push(`SET CUTTER OFF`);
    this.commands.push(`CLS`);
  }

  bar(x: number, y: number, width: number, height: number): this {
    this.commands.push(`BAR ${x}, ${y}, ${width}, ${height}`);
    return this;
  }

  box(xStart: number, yStart: number, xEnd: number, yEnd: number, thickness = 2): this {
    this.commands.push(`BOX ${xStart}, ${yStart}, ${xEnd}, ${yEnd}, ${thickness}`);
    return this;
  }

  text(
    x: number,
    y: number,
    text: string,
    options?: {
      font?: string;
      xMul?: number;
      yMul?: number;
      bold?: boolean;
    },
  ): this {
    const font = options?.font ?? "0";
    const xMul = options?.xMul ?? 1;
    const yMul = options?.yMul ?? 1;
    const escaped = text.replace(/[\r\n]+/g, " ").replace(/"/g, '\\[\\"]');
    this.commands.push(`TEXT ${x}, ${y}, "${font}", 0, ${xMul}, ${yMul}, "${escaped}"`);
    return this;
  }

  barcode(
    x: number,
    y: number,
    data: string,
    options?: {
      codeType?: string;
      height?: number;
      humanReadable?: 0 | 1 | 2;
      narrow?: number;
      wide?: number;
    },
  ): this {
    const codeType = options?.codeType ?? "128";
    const height = options?.height ?? 60;
    const hr = options?.humanReadable ?? 2;
    const narrow = options?.narrow ?? 2;
    const wide = options?.wide ?? 4;
    const safeData = data.replace(/[\r\n"\\ ]+/g, "");
    this.commands.push(`BARCODE ${x}, ${y}, "${codeType}", ${height}, ${hr}, 0, ${narrow}, ${wide}, "${safeData}"`);
    return this;
  }

  compile(copies = 1): Uint8Array {
    this.commands.push(`PRINT ${copies}, 1`);
    const script = this.commands.join("\r\n") + "\r\n";
    return new TextEncoder().encode(script);
  }

  toString(copies = 1): string {
    const copyCommands = [...this.commands, `PRINT ${copies}, 1`];
    return copyCommands.join("\r\n") + "\r\n";
  }
}

export class ZplBuilder {
  private commands: string[] = ["^XA"];

  text(x: number, y: number, text: string, fontSize = 24): this {
    const safe = text.replace(/[\r\n]+/g, " ").replace(/[\^~]/g, "");
    this.commands.push(`^FO${x},${y}^A0N,${fontSize},${fontSize}^FD${safe}^FS`);
    return this;
  }

  box(x: number, y: number, width: number, height: number, border = 2): this {
    this.commands.push(`^FO${x},${y}^GB${width},${height},${border}^FS`);
    return this;
  }

  barcode128(x: number, y: number, data: string, height = 60): this {
    const safe = data.replace(/[\r\n\^~ ]+/g, "");
    this.commands.push(`^FO${x},${y}^BY2,3,${height}^BCN,${height},Y,N,N^FD${safe}^FS`);
    return this;
  }

  compile(copies = 1): Uint8Array {
    this.commands.push(`^PQ${copies}`);
    this.commands.push("^XZ");
    const script = this.commands.join("\r\n") + "\r\n";
    return new TextEncoder().encode(script);
  }

  toString(copies = 1): string {
    const copyCommands = [...this.commands, `^PQ${copies}`, "^XZ"];
    return copyCommands.join("\r\n") + "\r\n";
  }
}

function formatMrp(minor: number): string {
  const major = Math.floor(minor / 100);
  const paise = String(minor % 100).padStart(2, "0");
  return `Rs. ${major.toLocaleString("en-IN")}.${paise}`;
}

export function buildTspl75x50HangTag(specs: GarmentTagSpecs, copies = 1): Uint8Array {
  const t = new TsplBuilder(75, 50, 3);

  t.text(60, 25, specs.brandName.toUpperCase(), { xMul: 16, yMul: 16 });
  t.bar(40, 60, 520, 2);
  t.text(40, 75, specs.productName, { xMul: 11, yMul: 11 });
  t.text(40, 105, `SIZE: ${specs.size}`, { xMul: 14, yMul: 14 });
  t.text(320, 108, `COL: ${specs.colour}`, { xMul: 11, yMul: 11 });

  const barcodeVal = specs.barcode || specs.sku;
  const isLong = barcodeVal.length > 16;
  t.barcode(60, 145, barcodeVal, {
    codeType: "128",
    height: 55,
    humanReadable: 2,
    narrow: isLong ? 1 : 2,
    wide: isLong ? 2 : 4,
  });

  t.box(40, 240, 560, 330, 2);
  t.text(55, 252, "MAXIMUM RETAIL PRICE (MRP)", { xMul: 9, yMul: 9 });
  t.text(55, 275, formatMrp(specs.mrpMinor), { xMul: 18, yMul: 18 });
  t.text(350, 285, "(Incl. of all taxes)", { xMul: 9, yMul: 9 });

  const hsn = specs.hsnCode ? `HSN: ${specs.hsnCode}` : "HSN: 6205";
  const fabric = specs.fabric ? ` | ${specs.fabric}` : " | 100% Cotton";
  t.text(40, 345, `${hsn}${fabric}`, { xMul: 8, yMul: 8 });

  if (specs.careInstructions) {
    t.text(40, 365, `Wash Care: ${specs.careInstructions}`, { xMul: 8, yMul: 8 });
  }

  return t.compile(copies);
}

export function buildTspl50x25Sticker(specs: GarmentTagSpecs, copies = 1): Uint8Array {
  const t = new TsplBuilder(50, 25, 2);

  t.text(20, 10, specs.brandName.slice(0, 16), { xMul: 9, yMul: 9 });
  t.text(260, 10, `SZ: ${specs.size}`, { xMul: 10, yMul: 10 });

  t.barcode(30, 35, specs.barcode || specs.sku, {
    codeType: "128",
    height: 40,
    humanReadable: 2,
    narrow: 1,
    wide: 3,
  });

  t.text(20, 115, formatMrp(specs.mrpMinor), { xMul: 11, yMul: 11 });
  t.text(240, 118, specs.colour.slice(0, 10), { xMul: 8, yMul: 8 });

  return t.compile(copies);
}

export function buildZpl75x50HangTag(specs: GarmentTagSpecs, copies = 1): Uint8Array {
  const z = new ZplBuilder();

  z.text(60, 30, specs.brandName.toUpperCase(), 28);
  z.box(40, 70, 520, 2, 2);
  z.text(40, 85, specs.productName, 22);
  z.text(40, 115, `SIZE: ${specs.size}  COL: ${specs.colour}`, 24);
  z.barcode128(70, 160, specs.barcode || specs.sku, 60);

  z.box(40, 250, 520, 80, 2);
  z.text(55, 265, "MAXIMUM RETAIL PRICE (MRP)", 18);
  z.text(55, 290, `${formatMrp(specs.mrpMinor)} (Incl. Taxes)`, 28);

  const hsn = specs.hsnCode ? `HSN: ${specs.hsnCode}` : "HSN: 6205";
  z.text(40, 345, `${hsn} | ${specs.fabric ?? "100% Cotton"}`, 16);

  return z.compile(copies);
}
