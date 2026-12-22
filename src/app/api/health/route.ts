import { NextResponse } from "next/server";
import { getRuntimeModeSummary } from "@/lib/backend";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const mode = getRuntimeModeSummary();
    return NextResponse.json({
      ok: true,
      service: "lensmarket",
      time: new Date().toISOString(),
      runtime: {
        backend: mode.backend,
        mpesaMode: mode.mpesaMode,
        ckbNetwork: mode.ckbNetwork,
        anchorMode: mode.anchorMode,
        paymentSimulation: mode.paymentSimulation,
        isLocalDemoData: mode.isLocalDemoData,
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        service: "lensmarket",
        error: error instanceof Error ? error.message : "Runtime configuration error",
      },
      { status: 500 },
    );
  }
}
