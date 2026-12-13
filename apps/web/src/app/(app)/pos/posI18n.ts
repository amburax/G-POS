/**
 * Zero-dependency Vernacular Dukan Mode Dictionary for AMBURAX G-POS.
 *
 * Supports English ('en') and Hindi ('hi') across all counter, tender,
 * garment matrix, alteration, hang-tag, and till shift workflows.
 */

export type PosLanguage = "en" | "hi";

export interface PosTranslations {
  productsTab: string;
  cartTab: string;
  matrixTab: string;
  scanBarcodeTab: string;
  quickAddTab: string;

  searchPlaceholder: string;
  allCategories: string;
  allBrands: string;
  allSizes: string;
  allColours: string;
  anyPrice: string;

  quickActions: string;
  holdBill: string;
  retrieveBill: string;
  newCustomer: string;
  garmentMatrix: string;
  applyOffer: string;
  alteration: string;
  hangTag: string;
  salesPerson: string;
  moreActions: string;

  cartTitle: string;
  itemsCount: string;
  customer: string;
  walkInCustomer: string;
  reviewAndPay: string;
  backToProducts: string;
  itemSubtotal: string;
  discount: string;
  gstTax: string;
  totalAmount: string;
  emptyCartPrompt: string;
  emptyCartHint: string;

  paymentMode: string;
  cash: string;
  upi: string;
  card: string;
  split: string;
  udharKhata: string;

  amountReceived: string;
  exactCash: string;
  changeDue: string;
  shortBy: string;
  exactTender: string;
  chillarSaverTitle: string;
  enterAmountHint: string;

  completeSale: string;
  completing: string;
  soundOn: string;
  soundOff: string;
  scanCamera: string;
  showUpiQr: string;
  sendWhatsApp: string;

  tillShift: string;
  tillActive: string;
  tillClosed: string;
  openTill: string;
  closeTill: string;
  openingFloat: string;
  countedCash: string;
  expectedCash: string;
  discrepancy: string;
  balanced: string;
  sendOwnerReport: string;
  closingReminder: string;
}

export const POS_TRANSLATIONS: Record<PosLanguage, PosTranslations> = {
  en: {
    productsTab: "Products",
    cartTab: "Cart",
    matrixTab: "Garment Matrix",
    scanBarcodeTab: "Barcode Scan",
    quickAddTab: "Quick Add",
    searchPlaceholder: "Search products by name, SKU, barcode (Press F1)...",
    allCategories: "All Categories",
    allBrands: "All Brands",
    allSizes: "All Sizes",
    allColours: "All Colours",
    anyPrice: "Any Price",
    quickActions: "Quick Actions",
    holdBill: "Hold Bill",
    retrieveBill: "Retrieve Bill",
    newCustomer: "New Customer",
    garmentMatrix: "Size Matrix",
    applyOffer: "Apply Offer",
    alteration: "Alteration",
    hangTag: "Print Tag",
    salesPerson: "Sales Person",
    moreActions: "More Actions",
    cartTitle: "Cart",
    itemsCount: "items in cart",
    customer: "Customer",
    walkInCustomer: "Walk-in Customer",
    reviewAndPay: "Review Cart & Pay",
    backToProducts: "← Back to Products",
    itemSubtotal: "Items",
    discount: "Discount",
    gstTax: "GST / Tax",
    totalAmount: "Total Amount",
    emptyCartPrompt: "Cart is empty",
    emptyCartHint: "Scan a barcode or pick a product to start a sale.",
    paymentMode: "Payment Mode",
    cash: "Cash",
    upi: "UPI",
    card: "Card",
    split: "Split",
    udharKhata: "Udhar",
    amountReceived: "Amount received",
    exactCash: "Exact",
    changeDue: "Change to Return",
    shortBy: "Short by",
    exactTender: "Exact Amount",
    chillarSaverTitle: "Chillar Saver (Save Loose Coins)",
    enterAmountHint: "Enter cash received",
    completeSale: "Complete Sale (F8)",
    completing: "Completing...",
    soundOn: "Sound ON",
    soundOff: "Sound OFF",
    scanCamera: "Camera Scan",
    showUpiQr: "Show UPI QR",
    sendWhatsApp: "Share via WhatsApp",
    tillShift: "Till / Shift",
    tillActive: "Till Open",
    tillClosed: "Till Closed",
    openTill: "Open Till",
    closeTill: "Count & Close Till",
    openingFloat: "Opening Cash Float",
    countedCash: "Counted Cash",
    expectedCash: "System Cash",
    discrepancy: "Variance",
    balanced: "Balanced ✓",
    sendOwnerReport: "Send Owner WhatsApp Summary",
    closingReminder: "Ready to count cash and close today's till?",
  },
  hi: {
    productsTab: "सामान / कपड़े",
    cartTab: "झोली",
    matrixTab: "साइज़ ग्रिड",
    scanBarcodeTab: "बारकोड स्कैन",
    quickAddTab: "तेज़ जोड़ें",
    searchPlaceholder: "कपड़े का नाम, कोड या बारकोड से खोजें (F1 दबाएं)...",
    allCategories: "सभी प्रकार",
    allBrands: "सभी ब्रांड",
    allSizes: "सभी साइज़",
    allColours: "सभी रंग",
    anyPrice: "कोई भी दाम",
    quickActions: "त्वरित कार्य (Quick Actions)",
    holdBill: "बिल रोकें",
    retrieveBill: "रुका हुआ बिल",
    newCustomer: "नया ग्राहक",
    garmentMatrix: "साइज़ × रंग",
    applyOffer: "छूट / ऑफर",
    alteration: "सिलाई / फिटिंग",
    hangTag: "टैग प्रिंट",
    salesPerson: "सेल्स स्टाफ",
    moreActions: "अन्य कार्य",
    cartTitle: "झोली",
    itemsCount: "कपड़े झोली में",
    customer: "ग्राहक",
    walkInCustomer: "नकद ग्राहक (Walk-in)",
    reviewAndPay: "बिल देखें व भुगतान करें",
    backToProducts: "← वापस कपड़े चुनें",
    itemSubtotal: "कुल सामान",
    discount: "छूट (Discount)",
    gstTax: "जीएसटी / टैक्स",
    totalAmount: "कुल रकम (Total)",
    emptyCartPrompt: "झोली खाली है",
    emptyCartHint: "बारकोड स्कैन करें या कपड़े पर टच करें।",
    paymentMode: "भुगतान का तरीका",
    cash: "रोकड़ा",
    upi: "UPI",
    card: "कार्ड",
    split: "किस्त",
    udharKhata: "खाता",
    amountReceived: "मिली रकम (नकद)",
    exactCash: "बराबर रकम",
    changeDue: "वापसी रकम (Change)",
    shortBy: "कम रकम",
    exactTender: "बराबर दिया (कोई बाकी नहीं)",
    chillarSaverTitle: "चिल्लर बचत (खुल्ले पैसे बचाएं)",
    enterAmountHint: "रकम दर्ज करें",
    completeSale: "बिल पक्का करें (F8)",
    completing: "बिल बन रहा है...",
    soundOn: "आवाज़ चालू",
    soundOff: "आवाज़ बंद",
    scanCamera: "कैमरा स्कैन",
    showUpiQr: "UPI QR कोड",
    sendWhatsApp: "WhatsApp पर्ची भेजें",
    tillShift: "गल्ला / शिफ्ट",
    tillActive: "गल्ला चालू",
    tillClosed: "गल्ला बंद",
    openTill: "गल्ला चालू करें",
    closeTill: "गल्ला गिनें व बंद करें",
    openingFloat: "शुरुआती रोकड़ा (Float)",
    countedCash: "गिने हुए नोट",
    expectedCash: "सिस्टम रोकड़ा",
    discrepancy: "घट-बढ़ (Variance)",
    balanced: "हिसाब बराबर ✓",
    sendOwnerReport: "मालिक को WhatsApp रिपोर्ट भेजें",
    closingReminder: "दुकान के दिन के हिसाब और गल्ला बंद करने के लिए तैयार हैं?",
  },
};
