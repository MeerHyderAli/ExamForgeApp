import type { Metadata } from "next";

import { CalculatorPage } from "@/components/results/calculator-page";
import { SgpaCalculator } from "@/components/results/gpa-calculators";
import { publicMetadata } from "@/lib/seo";

export const metadata: Metadata = publicMetadata({
  title: "SGPA calculator",
  description:
    "Free credit-weighted SGPA calculator for the documented VTU B.E./B.Tech. 2022 Scheme. Enter course credits and letter grades — no login, no USN, nothing saved.",
  path: "/calculators/sgpa",
});

export default function SgpaCalculatorPage() {
  return <CalculatorPage active="sgpa" title="SGPA calculator" description="Calculate a semester GPA from course credits and VTU 2022 letter grades — no login or result saving required."><SgpaCalculator /></CalculatorPage>;
}
