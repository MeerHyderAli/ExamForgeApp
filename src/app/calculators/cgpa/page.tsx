import type { Metadata } from "next";

import { CalculatorPage } from "@/components/results/calculator-page";
import { CgpaCalculator } from "@/components/results/gpa-calculators";

export const metadata: Metadata = { title: "CGPA calculator", description: "Credit-weighted CGPA calculator for the documented VTU B.E./B.Tech. 2022 Scheme." };

export default function CgpaCalculatorPage() {
  return <CalculatorPage active="cgpa" title="CGPA calculator" description="Calculate a credit-weighted cumulative GPA from semester SGPAs and credits — no login or result saving required."><CgpaCalculator /></CalculatorPage>;
}
