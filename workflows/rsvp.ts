import { sleep } from "workflow";
import { advanceRun, type AdvanceResult } from "@/lib/engine";

/**
 * One durable workflow per uploaded guest list. Each iteration is a retried step that
 * sends invites/reminders, reads the inbox and, once the window closes, sends the reports.
 * Between iterations the workflow sleeps without using any compute.
 */
export async function rsvpWorkflow(runId: string) {
  "use workflow";

  for (let i = 0; i < 2000; i++) {
    const result = await advanceStep(runId);
    if (result.done) return { runId, status: result.status, iterations: i + 1 };
    await sleep(new Date(result.nextWakeAt));
  }
  return { runId, status: "gave_up" };
}

async function advanceStep(runId: string): Promise<AdvanceResult> {
  "use step";
  return advanceRun(runId);
}
advanceStep.maxRetries = 5;
