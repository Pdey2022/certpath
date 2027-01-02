import { learnerOrigin } from "../lib/learner-origin";
import { pilotMockAvailable } from "../../workers/learner-email";
import { cloudflareContext } from "../lib/cloudflare-context";
import StudyDevices from "../components/study-devices";
import { Link } from "react-router";
import type { Route } from "./+types/learner-practice";
import { LearnerPractice } from "../components/learner-practice";
import { WorkspaceShell } from "../components/workspace-shell";

export function headers() {
  return {
    "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex, nofollow",
  };
}

export function meta(_: Route.MetaArgs) {
  return [
    { title: "Protected practice | CertPath" },
    { name: "robots", content: "noindex,nofollow" },
  ];
}

const links = [
  { label: "Dashboard", to: "/app/home" },
  { label: "Protected practice", to: "/app/practice/live" },
  { label: "Timed mock", to: "/app/mock/live" },
  { label: "Synthetic practice demo", to: "/app/practice" },
];

export function loader({request,context}: Route.LoaderArgs) {
  const origin=new URL(request.url).origin;
  return { limitedRelease: learnerOrigin(origin), mockAvailable: !learnerOrigin(origin) || pilotMockAvailable(context.get(cloudflareContext).env,origin) };
}

export default function LearnerPracticeRoute({loaderData}: Route.ComponentProps) {
  return (
    <WorkspaceShell
      title={loaderData.limitedRelease ? "Practice questions" : "Protected learner practice"}
      mobileNavigation="learner"
      links={links}
      limitedRelease={loaderData.limitedRelease}
      mockAvailable={loaderData.mockAvailable}
    >
      <StudyDevices compactEntry={loaderData.limitedRelease}><LearnerPractice limitedRelease={loaderData.limitedRelease} /></StudyDevices>
      {!loaderData.limitedRelease && <p className="privacy-note">
        This protected route is separate from the{" "}
        <Link to="/app/practice">synthetic browser-storage prototype</Link>.
      </p>}
    </WorkspaceShell>
  );
}
