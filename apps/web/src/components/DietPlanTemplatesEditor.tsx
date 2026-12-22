"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  DIET_CONDITIONS,
  DEFAULT_MEAL_POOLS,
  DietCondition,
  DietMealPools,
  generate30DayDietPlan,
  parse30DayDietPlan,
  updateDayMealInPlanText,
  DayDietPlan,
} from "./patient-file/dietPlanData";
import {
  Check,
  CheckSquare,
  FileText,
  RotateCcw,
  Save,
  Sparkles,
  Square,
  Trash2,
  Utensils,
} from "lucide-react";

export default function DietPlanTemplatesEditor() {
  const [conditions, setConditions] = useState<DietCondition[]>(DIET_CONDITIONS);
  const [mealPools, setMealPools] = useState<DietMealPools>(DEFAULT_MEAL_POOLS);
  const [combinationPlans, setCombinationPlans] = useState<Record<string, string>>({});

  const [selectedConditions, setSelectedConditions] = useState<string[]>([
    DIET_CONDITIONS[0]?.id || "gastritis",
  ]);
  const [activeCategory, setActiveCategory] = useState<
    "all" | "digestive" | "deficiency" | "metabolic"
  >("all");
  const [viewMode, setViewMode] = useState<"table" | "raw">("table");
  const [activeDayFilter, setActiveDayFilter] = useState<"all" | "1-15" | "16-30">("all");
  const [planText, setPlanText] = useState<string>("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const comboKey = useMemo(
    () => [...selectedConditions].sort().join("+"),
    [selectedConditions]
  );

  const buildDefaultPlanForSelection = (
    selIds: string[],
    conds = conditions,
    pools = mealPools
  ) =>
    generate30DayDietPlan(
      { name: "Patient", branch: "Clinic", registrationId: "TEMPLATE" },
      { age: 30, gender: "N/A", heightCm: 165, weightKg: 65 },
      selIds,
      0,
      conds,
      pools
    );

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true);
        const res = await fetch("/api/admin/diet-plans", { cache: "no-store" });
        const data = await res.json();
        const loadedConds =
          data?.success &&
          Array.isArray(data.templates?.conditions) &&
          data.templates.conditions.length > 0
            ? data.templates.conditions
            : DIET_CONDITIONS;
        const loadedPools = data?.templates?.mealPools || DEFAULT_MEAL_POOLS;
        const loadedCombos: Record<string, string> =
          data?.templates?.combinationPlans && typeof data.templates.combinationPlans === "object"
            ? data.templates.combinationPlans
            : {};

        setConditions(loadedConds);
        setMealPools(loadedPools);
        setCombinationPlans(loadedCombos);

        const initKey = [DIET_CONDITIONS[0]?.id || "gastritis"].sort().join("+");
        setPlanText(
          loadedCombos[initKey] ||
            buildDefaultPlanForSelection(
              [DIET_CONDITIONS[0]?.id || "gastritis"],
              loadedConds,
              loadedPools
            )
        );
      } catch {
        setPlanText(buildDefaultPlanForSelection([DIET_CONDITIONS[0]?.id || "gastritis"]));
      } finally {
        setLoading(false);
      }
    };
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Whenever selectedConditions changes, load the saved plan for that combination (or prefilled default)
  useEffect(() => {
    if (loading) return;
    if (comboKey && combinationPlans[comboKey]) {
      setPlanText(combinationPlans[comboKey]);
    } else {
      setPlanText(buildDefaultPlanForSelection(selectedConditions));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [comboKey]);

  const toggleCondition = (id: string) => {
    setSelectedConditions((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const filteredConditions = useMemo(() => {
    if (activeCategory === "all") return conditions;
    return conditions.filter((c) => c.category === activeCategory);
  }, [activeCategory, conditions]);

  const daySchedule = useMemo<DayDietPlan[]>(() => parse30DayDietPlan(planText), [planText]);

  const displayedDays = useMemo(() => {
    if (activeDayFilter === "1-15") return daySchedule.filter((d) => d.day <= 15);
    if (activeDayFilter === "16-30") return daySchedule.filter((d) => d.day > 15);
    return daySchedule;
  }, [daySchedule, activeDayFilter]);

  const handleCellChange = (
    day: number,
    meal: "breakfast" | "lunch" | "snacks" | "dinner",
    value: string
  ) => {
    setPlanText((prev) => updateDayMealInPlanText(prev, day, meal, value));
  };

  const handleSaveCombination = async () => {
    if (!comboKey) {
      alert("Please select at least one condition or combination to save.");
      return;
    }
    try {
      setSaving(true);
      setSavedMsg(null);
      const res = await fetch("/api/admin/diet-plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ comboKey, planText }),
      });
      const data = await res.json();
      if (data.success) {
        setCombinationPlans((prev) => ({ ...prev, [comboKey]: planText }));
        setSavedMsg(
          `Saved custom diet plan for [${selectedConditions
            .map((id) => conditions.find((c) => c.id === id)?.name || id)
            .join(" + ")}]! Doctor Patient File & Patient App will now receive this plan.`
        );
        setTimeout(() => setSavedMsg(null), 5000);
      } else {
        alert(data.error || "Failed to save combination plan.");
      }
    } catch {
      alert("Network error while saving.");
    } finally {
      setSaving(false);
    }
  };

  const handleResetCombination = async () => {
    if (!comboKey || !combinationPlans[comboKey]) return;
    if (!confirm("Reset this combination back to the clinic default plan?")) return;
    try {
      setSaving(true);
      await fetch(`/api/admin/diet-plans?comboKey=${encodeURIComponent(comboKey)}`, {
        method: "DELETE",
      });
      setCombinationPlans((prev) => {
        const next = { ...prev };
        delete next[comboKey];
        return next;
      });
      setPlanText(buildDefaultPlanForSelection(selectedConditions));
      setSavedMsg("Reset this combination to clinic default.");
      setTimeout(() => setSavedMsg(null), 4000);
    } catch {
      alert("Failed to reset combination.");
    } finally {
      setSaving(false);
    }
  };

  const savedComboKeys = Object.keys(combinationPlans);
  const isCurrentComboSaved = Boolean(comboKey && combinationPlans[comboKey]);

  return (
    <main className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto bg-[#f8fafc]">
      <header className="sticky top-0 z-10 bg-white border-b border-slate-200 px-7 py-4 shadow-xs">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
              <Utensils className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-slate-900">
                Diet Plan Editor (Opt Condition / Combination &amp; Save)
              </h1>
              <p className="text-[11.5px] text-slate-500">
                Select any condition or combination below — the 30-day plan loads prefilled on this screen. Edit &amp; save directly for Patient File &amp; Patient App.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            {isCurrentComboSaved && (
              <button
                type="button"
                onClick={handleResetCombination}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-bold text-rose-700 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Reset This Combination</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleSaveCombination}
              disabled={saving || loading || !comboKey}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-extrabold shadow-xs cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? "Saving..." : "Save Plan for Selected Combination"}</span>
            </button>
          </div>
        </div>

        {savedMsg && (
          <div className="mt-3 px-4 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{savedMsg}</span>
          </div>
        )}
      </header>

      <div className="p-7 max-w-7xl space-y-5">
        {/* Saved Combinations Quick Chips */}
        {savedComboKeys.length > 0 && (
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
            <div className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider mb-2">
              Saved Custom Combinations ({savedComboKeys.length})
            </div>
            <div className="flex flex-wrap gap-2">
              {savedComboKeys.map((key) => {
                const ids = key.split("+").filter(Boolean);
                const label = ids
                  .map((id) => conditions.find((c) => c.id === id)?.name || id)
                  .join(" + ");
                const active = key === comboKey;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSelectedConditions(ids)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      active
                        ? "bg-emerald-600 text-white border-emerald-600"
                        : "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Step 1: Select Condition(s) / Combination (same style as Patient File) */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                1. Opt Condition or Combination
              </h2>
              <p className="text-[11px] text-slate-500">
                Click one or multiple conditions — the 30-day diet plan below updates automatically.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "digestive", label: "Digestive & Gut" },
                  { id: "deficiency", label: "Deficiencies" },
                  { id: "metabolic", label: "Metabolic & Lifestyle" },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategory(cat.id)}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                    activeCategory === cat.id
                      ? "bg-[#0284c7] text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {cat.label}
                </button>
              ))}
              {selectedConditions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedConditions([])}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer"
                >
                  Clear ({selectedConditions.length})
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {filteredConditions.map((cond) => {
              const checked = selectedConditions.includes(cond.id);
              return (
                <button
                  key={cond.id}
                  type="button"
                  onClick={() => toggleCondition(cond.id)}
                  className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition cursor-pointer ${
                    checked
                      ? "bg-sky-50 border-[#0284c7] shadow-xs"
                      : "bg-white border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {checked ? (
                    <CheckSquare className="w-4 h-4 text-[#0284c7] shrink-0 mt-0.5" />
                  ) : (
                    <Square className="w-4 h-4 text-slate-300 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-slate-900 truncate">
                      {cond.name}
                    </div>
                    <div className="text-[10.5px] text-slate-500 mt-0.5">{cond.badge}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 2: Same-Screen Editable 30-Day Diet Plan */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-extrabold text-slate-900">
                  2. Edit 30-Day Diet Plan
                </h2>
                {isCurrentComboSaved ? (
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10.5px] font-extrabold">
                    Custom Saved
                  </span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10.5px] font-bold">
                    Clinic Default (Prefilled)
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Selected:{" "}
                {selectedConditions.length > 0
                  ? selectedConditions
                      .map((id) => conditions.find((c) => c.id === id)?.name || id)
                      .join(" + ")
                  : "None (General Wellness)"}
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setPlanText(buildDefaultPlanForSelection(selectedConditions))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-bold text-slate-700 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reload Prefilled Default</span>
              </button>

              <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
                <button
                  type="button"
                  onClick={() => setViewMode("table")}
                  className={`px-3 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                    viewMode === "table" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                  }`}
                >
                  <Sparkles className="w-3 h-3 inline mr-1" />
                  30-Day Table
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("raw")}
                  className={`px-3 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                    viewMode === "raw" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                  }`}
                >
                  <FileText className="w-3 h-3 inline mr-1" />
                  Full Text (Eat / Avoid / Drinks)
                </button>
              </div>
            </div>
          </div>

          {loading ? (
            <div className="p-8 text-center text-xs text-slate-400">Loading...</div>
          ) : viewMode === "table" ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                {(
                  [
                    { id: "all", label: "All 30 Days" },
                    { id: "1-15", label: "Days 1–15" },
                    { id: "16-30", label: "Days 16–30" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setActiveDayFilter(f.id)}
                    className={`px-3 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                      activeDayFilter === f.id
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 text-[10.5px] font-extrabold text-slate-500 uppercase border-b border-slate-200">
                      <th className="py-2.5 px-3 w-16">Day</th>
                      <th className="py-2.5 px-3">Breakfast</th>
                      <th className="py-2.5 px-3">Lunch</th>
                      <th className="py-2.5 px-3">Snacks</th>
                      <th className="py-2.5 px-3">Dinner</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {displayedDays.map((row) => (
                      <tr key={row.day} className="hover:bg-slate-50/60">
                        <td className="py-2 px-3 font-extrabold text-slate-700 align-top">
                          Day {row.day}
                        </td>
                        {(["breakfast", "lunch", "snacks", "dinner"] as const).map((mealKey) => (
                          <td key={mealKey} className="py-2 px-2 align-top min-w-[200px]">
                            <textarea
                              rows={2}
                              value={row[mealKey]}
                              onChange={(e) => handleCellChange(row.day, mealKey, e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500 resize-y"
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <textarea
              rows={22}
              value={planText}
              onChange={(e) => setPlanText(e.target.value)}
              className="w-full p-4 rounded-xl border border-slate-200 font-mono text-xs text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          )}
        </div>
      </div>
    </main>
  );
}
