/**
 * TokenCheckTestingPage — every token check case, one at a time, at /testing/token-check (Ashot, 2026-12-29: "build the page
 * with all cases so i can check same in similar way as we did with gold"). INTERNAL: the same build-time gate as /testing,
 * never linked from the product. The page itself is the gold review page's, with other cases.
 */
import { CaseReviewPage, type CasePage } from "./GoldTestingPage";
import { TOKEN_CHECK_TESTING_PAGE_ROUTE } from "./internalTestingRoute";
import { TOKEN_CHECK_CASE_GROUPS } from "./goldTesting/tokenCheckCases";

const PAGE: CasePage = { groups: TOKEN_CHECK_CASE_GROUPS, route: TOKEN_CHECK_TESTING_PAGE_ROUTE, title: "Token check cases", checkedKey: "wealthsmith.tokenCheckTesting.checked.v1" };

export default function TokenCheckTestingPage() {
  return <CaseReviewPage page={PAGE} />;
}
