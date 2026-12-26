import { NextRequest, NextResponse } from "next/server";
import { randomUUID, timingSafeEqual, createHash } from "node:crypto";
import { db } from "@/server/db";
import { logError } from "@/lib/safeLog";
import { decryptSecret } from "@/server/commerce/crypto";
import { applyChannelOrderEvent, classifyFlipkartEvent, fetchFlipkartOrder, logChannelOrderResult } from "@/server/commerce/channelOrders";

export const runtime = "nodejs";

/**
 * POST /api/v1/commerce/flipkart/webhook
 *
 * Real-time Flipkart Webhook endpoint for inbound marketplace events.
 *
 * Flipkart Order Management Notification Service Specification:
 * - Header: X_Authorization: FKLOGIN Base64(<OAuth-appid>:<fk_signature>)
 * - Header: X_Date (HTTP date timestamp)
 * - Signature algorithm: SHA1(date_timestamp + notification_http_url + notification_http_method + OAuth-secret)
 *
 * Verification strictly enforces Flipkart's cryptographic signature using constant-time comparison.
 */
export async function POST(req: NextRequest) {
  const correlationId = randomUUID();

  try {
    const rawBody = await req.text();
    if (!rawBody) {
      return NextResponse.json({ error: "Empty request body" }, { status: 400 });
    }

    // 1. Extract and validate Flipkart headers
    const authHeader = req.headers.get("x_authorization") || req.headers.get("x-authorization");
    const dateHeader = req.headers.get("x_date") || req.headers.get("x-date");

    if (!authHeader || !dateHeader) {
      return NextResponse.json({ error: "Missing required Flipkart authorization headers (X_Authorization / X_Date)" }, { status: 401 });
    }

    // Reject replay requests: check that X_Date is a valid timestamp within 5 minutes of server time
    const parsedDate = Date.parse(dateHeader);
    if (Number.isNaN(parsedDate)) {
      return NextResponse.json({ error: "Invalid X_Date format in header" }, { status: 401 });
    }
    const maxClockSkewMs = 5 * 60 * 1000;
    if (Math.abs(Date.now() - parsedDate) > maxClockSkewMs) {
      return NextResponse.json({ error: "Expired X_Date header (timestamp out of tolerance)" }, { status: 401 });
    }

    const authMatch = authHeader.trim().match(/^FKLOGIN\s+([A-Za-z0-9+/=]+)$/);
    if (!authMatch) {
      return NextResponse.json({ error: "Malformed X_Authorization header format" }, { status: 401 });
    }

    let decodedCredentials = "";
    try {
      decodedCredentials = Buffer.from(authMatch[1] ?? "", "base64").toString("utf-8");
    } catch {
      return NextResponse.json({ error: "Invalid Base64 in authorization header" }, { status: 401 });
    }

    const colonIndex = decodedCredentials.indexOf(":");
    if (colonIndex === -1) {
      return NextResponse.json({ error: "Invalid credentials format in authorization header" }, { status: 401 });
    }

    const appId = decodedCredentials.substring(0, colonIndex);
    const incomingSignature = decodedCredentials.substring(colonIndex + 1);

    if (!appId || !incomingSignature) {
      return NextResponse.json({ error: "Missing appId or signature in authorization header" }, { status: 401 });
    }

    // 2. Resolve commerce channel by appId
    const channel = await db.commerceChannel.findFirst({
      where: { platform: "FLIPKART", appId, isActive: true },
    });

    if (!channel) {
      return NextResponse.json({ error: "Commerce channel not found or inactive for provided appId" }, { status: 404 });
    }

    if (!channel.appSecretCipher) {
      return NextResponse.json({ error: "Channel authentication secret not configured" }, { status: 401 });
    }

    const appSecret = decryptSecret(channel.appSecretCipher);
    if (!appSecret) {
      return NextResponse.json({ error: "Failed to decrypt channel secret" }, { status: 500 });
    }

    // 3. Re-calculate Flipkart signature:
    // fk_signature = SHA1(date_timestamp + notification_http_url + notification_http_method + OAuth-secret)
    // where date_timestamp is epoch seconds according to Flipkart API documentation sample.
    const webhookUrl = process.env.FLIPKART_WEBHOOK_URL;
    if (!webhookUrl) {
      logError("FLIPKART_WEBHOOK_URL environment variable is required to authenticate incoming webhooks deterministically", {
        correlationId,
      });
      return NextResponse.json({ error: "Server configuration error: FLIPKART_WEBHOOK_URL is unset" }, { status: 500 });
    }

    const epochSec = Math.floor(parsedDate / 1000);
    const stringToSign = `${epochSec}${webhookUrl}POST${appSecret}`;
    const expectedSignature = createHash("sha1").update(stringToSign).digest("hex");

    const incomingBuf = Buffer.from(incomingSignature.toLowerCase());
    const expectedBuf = Buffer.from(expectedSignature.toLowerCase());

    if (incomingBuf.length !== expectedBuf.length || !timingSafeEqual(incomingBuf, expectedBuf)) {
      return NextResponse.json({ error: "Invalid Flipkart cryptographic signature" }, { status: 401 });
    }

    // 4. Parse payload only after cryptographic verification passes
    let rawPayload: any;
    try {
      rawPayload = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
    }

    const { eventType, orderId, shipmentId } = rawPayload || {};

    // Reject notifications without valid Flipkart order/shipment identifiers
    const targetOrderId = orderId || shipmentId;
    if (!targetOrderId || typeof targetOrderId !== "string" || !targetOrderId.trim() || targetOrderId.trim().length > 100) {
      return NextResponse.json({ error: "Missing mandatory Flipkart order/shipment identifier in notification" }, { status: 400 });
    }
    const extOrderId = targetOrderId.trim();

    // INV-RACE-01 / KI-3: the webhook never writes stock. A new order reserves stock through the
    // reservation ledger, a cancellation releases it, and a dispatch becomes a Sale through createSale,
    // which moves the stock through the stock ledger. A repeated delivery changes nothing.
    const event = classifyFlipkartEvent(eventType);
    if (event === "ignored") {
      return NextResponse.json({ ok: true, message: "Event received; nothing to do for it." });
    }

    const result = await applyChannelOrderEvent({
      channel,
      externalOrderId: extOrderId,
      event,
      // The webhook is a nudge: lines and quantities come from the Seller API, never the notification.
      loadLines: () => fetchFlipkartOrder(channel, extOrderId),
      // Owner D-11: Flipkart's invoice number, kept beside the G-POS bill number when it is sent.
      externalInvoiceNumber: typeof rawPayload?.invoiceNumber === "string" ? rawPayload.invoiceNumber : null,
    });
    await logChannelOrderResult(channel, extOrderId, "webhook", result);

    switch (result.status) {
      case "lines_unavailable":
        // Retryable: Flipkart delivers the notification again later.
        return NextResponse.json({ error: "Could not fetch the order from Flipkart; try again later" }, { status: 503 });
      case "unmapped":
        return NextResponse.json({ error: "No listings mapped to fulfill this marketplace order" }, { status: 400 });
      case "setup_error":
        return NextResponse.json({ error: result.reason }, { status: 500 });
      case "duplicate":
        return NextResponse.json({ ok: true, status: "already_processed", externalOrderId: extOrderId });
      default:
        return NextResponse.json({ ok: true, ...result, externalOrderId: extOrderId });
    }
  } catch (err) {
    logError("api:commerce:flipkart:webhook", err);
    return NextResponse.json({ error: "Internal webhook processor error" }, { status: 500 });
  }
}
