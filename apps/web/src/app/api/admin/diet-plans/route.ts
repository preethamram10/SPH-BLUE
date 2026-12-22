import { NextRequest, NextResponse } from "next/server";
import { dietPlanTemplatesService } from "@spiritualhomeo/database";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const templates = await dietPlanTemplatesService.getTemplates();
    return NextResponse.json({ success: true, templates });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to load diet plan templates" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const templates = await dietPlanTemplatesService.saveTemplates({
      conditions: Array.isArray(body.conditions) ? body.conditions : undefined,
      mealPools: body.mealPools !== undefined ? body.mealPools : undefined,
      combinationPlans: body.combinationPlans,
      comboKey: typeof body.comboKey === "string" ? body.comboKey : undefined,
      planText: typeof body.planText === "string" ? body.planText : undefined,
    });
    return NextResponse.json({ success: true, templates });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to save diet plan templates" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const comboKey = req.nextUrl.searchParams.get("comboKey");
    if (comboKey) {
      const templates = await dietPlanTemplatesService.deleteCombinationPlan(comboKey);
      return NextResponse.json({ success: true, templates });
    }
    const templates = await dietPlanTemplatesService.resetTemplates();
    return NextResponse.json({ success: true, templates });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to reset diet plan templates" },
      { status: 500 }
    );
  }
}
