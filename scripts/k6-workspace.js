import http from "k6/http";
import { check, sleep, fail } from "k6";

const origin = "http://127.0.0.1:4199";
const accounts = [
  "patient",
  "caregiver",
  "clinician",
  "scheduler",
  "records",
  "admin",
  "patient2",
  "clinician2",
  "clinician3",
  "patient3",
];

export const options = {
  noCookiesReset: true,
  maxRedirects: 0,
  stages: [
    { duration: "5s", target: 5 },
    { duration: "15s", target: 5 },
    { duration: "2s", target: 10 },
    { duration: "120s", target: 10 },
    { duration: "5s", target: 0 },
  ],
  thresholds: {
    checks: ["rate==1"],
    http_req_failed: ["rate==0"],
    http_req_duration: ["p(95)<1500", "p(99)<3000"],
  },
  summaryTrendStats: ["med", "p(95)", "p(99)", "max"],
};

export default function () {
  if (__ITER === 0) {
    const page = http.get(origin + "/demo");
    const csrf = page.html().find('input[name="csrf"]').first().attr("value");
    if (!csrf) fail("Missing synthetic demo form");
    const session = http.post(
      origin + "/action/login",
      {
        csrf,
        id: accounts[__VU - 1],
      },
      { headers: { Origin: origin } },
    );
    if (!check(session, { "demo sign-in": (r) => r.status === 303 }))
      fail("Sign-in failed");
  }
  const response = http.get(origin + "/app/overview");
  check(response, {
    "authenticated overview": (r) =>
      r.status === 200 && r.body.includes("/action/logout"),
    "uncached private page": (r) =>
      r.headers["Cache-Control"].includes("no-store"),
  });
  sleep(5);
}
