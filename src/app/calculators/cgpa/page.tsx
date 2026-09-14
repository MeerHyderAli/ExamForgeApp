import type { Metadata } from "next";

import { CalculatorPage } from "@/components/results/calculator-page";
import { CgpaCalculator } from "@/components/results/gpa-calculators";
import { publicMetadata } from "@/lib/seo";

export const metadata: Metadata = publicMetadata({
  title: "CGPA calculator",
  description:
    "Free credit-weighted CGPA calculator for the documented VTU B.E./B.Tech. 2022 Scheme. Combine semester SGPAs and credits — no login, no USN, nothing saved.",
  path: "/calculators/cgpa",
});

export default function CgpaCalculatorPage() {
  return <CalculatorPage active="cgpa" title="CGPA calculator" description="Calculate a credit-weighted cumulative GPA from semester SGPAs and credits — no login or result saving required."><CgpaCalculator /></CalculatorPage>;
}
