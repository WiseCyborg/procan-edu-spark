import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import VideoLearningLoopPanel from "@/components/admin/VideoLearningLoopPanel";
import { VIDEO_LEARNING_LOOP_PREVIEW } from "@/config/video-learning-loop";

it("is off by default", () => expect(VIDEO_LEARNING_LOOP_PREVIEW).toBe(false));

it("shows the repair history and offers no approve, render or publish action", async () => {
  render(<QueryClientProvider client={new QueryClient()}><VideoLearningLoopPanel /></QueryClientProvider>);
  expect(await screen.findByText("Ready for human review. Not approved.")).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "Draft 1" })).toHaveTextContent("CADENCE_CONTRADICTION");
  expect(screen.getByRole("region", { name: "Draft 2" })).toHaveTextContent("All checks passed");
  expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Copy feedback"]);
});
