/**
 * OnboardingTestingPage — every Onboarding case with the RWA question, one at a time, at /testing/onboarding (Ashot, 2026-12-29:
 * "build the page to test it, like we did for gold"). INTERNAL: the same build-time gate as /testing, never linked from the
 * product. The page itself is the gold review page's, with other cases.
 */
import { CaseReviewPage, type CasePage } from "./GoldTestingPage";
import { ONBOARDING_TESTING_PAGE_ROUTE } from "./internalTestingRoute";
import { ONBOARDING_CASE_GROUPS } from "./goldTesting/onboardingCases";

const PAGE: CasePage = { groups: ONBOARDING_CASE_GROUPS, route: ONBOARDING_TESTING_PAGE_ROUTE, title: "Onboarding cases", checkedKey: "wealthsmith.onboardingTesting.checked.v1" };

export default function OnboardingTestingPage() {
  return <CaseReviewPage page={PAGE} />;
}
