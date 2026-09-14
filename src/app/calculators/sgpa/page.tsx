import type { Metadata } from "next";

import { CalculatorPage } from "@/components/results/calculator-page";
import { SgpaCalculator } from "@/components/results/gpa-calculators";

export const metadata: Metadata = { title: "SGPA calculator", description: "Credit-weighted SGPA calculator for the documented VTU B.E./B.Tech. 2022 Scheme." };

export default function SgpaCalculatorPage() {
  return <CalculatorPage active="sgpa" title="SGPA calculator" description="Calculate a semester GPA from course credits and VTU 2022 letter grades — no login or result saving required."><SgpaCalculator /></CalculatorPage>;
}
