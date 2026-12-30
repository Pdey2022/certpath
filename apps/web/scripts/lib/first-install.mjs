import { assertPilotDeployConfig } from "./pilot-deploy.mjs";

export const pilotId = "e226fc3d-2277-4632-84e7-a7c795ed7131";
export const lastMigration = "0034_learner_email_challenges.sql";

export function checkLedger(files, applied, count) {
  if (![33,34].includes(count) || files.length !== 34 || files[33] !== lastMigration ||
      new Set(files).size !== 34 || applied.length !== count ||
      applied.some((name,i) => name !== files[i])) throw Error("Unexpected pilot migration history");
}

export function checkFirstInstall(config, scripts, commit) {
  const target = assertPilotDeployConfig(config);
  if (!/^[0-9a-f]{40}$/.test(commit) || target.stamp !== commit.slice(0,7) ||
      config.d1_databases[0].database_id !== pilotId ||
      config.workers_dev !== false || config.preview_urls !== false ||
      config.triggers?.crons?.length || config.services?.length ||
      !Array.isArray(scripts) || scripts.some(item => !item?.id || item.id === target.worker)) {
    throw Error("First installation requires an absent Worker and a closed, pinned build");
  }
  return target;
}
