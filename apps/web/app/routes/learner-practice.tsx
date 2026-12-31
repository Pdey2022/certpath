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

export function loader({request}: Route.LoaderArgs) {
  return { limitedRelease: new URL(request.url).origin === "https://app.certpath.uk" };
}

export default function LearnerPracticeRoute({loaderData}: Route.ComponentProps) {
  return (
    <WorkspaceShell
      title={loaderData.limitedRelease ? "Practice questions" : "Protected learner practice"}
      mobileNavigation="learner"
      links={links}
      limitedRelease={loaderData.limitedRelease}
    >
      <StudyDevices compactEntry={loaderData.limitedRelease}><LearnerPractice limitedRelease={loaderData.limitedRelease} /></StudyDevices>
      {!loaderData.limitedRelease && <p className="privacy-note">
        This protected route is separate from the{" "}
        <Link to="/app/practice">synthetic browser-storage prototype</Link>.
      </p>}
    </WorkspaceShell>
  );
}
