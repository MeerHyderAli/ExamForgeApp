import type { Metadata } from "next";

import { CalculatorPage } from "@/components/results/calculator-page";
import { CgpaTargetCalculator } from "@/components/results/gpa-calculators";

export const metadata: Metadata = { title: "CGPA target planner", description: "Credit-weighted CGPA target planning for the documented VTU B.E./B.Tech. 2022 Scheme." };

export default function CgpaTargetCalculatorPage() {
  return <CalculatorPage active="cgpa-target" title="CGPA target planner" description="See the grade-point average required across planned future credits. This planning estimate does not save any academic data."><CgpaTargetCalculator /></CalculatorPage>;
}
