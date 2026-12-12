import { NextResponse } from "next/server";
import { db } from "@/server/db";

export const runtime = "nodejs";

export async function GET() {
  try {
    // Database connectivity probe
    await db.$queryRaw`SELECT 1`;

    return NextResponse.json(
      {
        status: "ok",
        uptimeSeconds: Math.floor(process.uptime()),
        database: "connected",
        timestamp: new Date().toISOString(),
      },
      { status: 200 },
    );
  } catch (error) {
    return NextResponse.json(
      {
        status: "error",
        uptimeSeconds: Math.floor(process.uptime()),
        database: "disconnected",
        timestamp: new Date().toISOString(),
        error: error instanceof Error ? error.message : "Database probe failed",
      },
      { status: 503 },
    );
  }
}
