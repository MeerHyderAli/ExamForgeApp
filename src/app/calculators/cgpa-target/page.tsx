import type { Metadata } from "next";

import { CalculatorPage } from "@/components/results/calculator-page";
import { CgpaTargetCalculator } from "@/components/results/gpa-calculators";
import { publicMetadata } from "@/lib/seo";

export const metadata: Metadata = publicMetadata({
  title: "CGPA target planner",
  description:
    "Work out the grade-point average needed across your remaining VTU 2022 Scheme credits to reach a target CGPA. A planning estimate only — no login and no academic data saved.",
  path: "/calculators/cgpa-target",
});

export default function CgpaTargetCalculatorPage() {
  return <CalculatorPage active="cgpa-target" title="CGPA target planner" description="See the grade-point average required across planned future credits. This planning estimate does not save any academic data."><CgpaTargetCalculator /></CalculatorPage>;
}
